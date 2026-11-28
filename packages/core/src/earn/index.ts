/**
 * "Earn": lending the wallet's dollars on NAVI, a lending protocol on Sui, for
 * a rate that moves.
 *
 * This file is the part that needs no NAVI code, so apps can import it and it
 * is unit-tested: what Earn is offered on, the amounts, and the check an app
 * runs on a transaction before it asks for a signature. Reading NAVI and
 * building its transactions is `./navi` (server-only: it brings NAVI's SDK).
 *
 * What a user is exposed to, in the app's own words on the screen: the rate
 * changes; a withdrawal can wait if the pool's money is all lent out; NAVI's
 * team can pause it; and a lending protocol can lose money. ReeF holds none of
 * it: the wallet deposits to and withdraws from NAVI itself.
 */
import { normalizeStructTag, normalizeSuiAddress } from "@mysten/sui/utils";
import { WalletInputError, formatAmount, type WalletCoin, type WalletConfig } from "../wallet/index";

/** Earn exists where NAVI does. */
export const EARN_NETWORK = "mainnet";

export type EarnAction = "deposit" | "withdraw";

/** The wallet's coins that can be lent: the dollar coins. */
export function earnCoins(config: WalletConfig): WalletCoin[] {
  return config.network === EARN_NETWORK ? config.coins.filter((c) => c.stable) : [];
}

export interface EarnRate {
  symbol: string;
  /** yearly rate in percent, everything included (e.g. 6.65) */
  apy: number;
  /** the part paid in the coin itself */
  baseApy: number;
  /** the part paid in another token, as a reward. Not counted on to last. */
  rewardApy: number;
}

export interface EarnPosition {
  symbol: string;
  /** what is deposited, with what it has earned, in the coin's base units */
  supplied: bigint;
}

/** The least worth depositing or withdrawing: a cent. */
export const EARN_MIN = 10_000n; // 0.01 of a 6-decimal dollar
/** The most SUI a deposit or withdrawal may spend on its network fee. Anything more is refused before signing. */
export const EARN_MAX_FEE = 100_000_000n; // 0.1 SUI

/**
 * Check an amount before asking the server to build anything. `available` is
 * the wallet's balance for a deposit, the deposited balance for a withdrawal.
 */
export function checkEarnAmount(action: EarnAction, coin: WalletCoin, amount: bigint, available: bigint): void {
  const show = (v: bigint) => `${formatAmount(v, coin.decimals, 2)} ${coin.symbol}`;
  if (amount <= 0n) throw new WalletInputError("Enter an amount");
  if (amount < EARN_MIN) throw new WalletInputError(`The smallest amount is ${show(EARN_MIN)}`);
  if (amount > available) {
    throw new WalletInputError(action === "deposit" ? `You only have ${show(available)}` : `You only have ${show(available)} deposited`);
  }
}

/**
 * NAVI reports a deposit as a whole number scaled to 9 decimals whatever the
 * coin (measured on mainnet 2026-11-28: "60328333" for 0.060328 USDC). This
 * turns it into the coin's own base units, rounded down.
 */
export function suppliedFromNavi(supplyBalance: string, decimals: number): bigint {
  if (!/^\d+$/.test(supplyBalance)) return 0n;
  const scaled = BigInt(supplyBalance);
  return decimals >= 9 ? scaled * 10n ** BigInt(decimals - 9) : scaled / 10n ** BigInt(9 - decimals);
}

/** One line of what a simulated transaction did to balances. */
export interface EarnBalanceChange {
  coinType: string;
  address: string;
  amount: string | bigint;
}

export interface EarnOutcome {
  /** what leaves the wallet (deposit) or comes back to it (withdrawal), in the coin's base units */
  moved: bigint;
  /** SUI spent on the network fee, never below zero */
  fee: bigint;
}

/**
 * The check before signing. The transaction was built by ReeF's server, so the
 * app runs it on the network itself (a dry run) and passes what came back
 * here: it must do exactly what the screen says and nothing else, or this
 * throws and nothing is signed.
 *
 * - a deposit takes exactly `amount` of `coin` out of the wallet;
 * - a withdrawal brings at least 99.9% of `amount` of `coin` back;
 * - nothing else leaves the wallet, in any coin, but a network fee in SUI of
 *   at most {@link EARN_MAX_FEE}. (Coins arriving, such as a reward, are fine.)
 */
export function checkEarnOutcome(owner: string, action: EarnAction, coin: WalletCoin, amount: bigint, changes: readonly EarnBalanceChange[]): EarnOutcome {
  const me = normalizeSuiAddress(owner);
  const sui = normalizeStructTag("0x2::sui::SUI");
  const wanted = normalizeStructTag(coin.type);
  const byType = new Map<string, bigint>();
  for (const c of changes) {
    if (normalizeSuiAddress(c.address) !== me) continue;
    const type = normalizeStructTag(c.coinType);
    byType.set(type, (byType.get(type) ?? 0n) + BigInt(c.amount));
  }
  const refuse = () => new Error("This doesn't do what was asked for, so it wasn't signed. Nothing moved.");

  const delta = byType.get(wanted) ?? 0n;
  let moved: bigint;
  if (action === "deposit") {
    if (delta !== -amount) throw refuse();
    moved = amount;
  } else {
    if (delta <= 0n || delta < (amount * 999n) / 1000n) throw refuse();
    moved = delta;
  }

  let fee = 0n;
  for (const [type, change] of byType) {
    if (type === wanted || change >= 0n) continue;
    // Anything else going out can only be the network fee.
    if (type !== sui || -change > EARN_MAX_FEE) throw refuse();
    fee = -change;
  }
  return { moved, fee };
}
