"use client";

/**
 * Client side of Earn: talks to ReeF's own /api/earn (which talks to NAVI),
 * and checks what the server built before asking for a signature.
 */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fromBase64 } from "@mysten/sui/utils";
import { ANSWER_MS, earn, fetchWithin, wallet } from "@umbra/core";
import { walletConfig } from "./config";
import { useWalletExecute, walletClient } from "./wallet";

export interface EarnInfo {
  available: boolean;
  rates: earn.EarnRate[];
  positions: earn.EarnPosition[];
}

/** Today's rates and what this wallet has deposited. */
export function useEarn(address: string | null) {
  return useQuery({
    queryKey: ["earn", address],
    enabled: Boolean(address && walletConfig && earn.earnCoins(walletConfig).length > 0),
    staleTime: 20_000,
    refetchInterval: 60_000,
    queryFn: async (): Promise<EarnInfo> => {
      const res = await fetchWithin(ANSWER_MS, `/api/earn?owner=${address}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Earn can't be read right now.");
      const body = (await res.json()) as { available?: boolean; rates?: earn.EarnRate[]; positions?: { symbol: string; supplied: string }[] };
      return { available: Boolean(body.available), rates: body.rates ?? [], positions: (body.positions ?? []).map((p) => ({ symbol: p.symbol, supplied: BigInt(p.supplied) })) };
    },
  });
}

/** A deposit or withdrawal that has been built, dry-run and checked, ready to confirm. */
export interface PreparedEarn extends earn.EarnOutcome {
  action: earn.EarnAction;
  coin: wallet.WalletCoin;
  amount: bigint;
  /** exactly what will be signed */
  bytes: Uint8Array;
}

export function useEarnActions() {
  const { execute, canSign } = useWalletExecute();
  const qc = useQueryClient();

  /**
   * Ask the server to build it, then run those exact bytes on the network from
   * here and make sure they do what was asked and nothing else. Needs no
   * signature, so it also works in a read-only preview.
   */
  const prepare = useCallback(async (owner: string, action: earn.EarnAction, coin: wallet.WalletCoin, amount: bigint): Promise<PreparedEarn> => {
    if (!walletClient) throw new Error("Earn isn't available here.");
    const res = await fetchWithin(ANSWER_MS, "/api/earn", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner, symbol: coin.symbol, amount: amount.toString(), action }), cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { bytes?: string; error?: string } | null;
    if (!res.ok || !body?.bytes) throw new wallet.WalletInputError(body?.error ?? "Earn isn't answering. Try again in a minute.");
    const bytes = fromBase64(body.bytes);
    const sim = await walletClient.core.simulateTransaction({ transaction: bytes, include: { effects: true, balanceChanges: true } });
    const ran = sim.Transaction ?? sim.FailedTransaction;
    if (sim.$kind !== "Transaction" || !ran?.effects?.status.success) throw new Error(ran?.effects?.status.error?.message ?? "The network rejected this.");
    const outcome = earn.checkEarnOutcome(owner, action, coin, amount, ran.balanceChanges ?? []);
    return { action, coin, amount, bytes, ...outcome };
  }, []);

  /** Sign exactly the checked bytes and run them. */
  const run = useCallback(
    async (prepared: PreparedEarn): Promise<{ digest: string }> => {
      const done = await execute(prepared.bytes, prepared.action === "deposit" ? "The deposit failed on the network. Nothing moved." : "The withdrawal failed on the network. Nothing moved.");
      await qc.invalidateQueries({ queryKey: ["earn"] });
      return { digest: done.digest };
    },
    [execute, qc],
  );

  return { prepare, run, canSign };
}

/** Turn anything Earn can throw into something a person can act on. */
export function earnErrorMessage(e: unknown): string {
  if (e instanceof wallet.WalletInputError || e instanceof wallet.LostAnswerError) return e.message;
  const raw = e instanceof Error ? e.message : String(e);
  if (/wasn't signed/.test(raw)) return raw;
  if (wallet.isNoAnswer(e)) return "Couldn't reach the network. Check your connection and try again.";
  if (/withdraw reservation|insufficient address balance|unable to perform gas selection/i.test(raw)) return "Your balance changed while this was being prepared. Nothing moved. Try again.";
  if (/insufficient\s*gas|gas\s*balance|no valid gas/i.test(raw)) return "This needs a little SUI in your wallet for the network fee.";
  if (/NotAllowedError|AbortError|cancel/i.test(`${(e as { name?: string } | null)?.name ?? ""} ${raw}`)) return "You closed the passkey prompt. Nothing moved.";
  return raw.length > 160 ? "That couldn't be done right now. Nothing moved. Try again in a moment." : raw;
}
