import * as Crypto from "expo-crypto";
import { useQuery } from "@tanstack/react-query";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { ANSWER_MS, PAYOUT_MS, cashout, fetchWithin, passkey, wallet } from "@umbra/core";
import { WALLET_API_URL, walletConfig } from "./config";
import { forgetReceipts, saveReceipts } from "./kept-receipts";
import { passkeyMessage, walletPasskeyProvider } from "./passkey";
import { signWalletTransaction } from "./quantum";
import { walletClient } from "./wallet-client";

/**
 * What the phone wallet's action screens share: signing and running a reviewed
 * transaction, turning errors into sentences, and talking to cash-out.
 */

/** Turn what building, signing or sending can throw into a sentence for the screen. */
export function problemText(e: unknown, noun = "transfer"): string {
  if (e instanceof wallet.WalletInputError || e instanceof wallet.LostAnswerError || e instanceof wallet.TooLateError || e instanceof NotSignedError || e instanceof CashoutApiError) return e.message;
  const raw = e instanceof Error ? e.message : String(e);
  // A transaction is built against the wallet's balance at that instant (see repo CLAUDE.md D-16).
  if (/withdraw reservation|insufficient address balance|unable to perform gas selection/i.test(raw)) return `Your balance changed while this ${noun} was being prepared. Nothing moved. Try again.`;
  if (wallet.isCrumbsError(e)) return "That would leave less than 0.01 behind, which the network doesn't allow. Send all of it, or a little less.";
  if (/insufficient\s*gas|gas\s*balance|no valid gas/i.test(raw)) return `This ${noun} needs a little SUI for the network fee, and this wallet doesn't have enough.`;
  if (/abort code:? 12\b[^]*swap_exact_quantity/i.test(raw)) return "The price moved while the swap was being prepared. Try again.";
  if (/insufficient|not enough/i.test(raw)) return `You don't have enough for this ${noun}.`;
  if (wallet.isNoAnswer(e)) return "Couldn't reach the network. Check your connection and try again.";
  return raw.length > 160 ? `The ${noun} couldn't be prepared. Nothing moved.` : raw;
}

/** The passkey prompt was closed or refused: nothing was signed, so nothing can have moved. */
export class NotSignedError extends Error {}

/**
 * Sign exactly these reviewed bytes with the wallet's passkey (and its quantum-safe key, when
 * the wallet has that switched on) and run them.
 * `failed` is what to say if the network runs the transaction and it fails, `what` names
 * something that can't happen twice, such as paying an order, and after `until` (ms) it isn't
 * sent any more. An answer that got lost is never taken for a failure: a `wallet.MaybeSentError`
 * says so, and as long as `wallet.mayArrive` these very bytes are the ones to try again
 * (`runSigned` in core has the whole rule).
 */
export async function signAndRun(owner: passkey.PasskeyWallet, bytes: Uint8Array, step: passkey.PasskeyStep, failed: string, what?: string, until?: number): Promise<wallet.Ran> {
  if (!walletClient) throw new Error("The wallet isn't part of this build.");
  const sign = (b: Uint8Array) =>
    signWalletTransaction(owner, b).catch((e: unknown) => {
      throw new NotSignedError(passkeyMessage(e, step));
    });
  return wallet.runSigned(walletClient, bytes, sign, { failed, what, until });
}

export type PreparedTransfer = wallet.BuiltTransfer;

/**
 * Build a transfer and try it out on the network, so what is later signed is
 * exactly what was tried. Throws what the network said when it would fail.
 */
export async function prepareTransfer(sender: string, coin: wallet.WalletCoin, amount: bigint, recipient: string): Promise<PreparedTransfer> {
  if (!walletClient) throw new Error("The wallet isn't part of this build.");
  return wallet.buildTransfer(walletClient, { sender, coin, amount, recipient });
}

// ---- cash-out: the web wallet's own API, the same rules and the same orders ----

export type CashoutInfo =
  | { available: false; reason?: string }
  | { available: true; mode: "live" | "mock"; network: string; coins: cashout.CashoutCoin[]; minCents: string; maxCents: string; rate: number | null };

export function useCashoutInfo(address: string | null) {
  return useQuery({
    queryKey: ["cashout-info", address],
    enabled: Boolean(address && walletConfig),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
    queryFn: async (): Promise<CashoutInfo> => {
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/cashout?owner=${encodeURIComponent(normalizeSuiAddress(address!))}`);
      // A hiccup isn't a "no": what was read before stays, and so does a screen somebody is half-way through.
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as CashoutInfo;
    },
  });
}

export class CashoutApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CashoutApiError";
  }
}

/** A confirmation is needed and this isn't the moment to ask for one (the call came from a timer, not a tap). */
export class CashoutLockedError extends Error {}

type Draft<T> = T extends unknown ? Omit<T, "owner" | "timestamp"> : never;
type ResponseFor<A extends cashout.CashoutMessage["action"]> = Extract<cashout.CashoutResponse, { action: A }>;

/** Use a confirmation for a little less time than the server allows it. */
const SESSION_USE_MS = cashout.CASHOUT_SESSION_MS - 2 * 60_000;
/** The wallet's confirmations, by owner. Memory only: restarting the app asks again. */
const sessions = new Map<string, cashout.CashoutSession>();

/** Forget every confirmation and kept receipt (signing out). */
export function forgetCashoutSessions() {
  sessions.clear();
  forgetReceipts();
}

/**
 * Send one cash-out request. The wallet confirms once (one passkey prompt) and
 * that confirmation rides with every request for the next half hour. Looking up
 * the name on a bank account needs none. `quiet` = never prompt (a status check
 * on a timer).
 */
export async function cashoutCall<D extends Draft<cashout.CashoutMessage>>(
  owner: passkey.PasskeyWallet | null,
  address: string,
  draft: D,
  opts: { quiet?: boolean } = {},
): Promise<ResponseFor<D["action"]>> {
  const who = normalizeSuiAddress(address);
  let session = sessions.get(who);
  if (session && Date.now() - session.issuedAt > SESSION_USE_MS) session = undefined;
  if (!session && draft.action !== "verify-bank") {
    if (opts.quiet) throw new CashoutLockedError();
    if (!owner || !walletConfig) throw new Error("Open your wallet with its passkey to cash out.");
    const issuedAt = Date.now();
    let signature: string;
    try {
      signature = await passkey.signMessageWithPasskey(owner, walletPasskeyProvider(), cashout.canonicalCashoutSessionBytes(walletConfig.network, who, issuedAt));
    } catch (e) {
      throw new NotSignedError(passkeyMessage(e, "confirm"));
    }
    session = { issuedAt, signature };
    sessions.set(who, session);
  }
  const message = { ...draft, owner: who, timestamp: Date.now() } as cashout.CashoutMessage;
  const res = await fetchWithin(PAYOUT_MS, `${WALLET_API_URL}/api/cashout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(session ? { message, session } : { message }),
  });
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  // An answer that was cut off halfway is no answer either.
  if (!res.ok || !json) {
    // The server no longer takes this confirmation: the next tap makes a new one.
    if (res.status === 401) sessions.delete(who);
    throw new CashoutApiError(json?.error ?? "Cash-out isn't answering. Try again in a minute.", res.status);
  }
  // Every order the server sends is kept, so its receipt opens later without asking again.
  const answer = json as unknown as cashout.CashoutResponse;
  if (answer.action === "list") saveReceipts(who, answer.orders);
  else if (answer.action !== "verify-bank") saveReceipts(who, [answer.order]);
  return json as ResponseFor<D["action"]>;
}

/** A fresh order id. The server treats a repeated id as the same order, so a retry can't make two. */
export const newOrderId = () => Crypto.randomUUID();

/** `"15000.00"` -> `"₦15,000.00"`. */
export const formatNgn = cashout.formatNgn;
