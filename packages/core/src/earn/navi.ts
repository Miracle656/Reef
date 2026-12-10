/**
 * NAVI itself: its rates, what an address has deposited, and the deposit and
 * withdrawal transactions. SERVER-ONLY (`@umbra/core/server`): NAVI's SDK
 * talks to NAVI's own API and a price service, and is not something a phone
 * should download to see a balance.
 *
 * Nothing here signs or holds anything. A transaction is built for the owner's
 * address and handed back unsigned; the app dry-runs it and checks it
 * (`checkEarnOutcome`) before the owner's passkey signs.
 *
 * Measured on mainnet 2026-11-28 with @naviprotocol/lending 2.2.1 over gRPC:
 * a deposit is three commands; a withdrawal aborts (code 1502 in
 * `calculator::calculate_value`) unless NAVI's price feed is refreshed in the
 * same transaction first, which `updateOraclePriceBeforeUserOperationPTB` does.
 */
import { coinWithBalance, Transaction } from "@mysten/sui/transactions";
import { normalizeStructTag, normalizeSuiAddress } from "@mysten/sui/utils";
import { depositCoinPTB, getLendingState, getPools, updateOraclePriceBeforeUserOperationPTB, withdrawCoinPTB } from "@naviprotocol/lending";
import type { SuiGrpcClient } from "@mysten/sui/grpc";
import type { WalletCoin } from "../wallet/index";
import { suppliedFromNavi, type EarnAction, type EarnPosition, type EarnRate } from "./index";

type NaviPool = Awaited<ReturnType<typeof getPools>>[number];

/**
 * NAVI's SDK remembers every answer for as long as the process lives unless
 * told otherwise, and a server stays alive for hours: a deposit made after the
 * first look never showed, and the rates never moved (seen on mainnet,
 * 2026-12-10). So what an address has deposited is always asked afresh, and
 * the pools (rates) are kept for a minute at most.
 */
const POOLS_FRESH = { cacheTime: 60_000 };

/** NAVI's pool for one of the wallet's coins, or undefined. */
function poolFor(pools: NaviPool[], coin: WalletCoin): NaviPool | undefined {
  const wanted = normalizeStructTag(coin.type);
  return pools.find((p) => {
    try {
      return normalizeStructTag((p as { suiCoinType?: string }).suiCoinType ?? "") === wanted && !(p as { isDeprecated?: boolean }).isDeprecated;
    } catch {
      return false;
    }
  });
}

const percent = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 1000 ? n : 0;
};

/** Today's rates for the given coins. A coin NAVI has no pool for is left out. */
export async function readEarnRates(coins: readonly WalletCoin[]): Promise<EarnRate[]> {
  const pools = await getPools(POOLS_FRESH);
  const rates: EarnRate[] = [];
  for (const coin of coins) {
    const info = (poolFor(pools, coin) as { supplyIncentiveApyInfo?: { apy?: unknown; vaultApr?: unknown; boostedApr?: unknown } } | undefined)?.supplyIncentiveApyInfo;
    if (!info) continue;
    rates.push({ symbol: coin.symbol, apy: percent(info.apy), baseApy: percent(info.vaultApr), rewardApy: percent(info.boostedApr) });
  }
  return rates;
}

/** What `owner` has deposited in each of the given coins (zero when nothing). */
export async function readEarnPositions(owner: string, coins: readonly WalletCoin[]): Promise<EarnPosition[]> {
  const [pools, state] = await Promise.all([getPools(POOLS_FRESH), getLendingState(normalizeSuiAddress(owner), { disableCache: true })]);
  return coins.map((coin) => {
    const id = (poolFor(pools, coin) as { id?: number } | undefined)?.id;
    const mine = id === undefined ? undefined : state.find((s) => s.assetId === id);
    return { symbol: coin.symbol, supplied: mine ? suppliedFromNavi(mine.supplyBalance, coin.decimals) : 0n };
  });
}

/**
 * Build, unsigned, the transaction that deposits `amount` of `coin` from
 * `owner` into NAVI, or withdraws it back to `owner`. Returns exactly the
 * bytes to sign. Throws if NAVI has no pool for the coin or the network won't
 * build it (not enough of the coin, no SUI for the fee).
 */
export async function buildEarnTx(client: SuiGrpcClient, p: { owner: string; coin: WalletCoin; amount: bigint; action: EarnAction }): Promise<Uint8Array> {
  if (p.amount <= 0n || p.amount > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("earn: amount out of range");
  const owner = normalizeSuiAddress(p.owner);
  const pools = await getPools(POOLS_FRESH);
  const pool = poolFor(pools, p.coin);
  if (!pool) throw new Error(`earn: NAVI has no pool for ${p.coin.symbol}`);

  const tx = new Transaction();
  tx.setSender(owner);
  if (p.action === "deposit") {
    await depositCoinPTB(tx, p.coin.type, tx.add(coinWithBalance({ type: p.coin.type, balance: p.amount })), { amount: Number(p.amount) });
  } else {
    await updateOraclePriceBeforeUserOperationPTB(tx, owner, [pool]);
    const out = await withdrawCoinPTB(tx, p.coin.type, Number(p.amount));
    tx.transferObjects([out as never], owner);
  }
  return tx.build({ client });
}
