import * as Crypto from "expo-crypto";
import { useQuery } from "@tanstack/react-query";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { cashout, passkey, wallet } from "@umbra/core";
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
  if (e instanceof wallet.WalletInputError || e instanceof CashoutApiError) return e.message;
  const raw = e instanceof Error ? e.message : String(e);
  // A transaction is built against the wallet's balance at that instant (see repo CLAUDE.md D-16).
  if (/withdraw reservation|insufficient address balance|unable to perform gas selection/i.test(raw)) return `Your balance changed while this ${noun} was being prepared. Nothing moved. Try again.`;
  if (/insufficient\s*gas|gas\s*balance|no valid gas/i.test(raw)) return `This ${noun} needs a little SUI for the network fee, and this wallet doesn't have enough.`;
  if (/abort code:? 12\b[^]*swap_exact_quantity/i.test(raw)) return "The price moved while the swap was being prepared. Try again.";
  if (/insufficient|not enough/i.test(raw)) return `You don't have enough for this ${noun}.`;
  if (/network request failed|fetch failed|timeout|aborted/i.test(raw)) return "Couldn't reach the network. Check your connection and try again.";
  return raw.length > 160 ? `The ${noun} couldn't be prepared. Nothing moved.` : raw;
}

/** The passkey prompt was closed or refused: nothing was signed, so nothing can have moved. */
export class NotSignedError extends Error {}

export interface Ran {
  digest: string;
  balanceChanges: { coinType: string; address: string; amount: string }[];
  gasUsed: { computationCost: string; storageCost: string; storageRebate: string } | null;
}

/**
 * Sign exactly these reviewed bytes with the wallet's passkey (and its quantum-safe key, when
 * the wallet has that switched on) and run them.
 * `failed` is what to say if the network runs the transaction and it fails.
 */
export async function signAndRun(owner: passkey.PasskeyWallet, bytes: Uint8Array, step: passkey.PasskeyStep, failed: string): Promise<Ran> {
  if (!walletClient) throw new Error("The wallet isn't part of this build.");
  let signature: string;
  try {
    signature = await signWalletTransaction(owner, bytes);
  } catch (e) {
    throw new NotSignedError(passkeyMessage(e, step));
  }
  const res = await walletClient.core.executeTransaction({ transaction: bytes, signatures: [signature], include: { effects: true, balanceChanges: true } });
  const done = res.Transaction ?? res.FailedTransaction;
  if (done?.digest) await walletClient.core.waitForTransaction({ digest: done.digest }).catch(() => undefined);
  if (res.$kind !== "Transaction" || done?.effects?.status.success === false) throw new Error(failed);
  const g = res.Transaction.effects?.gasUsed;
  return {
    digest: res.Transaction.digest,
    balanceChanges: (res.Transaction.balanceChanges ?? []).map((c) => ({ coinType: c.coinType, address: c.address, amount: String(c.amount) })),
    gasUsed: g ? { computationCost: String(g.computationCost), storageCost: String(g.storageCost), storageRebate: String(g.storageRebate) } : null,
  };
}

export interface PreparedTransfer {
  bytes: Uint8Array;
  /** network fee in MIST; 0 for a dollar transfer that travels free */
  fee: bigint;
}

/**
 * Build a transfer and try it out on the network, so what is later signed is
 * exactly what was tried. Throws what the network said when it would fail.
 */
export async function prepareTransfer(sender: string, coin: wallet.WalletCoin, amount: bigint, recipient: string): Promise<PreparedTransfer> {
  if (!walletClient) throw new Error("The wallet isn't part of this build.");
  const tx = wallet.buildSendTx({ sender, coin, amount, recipient });
  const bytes = await tx.build({ client: walletClient });
  const gasless = wallet.isGaslessBuilt(tx);
  const sim = await walletClient.core.simulateTransaction({ transaction: bytes, include: { effects: true } });
  const effects = (sim.Transaction ?? sim.FailedTransaction)?.effects;
  if (sim.$kind !== "Transaction" || !effects?.status.success) throw new Error(effects?.status.error?.message ?? "The network rejected this transfer");
  const g = effects.gasUsed;
  const fee = gasless ? 0n : BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate);
  return { bytes, fee: fee > 0n ? fee : 0n };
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
    queryFn: async (): Promise<CashoutInfo> => {
      const res = await fetch(`${WALLET_API_URL}/api/cashout?owner=${encodeURIComponent(normalizeSuiAddress(address!))}`);
      if (!res.ok) return { available: false };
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
      throw new Error(passkeyMessage(e, "confirm"));
    }
    session = { issuedAt, signature };
    sessions.set(who, session);
  }
  const message = { ...draft, owner: who, timestamp: Date.now() } as cashout.CashoutMessage;
  const res = await fetch(`${WALLET_API_URL}/api/cashout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(session ? { message, session } : { message }),
  });
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) {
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
