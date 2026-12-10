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

/** A swap that has been quoted, built and dry-run, ready for the user to confirm. */
export interface PreparedSwap extends swap.SwapOutcome {
  /** exactly what will be signed */
  bytes: Uint8Array;
  /** what the user typed */
  amount: bigint;
  /** what the trade is expected to take: `amount` in whole steps of the market, or the dollars that buy whole steps */
  quantity: bigint;
  /** the swap cancels itself if it would pay out less than this */
  minReceived: bigint;
}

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

/** What the market would pay for what was typed, right now. An estimate: the review step has the exact figures. */
export interface SwapEstimate {
  /** what the trade would take: the typed amount in whole steps (selling SUI), or the dollars that buy whole steps (buying it) */
  quantity: bigint;
  /** what comes out, in base units of the coin bought */
  out: bigint;
  /** why this wallet can't make the swap it is being shown the price of (not enough of the coin, or no SUI for the network fee), or null */
  blocked: string | null;
}

export function useWalletSwap() {
  const { execute, canSign } = useWalletExecute();

  /**
   * Ask the market what the typed `amount` would fetch. Moves nothing and needs
   * no signature; it is what fills in the "you get" side while someone types.
   * The price is fetched whatever the wallet holds: someone with too little
   * still sees what the amount would fetch, and `blocked` says what is missing.
   * Throws a WalletInputError only when the market itself can't trade the
   * amount (under its minimum).
   */
  const estimate = useCallback(async (market: swap.SwapMarket, sender: string, amount: bigint, held: bigint, heldSui: bigint, rules: swap.SwapRules): Promise<SwapEstimate> => {
    if (!walletClient) throw new Error("Swapping isn't available here");
    // First as if the wallet held anything: only the market's own rules (its minimum and its steps) can refuse.
    const plenty = 1n << 100n;
    const plan = swap.planSwap(market, rules, amount, plenty, plenty);
    const quote = await swap.quoteSwap(swap.createSwapClient(walletClient, market, sender), market, plan.offer);
    swap.checkQuote(market, rules, quote);
    // Then against what the wallet really holds.
    let blocked: string | null = null;
    try {
      swap.planSwap(market, rules, amount, held, heldSui);
    } catch (e) {
      if (!(e instanceof wallet.WalletInputError)) throw e;
      blocked = e.message;
    }
    return { quantity: swap.spendFor(market, plan, quote), out: quote.out, blocked };
  }, []);

  /**
   * Quote, build and dry-run a swap of the `amount` typed (base units of what
   * is sold) from `sender`, who holds `held` of it and `heldSui` SUI. What comes back is what the network says
   * would happen right now. Needs no signature, so it also works for a
   * read-only preview.
   */
  const prepare = useCallback(async (market: swap.SwapMarket, sender: string, amount: bigint, held: bigint, heldSui: bigint, rules: swap.SwapRules): Promise<PreparedSwap> => {
    if (!walletClient) throw new Error("Swapping isn't available here");
    // Selling SUI: what was typed, as a whole number of the market's steps, with its fee added on top.
    // Buying SUI: the dollars typed; the market takes what buys whole steps and hands the rest back.
    const plan = swap.planSwap(market, rules, amount, held, heldSui);
    const { offer } = plan;
    const db = swap.createSwapClient(walletClient, market, sender);

    const quote = await swap.quoteSwap(db, market, offer);
    swap.checkQuote(market, rules, quote);
    const quantity = swap.spendFor(market, plan, quote);
    const minReceived = swap.minOutFor(quote.out);

    const tx = swap.buildSwapTx(db, market, sender, offer, minReceived);
    const bytes = await tx.build({ client: walletClient });
    const sim = await walletClient.core.simulateTransaction({ transaction: bytes, include: { effects: true, balanceChanges: true } });
    const ran = sim.Transaction ?? sim.FailedTransaction;
    if (sim.$kind !== "Transaction" || !ran?.effects?.status.success) {
      throw new Error(ran?.effects?.status.error?.message ?? "The network rejected this swap");
    }
    const outcome = swap.readSwapOutcome(market, sender, ran.balanceChanges ?? [], ran.effects.gasUsed);
    // Belt and braces: never offer to sign a swap that wouldn't pay out what was quoted, or that takes more than was typed.
    if (outcome.received < minReceived || outcome.paid <= 0n || (market.side === "buy" && outcome.paid > amount)) throw new Error("This swap wouldn't pay out what was quoted. Nothing was swapped.");
    return { bytes, amount, quantity, minReceived, ...outcome };
  }, []);

  /** Sign exactly the reviewed bytes and run them. Gives back what really happened. */
  const run = useCallback(
    async (market: swap.SwapMarket, sender: string, prepared: PreparedSwap): Promise<{ digest: string; outcome: swap.SwapOutcome | null }> => {
      const done = await execute(prepared.bytes, "The price moved before the swap landed, so it cancelled itself. Nothing was swapped.");
      const outcome = done.gasUsed ? swap.readSwapOutcome(market, sender, done.balanceChanges, done.gasUsed) : null;
      return { digest: done.digest, outcome };
    },
    [execute],
  );

  return { estimate, prepare, run, canSign };
}
