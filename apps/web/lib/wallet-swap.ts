"use client";

/**
 * Swap SUI for USDC from the wallet, or USDC for SUI (see `swap` in @umbra/core for the rules).
 *
 * Kept apart from lib/wallet.ts on purpose: this file pulls in the DeepBook SDK,
 * so it is only loaded when the swap screen is opened.
 */
import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { passkey, swap, wallet } from "@umbra/core";
import { walletConfig } from "./config";
import { sendErrorMessage, useWalletExecute, walletClient } from "./wallet";

/** The swap this build offers (SUI for USDC), or null (mainnet only). The arrow on the screen turns it round with `swap.flipMarket`. */
export const swapMarket = walletConfig ? swap.swapMarket(walletConfig) : null;

const PASSKEY_FAILURES = new Set(["NotAllowedError", "AbortError", "SecurityError", "NotSupportedError"]);

/** Turn anything a swap can throw into something a person can act on. */
export function swapErrorMessage(e: unknown): string {
  if (e instanceof wallet.WalletInputError) return e.message;
  if (e instanceof passkey.PasskeyError || PASSKEY_FAILURES.has((e as { name?: string } | null)?.name ?? "")) {
    return passkey.describePasskeyError(e, "swap").message;
  }
  const raw = e instanceof Error ? e.message : String(e);
  // The pool's own "less than the minimum came out" abort: the price moved since the quote.
  if (/abort code:? 12\b[^]*swap_exact_quantity/i.test(raw)) return "The price moved while the swap was being prepared. Try again.";
  // Our own floor inside the transaction (see buildSwapTx).
  if (/InsufficientCoinBalance/i.test(raw)) return "That amount is too small for this market to swap.";
  if (/MoveAbort/i.test(raw)) return "The market couldn't take this swap right now. Try again in a moment.";
  // A swap is built against the wallet's SUI at that instant, down to the last unit of its address
  // balance. The amount was already checked against the balance on the screen, so the network saying
  // "insufficient" here means the balance moved in between (spent from another device or app). Seen on
  // mainnet with wallets that trade every few seconds; "you don't have enough" would contradict the screen.
  if (/withdraw reservation|insufficient address balance|unable to perform gas selection/i.test(raw)) {
    return "Your SUI balance changed while this swap was being prepared. Nothing was swapped. Try again.";
  }
  // Everything else (not enough for the fee, network trouble) reads the same as for sending.
  return sendErrorMessage(e).replace("transfer", "swap").replace("Nothing was sent", "Nothing was swapped");
}

/** The pool's step and minimum. Read once per visit: they change very rarely. */
export function useSwapRules(sender: string | null, market: swap.SwapMarket | null = swapMarket) {
  return useQuery({
    queryKey: ["swap-rules", market?.poolKey],
    enabled: Boolean(walletClient && market && sender),
    staleTime: 10 * 60_000,
    queryFn: () => swap.readSwapRules(swap.createSwapClient(walletClient!, market!, sender!), market!),
  });
}

export function useWalletSwap() {
  const { execute, canSign } = useWalletExecute();

  /** What the typed amount would fetch: see `swap.estimateSwap`. It fills in the "you get" side while someone types. */
  const estimate = useCallback(async (...asked: swap.SwapAsk): Promise<swap.SwapEstimate> => swap.estimateSwap(node(), ...asked), []);

  /** The exact swap, tried out on the network: see `swap.prepareSwap`. Needs no signature, so it also works for a read-only preview. */
  const prepare = useCallback(async (...asked: swap.SwapAsk): Promise<swap.PreparedSwap> => swap.prepareSwap(node(), ...asked), []);

  /** Sign exactly the reviewed bytes and run them. Gives back what really happened. */
  const run = useCallback(
    async (market: swap.SwapMarket, sender: string, prepared: swap.PreparedSwap): Promise<{ digest: string; outcome: swap.SwapOutcome | null }> => {
      const done = await execute(prepared.bytes, "The price moved before the swap landed, so it cancelled itself. Nothing was swapped.");
      const outcome = done.gasUsed ? swap.readSwapOutcome(market, sender, done.balanceChanges, done.gasUsed) : null;
      return { digest: done.digest, outcome };
    },
    [execute],
  );

  return { estimate, prepare, run, canSign };
}

function node() {
  if (!walletClient) throw new Error("Swapping isn't available here");
  return walletClient;
}
