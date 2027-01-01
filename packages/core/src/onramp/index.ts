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

// ---- an email the provider already has --------------------------------------

/**
 * The provider keeps an email, and a NIN, for the first customer that used it, and the key is shared with
 * another wallet. So somebody checked there is refused here with the same email, and their NIN is refused with
 * any other. They can use the identity they already have once the email is shown to be theirs. An email is no
 * secret, so typing it shows nothing. Google's word does: the page sends them there and brings back a signed
 * answer (an ID token), and the server reads it (`./google`).
 */
export interface EmailProof {
  /** Google's signed answer */
  token: string;
  /** what was mixed into the nonce, see {@link emailProofNonce} */
  salt: string;
}

/** Every nonce made here starts with this, so the page Google sends people back to can tell this answer from any other, and never hands it to an app. */
export const EMAIL_PROOF_NONCE = "reef-add.";

/**
 * What Google is asked to put in its answer. It ties the answer to one wallet: one taken from somebody is no
 * use to any other. The salt is for Google's side: without it, the wallet could be found by trying them all.
 */
export async function emailProofNonce(owner: string, salt: string): Promise<string> {
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(`reef:onramp:email:${owner}:${salt}`)));
  return EMAIL_PROOF_NONCE + Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Whether Google can say whose mailbox this is. A Google account can be made with an address from elsewhere. Google
 * checked it that day and not since, so it speaks only for the mailboxes it runs: Gmail, and a company's own domain
 * on Google Workspace, which its answer names (`hd`).
 * https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
 */
export const isGooglesMailbox = (email: string, hd: unknown): boolean => /@(gmail|googlemail)\.com$/i.test(email) || (typeof hd === "string" && hd !== "");

/** What an answer says, without asking who signed it. Enough to sort answers and to warn somebody early; proof of nothing. */
export function readUnproven(token: string): { email: string | null; nonce: string | null; hd: string | null } {
  const text = (v: unknown): string | null => (typeof v === "string" ? v : null);
  try {
    const bytes = Uint8Array.from(atob(token.split(".")[1]!.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
    const said = JSON.parse(new TextDecoder().decode(bytes)) as { email?: unknown; nonce?: unknown; hd?: unknown };
    return { email: text(said.email), nonce: text(said.nonce), hd: text(said.hd) };
  } catch {
    return { email: null, nonce: null, hd: null };
  }
}

/** Whether two addresses are one mailbox. Capitals never count; at Gmail, neither do dots nor anything after a "+". */
export function sameMailbox(a: string, b: string): boolean {
  const plain = (email: string): string | null => {
    const m = /^([^\s@]+)@([^\s@]+)$/.exec(email.trim().toLowerCase());
    if (!m) return null;
    if (m[2] !== "gmail.com" && m[2] !== "googlemail.com") return `${m[1]}@${m[2]}`;
    const name = m[1]!.replace(/\+.*$/, "").replaceAll(".", "");
    return name ? `${name}@gmail.com` : null;
  };
  const one = plain(a);
  return one !== null && one === plain(b);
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
  /** Give the provider the person's details. Once per person, and again with `proof` when it already has the email. */
  z.object({
    action: z.literal("profile"),
    owner: Owner,
    firstName: Name,
    lastName: Name,
    email: z.string().trim().toLowerCase().email().max(120),
    phone: z.string().regex(/^0[789][01]\d{8}$/, "expected a Nigerian mobile number"),
    /** This isn't the email this wallet gave before: that one turned out not to be the one their NIN is under. */
    another: z.boolean().optional(),
    proof: z.object({ token: z.string().min(1).max(4096), salt: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/) }).optional(),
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
