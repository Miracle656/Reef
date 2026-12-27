import { useQuery } from "@tanstack/react-query";
import { swap, wallet, type passkey } from "@umbra/core";
import { walletConfig } from "./config";
import { problemText, signAndRun } from "./wallet-actions";
import { walletClient } from "./wallet-client";

/**
 * Swapping SUI for dollars and back, from the phone's wallet: the same steps
 * and the same checks as the web's lib/wallet-swap.ts (the rules themselves are
 * `swap` in @umbra/core), signed with the phone's passkey.
 */

/** The swap this build starts on (SUI for USDC), or null: there is no market for test money. The arrow turns it round with `swap.flipMarket`. */
export const swapMarket = walletConfig ? swap.swapMarket(walletConfig) : null;

/** A swap that has been quoted, built and tried out on the network, ready to be confirmed. */
export interface PreparedSwap extends swap.SwapOutcome {
  /** exactly what will be signed */
  bytes: Uint8Array;
  /** what was typed */
  amount: bigint;
  /** what the trade is expected to take: `amount` in whole steps of the market, or the dollars that buy whole steps */
  quantity: bigint;
  /** the swap cancels itself if it would pay out less than this */
  minReceived: bigint;
}

/** What the market would pay for what was typed, right now. An estimate: the review has the exact figures. */
export interface SwapEstimate {
  /** what the trade would take: the typed amount in whole steps (selling SUI), or the dollars that buy whole steps (buying it) */
  quantity: bigint;
  /** what comes out, in base units of the coin bought */
  out: bigint;
  /** why this wallet can't make the swap it is shown the price of (not enough of the coin, or no SUI for the network fee), or null */
  blocked: string | null;
}

/** Turn anything a swap can throw into a sentence for the screen. */
export function swapProblem(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (!(e instanceof wallet.WalletInputError)) {
    // Our own floor inside the transaction (see buildSwapTx).
    if (/InsufficientCoinBalance/i.test(raw)) return "That amount is too small for this market to swap.";
    // The pool's "less than the minimum came out" (code 12) has a sentence of its own in problemText.
    if (/MoveAbort/i.test(raw) && !/abort code:? 12\b[^]*swap_exact_quantity/i.test(raw)) return "The market couldn't take this swap right now. Try again in a moment.";
  }
  return problemText(e, "swap");
}

const client = (market: swap.SwapMarket, sender: string) => {
  if (!walletClient) throw new Error("Swapping isn't available here");
  return swap.createSwapClient(walletClient, market, sender);
};

/** The pool's step and minimum. Read once per visit: they change very rarely. */
export function useSwapRules(sender: string | null, market: swap.SwapMarket | null) {
  return useQuery({
    queryKey: ["swap-rules", market?.poolKey],
    enabled: Boolean(walletClient && market && sender),
    staleTime: 10 * 60_000,
    queryFn: () => swap.readSwapRules(client(market!, sender!), market!),
  });
}

/**
 * Ask the market what `amount` would fetch: what fills in the other side while
 * somebody types. It moves nothing and needs no signature. The price is asked
 * whatever the wallet holds, and `blocked` says what is missing; it throws a
 * WalletInputError only when the market itself can't trade the amount.
 */
export async function estimateSwap(market: swap.SwapMarket, sender: string, amount: bigint, held: bigint, heldSui: bigint, rules: swap.SwapRules): Promise<SwapEstimate> {
  // First as if the wallet held anything: only the market's own rules (its minimum and its steps) can refuse.
  const plenty = 1n << 100n;
  const plan = swap.planSwap(market, rules, amount, plenty, plenty);
  const quote = await swap.quoteSwap(client(market, sender), market, plan.offer);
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
}

/**
 * Quote, build and try out a swap of `amount` from `sender`, who holds `held`
 * of what is sold and `heldSui` SUI. What comes back is what the network says
 * would happen right now.
 */
export async function prepareSwap(market: swap.SwapMarket, sender: string, amount: bigint, held: bigint, heldSui: bigint, rules: swap.SwapRules): Promise<PreparedSwap> {
  // Selling SUI: what was typed, as a whole number of the market's steps, with its fee added on top.
  // Buying SUI: the dollars typed; the market takes what buys whole steps and hands the rest back.
  const plan = swap.planSwap(market, rules, amount, held, heldSui);
  const db = client(market, sender);
  const quote = await swap.quoteSwap(db, market, plan.offer);
  swap.checkQuote(market, rules, quote);
  const minReceived = swap.minOutFor(quote.out);

  const bytes = await swap.buildSwapTx(db, market, sender, plan.offer, minReceived).build({ client: walletClient! });
  const sim = await walletClient!.core.simulateTransaction({ transaction: bytes, include: { effects: true, balanceChanges: true } });
  const ran = sim.Transaction ?? sim.FailedTransaction;
  if (sim.$kind !== "Transaction" || !ran?.effects?.status.success) throw new Error(ran?.effects?.status.error?.message ?? "The network rejected this swap");
  const outcome = swap.readSwapOutcome(market, sender, ran.balanceChanges ?? [], ran.effects.gasUsed);
  // Never offer to sign a swap that wouldn't pay out what was quoted, or that takes more than was typed.
  if (outcome.received < minReceived || outcome.paid <= 0n || (market.side === "buy" && outcome.paid > amount)) throw new Error("This swap wouldn't pay out what was quoted. Nothing was swapped.");
  return { bytes, amount, quantity: swap.spendFor(market, plan, quote), minReceived, ...outcome };
}

/** Sign exactly the reviewed bytes and run them. Gives back what really happened, when the network says. */
export async function runSwap(owner: passkey.PasskeyWallet, market: swap.SwapMarket, sender: string, prepared: PreparedSwap): Promise<{ digest: string; outcome: swap.SwapOutcome | null }> {
  const done = await signAndRun(owner, prepared.bytes, "swap", "The price moved before the swap landed, so it cancelled itself. Nothing was swapped.");
  return { digest: done.digest, outcome: done.gasUsed ? swap.readSwapOutcome(market, sender, done.balanceChanges, done.gasUsed) : null };
}
