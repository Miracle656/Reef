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

function node() {
  if (!walletClient) throw new Error("Swapping isn't available here");
  return walletClient;
}

/** The pool's step and minimum. Read once per visit: they change very rarely. */
export function useSwapRules(sender: string | null, market: swap.SwapMarket | null) {
  return useQuery({
    queryKey: ["swap-rules", market?.poolKey],
    enabled: Boolean(walletClient && market && sender),
    staleTime: 10 * 60_000,
    queryFn: () => swap.readSwapRules(swap.createSwapClient(node(), market!, sender!), market!),
  });
}

/** What `amount` would fetch: what fills in the other side while somebody types. See `swap.estimateSwap`. */
export const estimateSwap = async (...asked: swap.SwapAsk): Promise<swap.SwapEstimate> => swap.estimateSwap(node(), ...asked);

/** The exact swap, tried out on the network, ready to be signed. See `swap.prepareSwap`. */
export const prepareSwap = async (...asked: swap.SwapAsk): Promise<swap.PreparedSwap> => swap.prepareSwap(node(), ...asked);

/** Sign exactly the reviewed bytes and run them. Gives back what really happened, when the network says. */
export async function runSwap(owner: passkey.PasskeyWallet, market: swap.SwapMarket, sender: string, prepared: swap.PreparedSwap): Promise<{ digest: string; outcome: swap.SwapOutcome | null }> {
  const done = await signAndRun(owner, prepared.bytes, "swap", "The price moved before the swap landed, so it cancelled itself. Nothing was swapped.");
  return { digest: done.digest, outcome: done.gasUsed ? swap.readSwapOutcome(market, sender, done.balanceChanges, done.gasUsed) : null };
}
