/**
 * Swap SUI for USDC inside the wallet, and USDC back for SUI, on DeepBook
 * (Sui's on-chain order book).
 *
 * People get paid in SUI but the wallet is about dollars (and cash-out only
 * takes dollars), so this turns one into the other. The wallet trades straight
 * against the public SUI/USDC book: no account with anyone, and the coins never
 * leave the user's own address except into the trade itself.
 *
 * ReeF takes no fee. When somebody else brought the person swapping to ReeF,
 * 0.5% of the dollars goes to them, inside the same transaction (`inviter.ts`):
 * out of what is bought when SUI is sold, on top of what is spent when it is
 * bought. The amount is fixed when the swap is built, so the figure on the
 * review screen is the one that is signed.
 *
 * How the pool behaves (measured on mainnet, 2026-11):
 * - it trades SUI in steps (0.1 SUI) and not below a minimum (1 SUI); whatever
 *   doesn't fit a whole step comes straight back
 * - its fee (about 0.025%) is taken out of the SUI going in, so no DEEP token is
 *   needed. To sell exactly what the user typed, the wallet hands over that
 *   much plus the fee (`offerFor`)
 * - a swap too small to trade "succeeds" and does nothing, and the pool skips
 *   its own minimum-to-receive check when that happens. So the transaction
 *   built here checks the minimum itself, and fails outright rather than charge
 *   a network fee for nothing
 *
 * The flow mirrors sending: quote, build, dry-run, show that result, then sign
 * exactly those bytes. The minimum to receive is inside the signed transaction,
 * so if the price moves too far before it lands the swap cancels itself.
 *
 * The other way round (USDC for SUI, a market with `side: "buy"`) uses the same
 * pool and the same flow, with these differences:
 * - the pool still deals in whole steps of SUI, so it spends as much of the
 *   USDC offered as buys a whole number of steps (at least the minimum, 1 SUI)
 *   and hands the rest straight back. What was really spent is read from the
 *   dry run, like everything else on the review screen
 * - its fee comes out of the USDC going in
 * - the network fee is still paid in SUI, and it can't be paid out of the SUI
 *   being bought. So the wallet must already hold {@link SWAP_FEE_RESERVE}
 *
 * This file pulls in the DeepBook SDK, so the web app loads it only when the
 * swap screen is opened.
 */
import { DeepBookClient, mainnetCoins, type DeepBookCompatibleClient } from "@mysten/deepbook-v3";
import { Transaction, type TransactionObjectArgument } from "@mysten/sui/transactions";
import { normalizeStructTag, normalizeSuiAddress } from "@mysten/sui/utils";
import type { ClientWithCoreApi } from "@mysten/sui/client";
import { SWAP_NETWORK, WalletInputError, formatAmount, inviterPart, roomForInviter, type WalletCoin, type WalletConfig, type WalletNetwork } from "./index";

/** Which way a swap goes: "sell" is SUI for dollars, "buy" is dollars for SUI. */
export type SwapSide = "sell" | "buy";

export interface SwapMarket {
  network: WalletNetwork;
  /** "sell": the pool's own coin (SUI) is sold for dollars. "buy": dollars buy it. */
  side: SwapSide;
  /** DeepBook's name for the pool */
  poolKey: string;
  /** what is sold */
  from: WalletCoin;
  /** what is bought */
  to: WalletCoin;
  /** DeepBook's own token. Swaps here never spend it, but the pool's call takes a (empty) coin of it. */
  deepType: string;
  /** the wallet that gets the inviter's part, or null: nobody earns on this wallet's swaps, and there is none */
  inviters: string | null;
}

/**
 * The dollars SUI can be swapped with, and DeepBook's public book for each.
 * Both books count their steps in SUI, so everything below is the same for
 * either; only the pool, its fee and its step differ (read by
 * {@link readSwapRules}). Measured on mainnet, 2026-12: 100 SUI fetched 59.69
 * USDC and 59.60 USDSUI.
 */
const DOLLAR_POOLS = { USDC: "SUI_USDC", USDSUI: "SUI_USDSUI" } as const;
export type SwapDollar = keyof typeof DOLLAR_POOLS;
export const SWAP_DOLLARS = Object.keys(DOLLAR_POOLS) as SwapDollar[];

/**
 * A swap this wallet offers, or null: SUI for `dollar` ("sell") or `dollar`
 * for SUI ("buy"). Mainnet only: the testnet DeepBook trades its own test
 * dollar, not the test USDC the wallet holds.
 */
export function swapMarket(config: WalletConfig, side: SwapSide = "sell", dollar: SwapDollar = "USDC", inviters: string | null = null): SwapMarket | null {
  if (config.network !== SWAP_NETWORK) return null;
  const poolKey = DOLLAR_POOLS[dollar];
  const sui = config.coins.find((c) => c.symbol === "SUI");
  const usd = config.coins.find((c) => c.symbol === dollar);
  const deep = mainnetCoins.DEEP;
  if (!poolKey || !sui || !usd || !deep) return null;
  const [from, to] = side === "sell" ? [sui, usd] : [usd, sui];
  return { network: config.network, side, poolKey, from, to, deepType: deep.type, inviters };
}

/** The dollar a market trades SUI with. */
export function marketDollar(market: SwapMarket): WalletCoin {
  return market.side === "sell" ? market.to : market.from;
}

/** The dollars `config` can swap SUI with: what a "which dollar" choice offers. */
export function swapDollars(config: WalletConfig): WalletCoin[] {
  return SWAP_DOLLARS.flatMap((d) => {
    const m = swapMarket(config, "sell", d);
    return m ? [m.to] : [];
  });
}

/** The same market the other way round: what the arrow between the two coins does. */
export function flipMarket(market: SwapMarket): SwapMarket {
  return { ...market, side: market.side === "sell" ? "buy" : "sell", from: market.to, to: market.from };
}

/** The coin the pool counts its steps in (SUI), whichever way the swap goes. */
export function stepCoin(market: SwapMarket): WalletCoin {
  return market.side === "sell" ? market.from : market.to;
}

/**
 * The most a swap's network fee can come to (its gas budget), in MIST. The
 * real fee is a small fraction of this. "Swap everything" keeps this much back,
 * because the fee is paid from the same SUI.
 */
export const SWAP_FEE_RESERVE = 50_000_000n; // 0.05 SUI

/** How far the price may move against the user between the review and the swap landing, in hundredths of a percent. */
export const SWAP_SLIPPAGE_BPS = 100n; // 1%

/** The least the user will accept for a quoted amount: the quote less the allowed slippage, never zero. */
export function minOutFor(quoted: bigint, slippageBps: bigint = SWAP_SLIPPAGE_BPS): bigint {
  const min = (quoted * (10_000n - slippageBps)) / 10_000n;
  return min > 0n ? min : 1n;
}

/** A DeepBook client for `sender`'s swaps. Reads go through simulation, so `sender` needs no funds to quote. */
export function createSwapClient(client: DeepBookCompatibleClient, market: SwapMarket, sender: string): DeepBookClient {
  return new DeepBookClient({ client, address: sender, network: market.network });
}

export interface SwapRules {
  /** the pool trades whole multiples of this, in base units of {@link stepCoin} (SUI) */
  step: bigint;
  /** and nothing smaller than this */
  smallest: bigint;
  /** the pool's fee on what goes in, in billionths (250_000 = 0.025%) */
  feePpb: bigint;
}

const baseUnits = (human: number, decimals: number) => BigInt(Math.round(human * 10 ** decimals));
const BILLION = 1_000_000_000n;

/**
 * A fee paid out of the coin going in costs this much more than one paid in
 * DEEP (DeepBook's `fee_penalty_multiplier`). If DeepBook ever changes it, a
 * swap sells one step less than asked and the review screen says so: nothing
 * else depends on this number.
 */
const INPUT_FEE_MULTIPLIER = 1.25;

/** The pool's step, minimum and fee. */
export async function readSwapRules(db: DeepBookClient, market: SwapMarket): Promise<SwapRules> {
  const [book, trade] = await Promise.all([db.poolBookParams(market.poolKey), db.poolTradeParams(market.poolKey)]);
  return {
    step: baseUnits(book.lotSize, stepCoin(market).decimals),
    smallest: baseUnits(book.minSize, stepCoin(market).decimals),
    feePpb: BigInt(Math.round(trade.takerFee * INPUT_FEE_MULTIPLIER * 1e9)),
  };
}

/** What was typed, rounded down to what the pool can sell (a whole number of steps). */
export function sellable(rules: SwapRules, typed: bigint): bigint {
  return typed > 0n ? typed - (typed % rules.step) : 0n;
}

/**
 * How much to hand the pool so that exactly `quantity` is sold. The pool takes
 * its fee out of what goes in, so offering the quantity alone would sell one
 * step less. Rounded up, plus one unit, so rounding can't fall short.
 */
export function offerFor(rules: SwapRules, quantity: bigint): bigint {
  return quantity + (quantity * rules.feePpb + BILLION - 1n) / BILLION + 1n;
}

/**
 * The most that can be sold from `balance`: a whole number of steps, with the
 * pool's fee on top and the network-fee reserve kept back. 0 when there isn't
 * enough for a swap at all.
 */
export function maxSwap(rules: SwapRules, balance: bigint): bigint {
  const spare = balance - SWAP_FEE_RESERVE;
  if (spare <= 0n) return 0n;
  let most = sellable(rules, (spare * BILLION) / (BILLION + rules.feePpb));
  // Rounding in offerFor can push the last step just out of reach.
  if (most > 0n && offerFor(rules, most) > spare) most -= rules.step;
  return most >= rules.smallest ? most : 0n;
}

/**
 * What a "25%" or "50%" button fills in: that share of `balance`, as a whole
 * number of steps and never more than {@link maxSwap}. 100 is the most that can
 * be swapped. 0 when the share is under the pool's minimum, so the button can
 * be switched off instead of filling in an amount that would be refused.
 */
export function swapShare(rules: SwapRules, balance: bigint, percent: bigint): bigint {
  const most = maxSwap(rules, balance);
  if (most <= 0n || percent <= 0n) return 0n;
  if (percent >= 100n) return most;
  const part = sellable(rules, (balance * percent) / 100n);
  const capped = part > most ? most : part;
  return capped >= rules.smallest ? capped : 0n;
}

/**
 * Check a quantity to sell before asking the network about it. `quantity` and
 * `balance` are in base units of what is sold. Throws {@link WalletInputError}
 * with a sentence for the screen.
 */
export function checkSwapAmount(market: SwapMarket, rules: SwapRules, quantity: bigint, balance: bigint): void {
  const { from } = market;
  const show = (v: bigint) => `${formatAmount(v, from.decimals, 4)} ${from.symbol}`;
  if (quantity <= 0n) throw new WalletInputError("Enter an amount");
  if (quantity < rules.smallest) throw new WalletInputError(`The smallest swap is ${show(rules.smallest)}`);
  if (quantity % rules.step !== 0n) throw new WalletInputError(`This market trades ${from.symbol} in steps of ${show(rules.step)}`);
  if (quantity > balance) throw new WalletInputError(`You only have ${show(balance)}`);
  if (offerFor(rules, quantity) + SWAP_FEE_RESERVE > balance) {
    const most = maxSwap(rules, balance);
    throw new WalletInputError(
      most > 0n
        ? `${show(SWAP_FEE_RESERVE)} stays behind for the network fee, so the most you can swap is ${show(most)}`
        : `You need a little more ${from.symbol}: a swap keeps ${show(SWAP_FEE_RESERVE)} back for the network fee`,
    );
  }
}

/**
 * What a "25%" / "50%" / "Max" button fills in, whichever way the swap goes.
 * Selling SUI it is {@link swapShare}. Buying SUI it is that share of the
 * dollars, in whole cents: the network fee isn't paid from them, so Max is all
 * of them. 0 switches the button off.
 */
export function quickAmount(market: SwapMarket, rules: SwapRules, balance: bigint, percent: bigint): bigint {
  if (market.side === "sell") return swapShare(rules, balance, percent);
  if (balance <= 0n || percent <= 0n) return 0n;
  if (percent >= 100n) return balance;
  const cent = 10n ** BigInt(Math.max(market.from.decimals - 2, 0));
  const part = (balance * percent) / 100n;
  return part - (part % cent);
}

/**
 * Turn what the user typed into a swap: the quantity the pool will sell (typed,
 * rounded down to a whole step) and what to hand it for that (the quantity plus
 * its fee). Throws {@link WalletInputError} if it can't be done from `balance`.
 *
 * Buying SUI, what is typed is dollars. The inviter's part has to fit in them,
 * if there is one, and all the rest is offered: the pool decides how much of that buys whole steps (see
 * {@link quoteSwap}). `suiBalance` is then the wallet's SUI, which must cover the
 * network fee.
 */
export function planSwap(
  market: SwapMarket,
  rules: SwapRules,
  typed: bigint,
  balance: bigint,
  suiBalance: bigint = balance,
): { quantity: bigint; offer: bigint } {
  if (typed <= 0n) throw new WalletInputError("Enter an amount");
  if (market.side === "buy") {
    const { from } = market;
    if (typed > balance) throw new WalletInputError(`You only have ${formatAmount(balance, from.decimals, 4)} ${from.symbol}`);
    if (suiBalance < SWAP_FEE_RESERVE) {
      const need = `${formatAmount(SWAP_FEE_RESERVE, market.to.decimals, 4)} ${market.to.symbol}`;
      throw new WalletInputError(`The network fee is paid in ${market.to.symbol}, so this wallet needs ${need} before it can swap`);
    }
    return { quantity: typed, offer: market.inviters ? roomForInviter(typed) : typed };
  }
  const quantity = sellable(rules, typed);
  // A typed amount under one step rounds to nothing: say what the minimum is, not "enter an amount".
  checkSwapAmount(market, rules, quantity > 0n ? quantity : 1n, balance);
  return { quantity, offer: offerFor(rules, quantity) };
}

export interface SwapQuote {
  /** what would be received, in base units of what is bought */
  out: bigint;
  /** what would come back unswapped, in base units of what is sold */
  back: bigint;
}

/** Ask the pool what handing it `offer` would fetch right now, with its fee paid out of the offer. Moves nothing. */
export async function quoteSwap(db: DeepBookClient, market: SwapMarket, offer: bigint): Promise<SwapQuote> {
  if (market.side === "buy") {
    const q = await db.getBaseQuantityOutInputFee(market.poolKey, offer);
    return { out: baseUnits(q.baseOut, market.to.decimals), back: baseUnits(q.quoteOut, market.from.decimals) };
  }
  const q = await db.getQuoteQuantityOutInputFee(market.poolKey, offer);
  return { out: baseUnits(q.quoteOut, market.to.decimals), back: baseUnits(q.baseOut, market.from.decimals) };
}

/**
 * Refuse a quote that would trade nothing, with a sentence for the screen.
 * Buying, that means the dollars offered don't reach the pool's smallest trade.
 */
export function checkQuote(market: SwapMarket, rules: SwapRules, quote: SwapQuote): void {
  if (quote.out > 0n) return;
  if (market.side === "buy") {
    const { to } = market;
    throw new WalletInputError(`That is too little: the smallest swap buys ${formatAmount(rules.smallest, to.decimals, 4)} ${to.symbol}`);
  }
  throw new WalletInputError("The market won't take that amount right now. Try a different amount.");
}

export interface SwapTerms {
  /** what leaves the wallet for the swap, in base units of what is sold. Buying SUI: the dollars traded and the inviter's part, not what the pool hands back */
  spend: bigint;
  /** what arrives, the inviter's part already taken out, in base units of what is bought */
  receive: bigint;
  /** the swap cancels itself if less than this would arrive */
  least: bigint;
  /** what goes to whoever brought this person to ReeF, in base units of the market's dollar; 0 when nobody did */
  forInviter: bigint;
}

/** What a quoted swap comes to for the wallet, with the inviter's part in it. */
export function swapTerms(market: SwapMarket, plan: { quantity: bigint; offer: bigint }, quote: SwapQuote): SwapTerms {
  if (market.side === "sell") {
    const forInviter = market.inviters ? inviterPart(quote.out) : 0n;
    return { spend: plan.quantity, receive: quote.out - forInviter, least: minOutFor(quote.out) - forInviter, forInviter };
  }
  const traded = plan.offer > quote.back ? plan.offer - quote.back : 0n;
  const forInviter = market.inviters ? inviterPart(traded) : 0n;
  return { spend: traded + forInviter, receive: quote.out, least: minOutFor(quote.out), forInviter };
}

/** What one SUI came to on the market, in base units of its dollar. The inviter's part isn't in it: it is shown on its own. */
export function marketRate(market: SwapMarket, spend: bigint, receive: bigint, forInviter: bigint): bigint {
  const [sui, dollars] = market.side === "sell" ? [spend, receive + forInviter] : [receive, spend - forInviter];
  return sui > 0n ? (dollars * 10n ** BigInt(stepCoin(market).decimals)) / sui : 0n;
}

/**
 * The swap itself. `amount` of what is sold goes in (see {@link offerFor}); the transaction fails
 * unless the wallet gets at least `minOut` of what is bought, once `forInviter`
 * is paid (both from {@link swapTerms}). That is enforced twice: by the pool, and by
 * this transaction (see below), because the pool returns early without checking
 * when the amount is under its minimum size.
 */
export function buildSwapTx(db: DeepBookClient, market: SwapMarket, sender: string, amount: bigint, minOut: bigint, forInviter = 0n): Transaction {
  if (amount <= 0n) throw new WalletInputError("Enter an amount");
  if (minOut <= 0n) throw new Error("buildSwapTx: a swap must set a minimum to receive");
  const { inviters } = market;
  if (forInviter < 0n || (forInviter > 0n && !inviters)) throw new Error("buildSwapTx: the inviter's part needs somewhere to go");
  const tx = new Transaction();
  tx.setSender(normalizeSuiAddress(sender));
  /** The inviter's part goes into the balance of the wallet it is for, which leaves no coins lying about. `cut` gives the dollars. */
  const payInviter = (cut: (amount: bigint) => TransactionObjectArgument) => {
    if (forInviter > 0n && inviters) tx.moveCall({ target: "0x2::coin::send_funds", typeArguments: [marketDollar(market).type], arguments: [cut(forInviter), tx.pure.address(inviters)] });
  };
  // The SDK would otherwise reserve 0.25 SUI for the fee, more than a small wallet holds.
  tx.setGasBudget(SWAP_FEE_RESERVE);
  if (market.side === "buy") {
    // No DEEP is offered, so the pool takes its fee from the dollars going in.
    const [suiBought, unspent, noDeep] = db.deepBook.swapExactQuoteForBase({ poolKey: market.poolKey, amount, deepAmount: 0n, minOut })(tx);
    tx.moveCall({ target: "0x2::coin::destroy_zero", typeArguments: [market.deepType], arguments: [noDeep] });
    // Our own minimum, as below: taking `minOut` out of a coin that holds less aborts everything.
    const [least] = tx.splitCoins(suiBought, [minOut]);
    tx.mergeCoins(suiBought, [least]);
    // The SUI joins the wallet's own SUI; the dollars that didn't buy a whole step go back.
    tx.mergeCoins(tx.gas, [suiBought]);
    tx.transferObjects([unspent], normalizeSuiAddress(sender));
    // Out of the wallet's own dollars, beside what the pool was offered.
    payInviter((amount) => tx.coin({ type: market.from.type, balance: amount }));
    return tx;
  }
  // No DEEP is offered, so the pool takes its fee from the SUI going in.
  const [unsold, bought, deep] = db.deepBook.swapExactBaseForQuote({ poolKey: market.poolKey, amount, deepAmount: 0n, minOut: minOut + forInviter })(tx);
  // What didn't fit a whole step goes back into the coin it came from.
  tx.mergeCoins(tx.gas, [unsold]);
  // The DEEP coin went in empty and comes back empty: don't leave an empty coin behind.
  tx.moveCall({ target: "0x2::coin::destroy_zero", typeArguments: [market.deepType], arguments: [deep] });
  payInviter((amount) => tx.splitCoins(bought, [amount])[0]!);
  // Our own minimum: taking `minOut` out of a coin that holds less aborts the
  // whole transaction. Then it is put straight back.
  const [floor] = tx.splitCoins(bought, [minOut]);
  tx.mergeCoins(bought, [floor]);
  tx.transferObjects([bought], normalizeSuiAddress(sender));
  return tx;
}

export interface SwapOutcome {
  /** received, in base units of what is bought */
  received: bigint;
  /** what left the wallet for the trade itself (sold plus the pool's fee; buying, what was handed back is not counted), in base units of what is sold */
  paid: bigint;
  /** network fee in MIST, never below zero */
  fee: bigint;
}

interface GasUsed {
  computationCost: string | bigint;
  storageCost: string | bigint;
  storageRebate: string | bigint;
}

/**
 * Read what a simulated (or executed) swap did to `sender`, from the network's
 * own account of it. The network fee is paid in SUI: selling SUI it is taken
 * back out of the change in what was sold, buying SUI it is added back to what
 * was received.
 */
export function readSwapOutcome(
  market: SwapMarket,
  sender: string,
  balanceChanges: readonly { coinType: string; address: string; amount: string | bigint }[],
  gasUsed: GasUsed,
): SwapOutcome {
  const me = normalizeSuiAddress(sender);
  const change = (coin: WalletCoin) =>
    balanceChanges
      .filter((c) => normalizeSuiAddress(c.address) === me && normalizeStructTag(c.coinType) === normalizeStructTag(coin.type))
      .reduce((sum, c) => sum + BigInt(c.amount), 0n);
  const netFee = BigInt(gasUsed.computationCost) + BigInt(gasUsed.storageCost) - BigInt(gasUsed.storageRebate);
  // selling SUI: change in SUI = -(paid) - (network fee). buying SUI: change in SUI = received - (network fee)
  const received = market.side === "buy" ? change(market.to) + netFee : change(market.to);
  const paid = market.side === "buy" ? -change(market.from) : -change(market.from) - netFee;
  return { received: received > 0n ? received : 0n, paid: paid > 0n ? paid : 0n, fee: netFee > 0n ? netFee : 0n };
}

// ---- a whole swap, up to the signature ------------------------------------------

/** Any client the wallet uses: it reads, builds and tries out. */
type SwapNode = ClientWithCoreApi & DeepBookCompatibleClient;

/** Which swap, whose, how much was typed, and what the wallet holds: `held` of what is sold, and `heldSui` SUI. */
export type SwapAsk = [market: SwapMarket, sender: string, amount: bigint, held: bigint, heldSui: bigint, rules: SwapRules];

/** What the market would pay for what was typed, right now. An estimate: {@link prepareSwap} has the exact figures. */
export interface SwapEstimate extends SwapTerms {
  /** why this wallet can't make the swap it is shown the price of (not enough of the coin, or no SUI for the network fee), or null */
  blocked: string | null;
}

/**
 * Ask the market what `amount` would fetch: what fills in the other side while
 * somebody types. It moves nothing and needs no signature. The price is asked
 * whatever the wallet holds, and `blocked` says what is missing; it throws a
 * {@link WalletInputError} only when the market itself can't trade the amount.
 */
export async function estimateSwap(client: SwapNode, ...[market, sender, amount, held, heldSui, rules]: SwapAsk): Promise<SwapEstimate> {
  // First as if the wallet held anything: only the market's own rules (its minimum and its steps) can refuse.
  const plenty = 1n << 100n;
  const plan = planSwap(market, rules, amount, plenty, plenty);
  const quote = await quoteSwap(createSwapClient(client, market, sender), market, plan.offer);
  checkQuote(market, rules, quote);
  // Then against what the wallet really holds.
  let blocked: string | null = null;
  try {
    planSwap(market, rules, amount, held, heldSui);
  } catch (e) {
    if (!(e instanceof WalletInputError)) throw e;
    blocked = e.message;
  }
  return { ...swapTerms(market, plan, quote), blocked };
}

/** A swap that has been quoted, built and tried out on the network, ready to be confirmed. */
export interface PreparedSwap extends SwapOutcome {
  /** exactly what will be signed */
  bytes: Uint8Array;
  /** what was typed */
  amount: bigint;
  /** what the trade is expected to take: `amount` in whole steps of the market, or the dollars that buy whole steps with the inviter's part */
  quantity: bigint;
  /** the swap cancels itself if it would pay out less than this */
  minReceived: bigint;
  /** what goes to whoever brought this person to ReeF, in base units of the market's dollar. It is already out of `received`, or in `paid` */
  forInviter: bigint;
}

/**
 * Quote, build and try out the swap. What comes back is what the network says
 * would happen right now. Needs no signature, so it works for a wallet that is
 * only looked at too.
 */
export async function prepareSwap(client: SwapNode, ...[market, sender, amount, held, heldSui, rules]: SwapAsk): Promise<PreparedSwap> {
  // Selling SUI: what was typed, as a whole number of the market's steps, with the pool's fee added on top.
  // Buying SUI: the dollars typed, less room for the inviter's part; the market takes what buys whole steps and hands the rest back.
  const plan = planSwap(market, rules, amount, held, heldSui);
  const db = createSwapClient(client, market, sender);
  const quote = await quoteSwap(db, market, plan.offer);
  checkQuote(market, rules, quote);
  const { spend, least, forInviter } = swapTerms(market, plan, quote);

  const bytes = await buildSwapTx(db, market, sender, plan.offer, least, forInviter).build({ client });
  const sim = await client.core.simulateTransaction({ transaction: bytes, include: { effects: true, balanceChanges: true } });
  const ran = sim.Transaction ?? sim.FailedTransaction;
  if (sim.$kind !== "Transaction" || !ran?.effects?.status.success) throw new Error(ran?.effects?.status.error?.message ?? "The network rejected this swap");
  const outcome = readSwapOutcome(market, sender, ran.balanceChanges ?? [], ran.effects.gasUsed);
  // Belt and braces: never offer to sign a swap that wouldn't pay out what was quoted, or that takes more than was typed.
  if (outcome.received < least || outcome.paid <= 0n || (market.side === "buy" && outcome.paid > amount)) throw new Error("This swap wouldn't pay out what was quoted. Nothing was swapped.");
  return { bytes, amount, quantity: spend, minReceived: least, forInviter, ...outcome };
}
