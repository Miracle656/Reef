/**
 * Add money: naira from a Nigerian bank transfer becomes USDC in the wallet,
 * through Linq's B2B onramp. The mirror of cash-out (`../cashout`).
 *
 * This file is the client-safe half: the requests the apps send to ReeF's own
 * server, what comes back, and status helpers. The half that holds the Linq API
 * key lives in `@umbra/core/server` (`./linq`, `./service`).
 *
 * Unlike cash-out, the provider must know who is paying before it takes an
 * order: a name, an email, a phone number and a one-time check of their
 * National Identification Number (NIN). ReeF passes those through and keeps
 * none of them. What it keeps per wallet is whether that check has passed.
 *
 * ReeF never holds the money: the person pays a bank account the provider gives
 * for that one order, and the provider sends the USDC straight to the wallet.
 */
import { z } from "zod";

// ---- status -----------------------------------------------------------------

/**
 * Where an order is, from the person's point of view:
 * - `awaiting_payment`: the bank details are on screen; no transfer seen yet
 * - `processing`: the provider has the naira and is sending the dollars
 * - `delivered`: the dollars are in the wallet
 * - `failed`: the provider gave up on it (it returns a transfer it can't use)
 * - `expired`: no transfer arrived before the order ran out
 */
export type OnrampStatus = "awaiting_payment" | "processing" | "delivered" | "failed" | "expired";

export const ONRAMP_TERMINAL: readonly OnrampStatus[] = ["delivered", "failed", "expired"];
export const isOnrampTerminal = (s: OnrampStatus): boolean => ONRAMP_TERMINAL.includes(s);

const WAITING = new Set(["pending", "initiated", "awaiting", "unpaid"]);
const WORKING = new Set(["processing", "progress", "queued", "confirmed", "received", "funded", "paid", "sending"]);
const DONE = new Set(["completed", "complete", "success", "successful", "settled", "disbursed", "delivered"]);
const DEAD = new Set(["failed", "rejected", "cancelled", "canceled", "refunded", "reversed", "refund", "reversal"]);
const LATE = new Set(["expired", "expire", "timeout"]);

/**
 * The provider reports status as free text ("pending", "order.completed",
 * "failed: ..."). Read it by whole words; null for anything unrecognised, so
 * the caller keeps what it had. A status that is still moving ("refund_pending")
 * is never read as an ending.
 */
export function normalizeOnrampStatus(raw: string): OnrampStatus | null {
  const words = raw.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const has = (set: Set<string>) => words.some((w) => set.has(w));
  if (has(WAITING)) return has(DEAD) || has(LATE) ? null : "awaiting_payment";
  if (has(WORKING) && !has(DONE) && !has(DEAD)) return "processing";
  if (has(DEAD)) return "failed";
  if (has(LATE)) return "expired";
  if (has(DONE)) return "delivered";
  if (has(WORKING)) return "processing";
  return null;
}

// ---- who is paying ----------------------------------------------------------

/**
 * What ReeF knows about the person behind a wallet, for the provider's rules:
 * - `none`: they haven't given their details yet
 * - `unverified`: details given, identity not yet checked
 * - `verified`: checked; they can add money
 */
export type OnrampCustomerState = "none" | "unverified" | "verified";

/** A NIN is exactly 11 digits. Checked here so a typo never spends one of the provider's attempts. */
export const isNin = (value: string): boolean => /^\d{11}$/.test(value);

/** A Nigerian mobile number as typed ("0803 123 4567", "+2348031234567") -> "08031234567", or null. */
export function tidyPhone(value: string): string | null {
  const digits = value.replace(/[\s\-()]/g, "");
  const m = /^(?:\+?234|0)([789][01]\d{8})$/.exec(digits);
  return m ? `0${m[1]}` : null;
}

// ---- requests ---------------------------------------------------------------

/** A full, lower-case Sui address. */
const Owner = z.string().regex(/^0x[0-9a-f]{64}$/, "expected a full lower-case Sui address");
const Timestamp = z.number().int().positive();
const OrderId = z.string().uuid();
/** Dollars with at most 2 decimal places. */
const Amount = z.string().regex(/^\d{1,7}(\.\d{1,2})?$/, "expected an amount with at most 2 decimals");
const Name = z
  .string()
  .trim()
  .min(2)
  .max(60)
  .regex(/^[\p{L}][\p{L} .'-]*$/u, "expected a name");

export const OnrampMessageSchema = z.discriminatedUnion("action", [
  /** Where this wallet stands: details given? checked? and its recent orders. */
  z.object({ action: z.literal("me"), owner: Owner, timestamp: Timestamp }),
  /** Give the provider the person's details. Once per person. */
  z.object({
    action: z.literal("profile"),
    owner: Owner,
    firstName: Name,
    lastName: Name,
    email: z.string().trim().toLowerCase().email().max(120),
    phone: z.string().regex(/^0[789][01]\d{8}$/, "expected a Nigerian mobile number"),
    timestamp: Timestamp,
  }),
  /** Check the person's NIN. It is passed to the provider and kept nowhere. */
  z.object({ action: z.literal("kyc"), owner: Owner, nin: z.string().regex(/^\d{11}$/, "expected an 11-digit NIN"), timestamp: Timestamp }),
  /** Make an order for `amount` dollars. `orderId` is chosen by the client and makes a retry safe. */
  z.object({ action: z.literal("create"), owner: Owner, orderId: OrderId, amount: Amount, timestamp: Timestamp }),
  z.object({ action: z.literal("get"), owner: Owner, orderId: OrderId, timestamp: Timestamp }),
]);
export type OnrampMessage = z.infer<typeof OnrampMessageSchema>;

/** How long one confirmation lets a wallet use this API (see cash-out's session; the same idea). */
export const ONRAMP_SESSION_MS = 30 * 60_000;

export const OnrampSessionSchema = z.object({
  issuedAt: Timestamp,
  /** base64 personal-message signature by the owner over {@link canonicalOnrampSessionBytes} */
  signature: z.string().min(1),
});
export type OnrampSession = z.infer<typeof OnrampSessionSchema>;

/** Every request carries a session: proof, signed by the wallet in the last half hour, of whose wallet this is. */
export const SignedOnrampSchema = z.object({ message: OnrampMessageSchema, session: OnrampSessionSchema });
export type SignedOnramp = z.infer<typeof SignedOnrampSchema>;

/**
 * The exact bytes a wallet signs to open a session on `network`. The prefix is
 * its own, so a cash-out session can't be used here nor this one there.
 */
export function canonicalOnrampSessionBytes(network: string, owner: string, issuedAt: number): Uint8Array {
  return new TextEncoder().encode(`reef:onramp:session:${network}:${owner}:${issuedAt}`);
}

// ---- what the server answers -------------------------------------------------

/** An order as the apps see it. Money is in strings so nothing is lost in JSON. */
export interface OnrampOrderView {
  id: string;
  status: OnrampStatus;
  /** dollars that will arrive, in USDC base units (6 decimals) */
  amountStable: string;
  /** naira to transfer, exactly, e.g. "15250.00" */
  amountNgn: string;
  /** the provider's fee, already inside `amountNgn`: what is left of it after the dollars at `rate`, e.g. "100.00" */
  feeNgn: string;
  /** naira per dollar, locked when the order was made */
  rate: string;
  /** the account to pay into: good for this order only */
  bankName: string;
  accountNumber: string;
  accountName: string;
  createdAtMs: number;
  /** the transfer must arrive before this */
  expiresAtMs: number;
  updatedAtMs: number;
}

export type OnrampResponse =
  | { action: "me"; customer: OnrampCustomerState; orders: OnrampOrderView[] }
  | { action: "profile"; customer: OnrampCustomerState }
  | { action: "kyc"; customer: OnrampCustomerState }
  | { action: "create"; order: OnrampOrderView }
  | { action: "get"; order: OnrampOrderView };
