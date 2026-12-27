import { useQuery } from "@tanstack/react-query";
import { fromBase64 } from "@mysten/sui/utils";
import { ANSWER_MS, earn, fetchWithin, wallet, type passkey } from "@umbra/core";
import { WALLET_API_URL, walletConfig } from "./config";
import { problemText, signAndRun } from "./wallet-actions";
import { walletClient } from "./wallet-client";

/**
 * Lending the wallet's dollars on NAVI and taking them back. The web wallet's
 * server builds each transaction; the phone runs those exact bytes on the
 * network and checks that they do what was asked and nothing else
 * (`earn.checkEarnOutcome`) before the passkey signs them.
 */

export interface EarnInfo {
  available: boolean;
  rates: earn.EarnRate[];
  positions: earn.EarnPosition[];
}

/** Today's rates, and what this wallet has deposited. */
export function useEarn(address: string | null) {
  return useQuery({
    queryKey: ["earn", address],
    enabled: Boolean(address && walletConfig && earn.earnCoins(walletConfig).length > 0),
    staleTime: 20_000,
    refetchInterval: 60_000,
    queryFn: async (): Promise<EarnInfo> => {
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/earn?owner=${address}`);
      if (!res.ok) throw new Error("Earn can't be read right now.");
      const body = (await res.json()) as { available?: boolean; rates?: earn.EarnRate[]; positions?: { symbol: string; supplied: string }[] };
      return { available: Boolean(body.available), rates: body.rates ?? [], positions: (body.positions ?? []).map((p) => ({ symbol: p.symbol, supplied: BigInt(p.supplied) })) };
    },
  });
}

/** A deposit or a withdrawal that has been built, tried out and checked, ready to be confirmed. */
export interface PreparedEarn extends earn.EarnOutcome {
  action: earn.EarnAction;
  coin: wallet.WalletCoin;
  amount: bigint;
  /** exactly what will be signed */
  bytes: Uint8Array;
}

/** Ask the server to build it, then run what it built from here and make sure it does what the screen says. */
export async function prepareEarn(owner: string, action: earn.EarnAction, coin: wallet.WalletCoin, amount: bigint): Promise<PreparedEarn> {
  if (!walletClient) throw new Error("Earn isn't available here.");
  const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/earn`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner, symbol: coin.symbol, amount: amount.toString(), action }) });
  const body = (await res.json().catch(() => null)) as { bytes?: string; error?: string } | null;
  if (!res.ok || !body?.bytes) throw new wallet.WalletInputError(body?.error ?? "Earn isn't answering. Try again in a minute.");
  const bytes = fromBase64(body.bytes);
  const sim = await walletClient.core.simulateTransaction({ transaction: bytes, include: { effects: true, balanceChanges: true } });
  const ran = sim.Transaction ?? sim.FailedTransaction;
  if (sim.$kind !== "Transaction" || !ran?.effects?.status.success) throw new Error(ran?.effects?.status.error?.message ?? "The network rejected this.");
  return { action, coin, amount, bytes, ...earn.checkEarnOutcome(owner, action, coin, amount, ran.balanceChanges ?? []) };
}

/** Sign exactly the checked bytes and run them. */
export const runEarn = (owner: passkey.PasskeyWallet, p: PreparedEarn) => signAndRun(owner, p.bytes, "confirm", p.action === "deposit" ? "The deposit failed on the network. Nothing moved." : "The withdrawal failed on the network. Nothing moved.");

/** Turn anything Earn can throw into a sentence for the screen. */
export const earnProblem = (e: unknown, action: earn.EarnAction) => problemText(e, action === "deposit" ? "deposit" : "withdrawal");

/** What `amount` (6-decimal dollars) earns in a year at `apy` percent, as "$12.40" or "less than $0.01". */
export function yearly(amount: bigint, apy: number | undefined): string | null {
  if (!apy || amount <= 0n) return null;
  const dollars = (Number(amount) / 1e6) * (apy / 100);
  return dollars < 0.01 ? "less than $0.01" : `$${dollars.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}
