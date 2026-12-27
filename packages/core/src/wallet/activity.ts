/**
 * A wallet's recent history: money in, money out, swaps.
 *
 * Read from Sui's public GraphQL service (gRPC can't list an address's
 * transactions). Display only: nothing that moves money is worked out from it.
 * `activityFrom` is the rule that turns a transaction's balance changes into a
 * line a person can read, and is what the tests cover.
 */
import { normalizeStructTag, normalizeSuiAddress } from "@mysten/sui/utils";
import { LINK_FIELDS, linkRole, type LinkRole, type RawSent } from "../claim-link/history";
import type { WalletCoin, WalletConfig } from "./index";

export type ActivityKind = "in" | "out" | "swap" | "fee" | "cashout";

export interface ActivityChange {
  symbol: string;
  decimals: number;
  /** base units; negative left the wallet */
  amount: bigint;
}

export interface ActivityItem {
  digest: string;
  /** when it happened, in ms since 1970; null if the network didn't say */
  at: number | null;
  kind: ActivityKind;
  /** what moved, in the wallet's own coins: what came in first */
  changes: ActivityChange[];
  /** who paid, or who was paid, when that is one clear address */
  counterparty: string | null;
  /** set when a claim link was made, claimed or taken back; `counterparty` is then the link's own address */
  link?: LinkRole;
}

/** One transaction as the GraphQL service returns it. */
export interface RawActivity extends Pick<RawSent, "digest" | "sender" | "signatures" | "kind"> {
  effects?: {
    status?: string | null;
    timestamp?: string | null;
    balanceChanges?: { nodes?: { owner?: { address?: string | null } | null; amount?: string | null; coinType?: { repr?: string | null } | null }[] | null } | null;
  } | null;
}

/** A SUI change this small, on a transaction the wallet sent, is its network fee and not a payment. */
const FEE_CEILING = 50_000_000n; // 0.05 SUI: the most the app ever budgets

/**
 * Turn one transaction into a line of history for `owner`, or null when it
 * shouldn't be shown: it failed, or it moved none of the wallet's coins.
 */
export function activityFrom(raw: RawActivity, owner: string, coins: readonly WalletCoin[]): ActivityItem | null {
  const effects = raw.effects;
  if (!effects || effects.status !== "SUCCESS") return null;
  const me = normalizeSuiAddress(owner);
  const sentByMe = raw.sender?.address ? normalizeSuiAddress(raw.sender.address) === me : false;
  const byType = new Map(coins.map((c) => [normalizeStructTag(c.type), c]));

  const mine = new Map<string, bigint>();
  const others: { address: string; symbol: string; amount: bigint }[] = [];
  for (const c of effects.balanceChanges?.nodes ?? []) {
    const address = c.owner?.address;
    const type = c.coinType?.repr;
    if (!address || !type || !c.amount || !/^-?\d+$/.test(c.amount)) continue;
    let coin: WalletCoin | undefined;
    try {
      coin = byType.get(normalizeStructTag(type));
    } catch {
      continue;
    }
    if (!coin) continue;
    const amount = BigInt(c.amount);
    if (normalizeSuiAddress(address) === me) mine.set(coin.symbol, (mine.get(coin.symbol) ?? 0n) + amount);
    else others.push({ address: normalizeSuiAddress(address), symbol: coin.symbol, amount });
  }

  let changes: ActivityChange[] = [];
  for (const coin of coins) {
    const amount = mine.get(coin.symbol) ?? 0n;
    if (amount !== 0n) changes.push({ symbol: coin.symbol, decimals: coin.decimals, amount });
  }
  if (changes.length === 0) return null;

  // The fee the wallet paid rides along as a small drop in SUI: leave it out when something else moved.
  const isFee = (c: ActivityChange) => sentByMe && c.symbol === "SUI" && c.amount < 0n && -c.amount <= FEE_CEILING;
  // Clearing away old coins can give back more than the fee was. Beside money that left, so small a rise in SUI is that, and no swap.
  const isRebate = (c: ActivityChange) => sentByMe && c.symbol === "SUI" && c.amount > 0n && c.amount <= FEE_CEILING && changes.every((o) => o === c || o.amount < 0n);
  if (changes.length > 1) changes = changes.filter((c) => !isFee(c) && !isRebate(c));
  changes.sort((a, b) => (a.amount > 0n === b.amount > 0n ? 0 : a.amount > 0n ? -1 : 1));

  const cameIn = changes.some((c) => c.amount > 0n);
  const wentOut = changes.some((c) => c.amount < 0n);
  const only = changes.length === 1 ? changes[0]! : null;
  const link = linkRole(raw, me);
  // A claim link may hold as little SUI as a fee costs, and is still money that went out.
  const kind: ActivityKind = cameIn && wentOut ? "swap" : cameIn ? "in" : only && isFee(only) && !link ? "fee" : "out";

  let counterparty: string | null = null;
  if (kind === "in" && !sentByMe && raw.sender?.address) counterparty = normalizeSuiAddress(raw.sender.address);
  if (kind === "out" && only) {
    // whoever gained the coin that left; only when it is one address
    const gained = [...new Set(others.filter((o) => o.symbol === only.symbol && o.amount > 0n).map((o) => o.address))];
    if (gained.length === 1) counterparty = gained[0]!;
  }

  if (link) counterparty = link.address;

  const at = effects.timestamp ? Date.parse(effects.timestamp) : NaN;
  return { digest: raw.digest, at: Number.isFinite(at) ? at : null, kind, changes, counterparty, ...(link ? { link } : {}) };
}

/**
 * Call a send a cash-out when it went to one of the wallet's own cash-out
 * deposit addresses (the server knows those; the chain only shows a send).
 */
export function markCashouts(items: ActivityItem[], depositAddresses: readonly string[]): ActivityItem[] {
  if (depositAddresses.length === 0) return items;
  const known = new Set(depositAddresses.map((a) => normalizeSuiAddress(a)));
  return items.map((i) => (i.kind === "out" && i.counterparty && known.has(i.counterparty) ? { ...i, kind: "cashout" as const } : i));
}

const QUERY = `query Activity($owner: SuiAddress!, $last: Int!, $before: String) {
  transactions(last: $last, before: $before, filter: { affectedAddress: $owner }) {
    pageInfo { startCursor hasPreviousPage }
    nodes { digest ${LINK_FIELDS} effects { status timestamp balanceChanges { nodes { owner { address } amount coinType { repr } } } } }
  }
}`;

export interface ActivityPage {
  /** newest first */
  items: ActivityItem[];
  /** pass as `before` to read the page of older history; null when there is none */
  older: string | null;
}

/**
 * One page of what happened to `owner`'s coins, newest first, and where the
 * page before it starts. Throws if the service can't be read.
 */
export async function readActivityPage(
  config: Pick<WalletConfig, "coins"> & { network: string },
  owner: string,
  options: { limit?: number; before?: string | null; signal?: AbortSignal; fetch?: typeof fetch } = {},
): Promise<ActivityPage> {
  const address = normalizeSuiAddress(owner);
  // The service allows only so many balance lookups per request: 20 transactions fit.
  const last = Math.min(Math.max(options.limit ?? 20, 1), 20);
  const res = await (options.fetch ?? fetch)(`https://graphql.${config.network}.sui.io/graphql`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: QUERY, variables: { owner: address, last, before: options.before ?? null } }),
    signal: options.signal,
  });
  if (!res.ok) throw new Error(`activity: the service answered ${res.status}`);
  const body = (await res.json()) as {
    data?: { transactions?: { pageInfo?: { startCursor?: string | null; hasPreviousPage?: boolean | null } | null; nodes?: RawActivity[] | null } | null } | null;
    errors?: { message?: string }[];
  };
  const page = body.data?.transactions;
  if (!page?.nodes) throw new Error(`activity: ${body.errors?.[0]?.message ?? "no answer"}`);
  const items = page.nodes
    .map((n) => activityFrom(n, address, config.coins))
    .filter((a): a is ActivityItem => a !== null)
    .reverse();
  return { items, older: page.pageInfo?.hasPreviousPage && page.pageInfo.startCursor ? page.pageInfo.startCursor : null };
}

const DEALT = `query Dealt($from: SuiAddress!, $with: SuiAddress!) {
  transactions(last: 1, filter: { sentAddress: $from, affectedAddress: $with }) { nodes { digest } }
}`;

/** Whether `from` ever sent a transaction that touched the address `to`. Throws if the service can't be read. */
export async function hasDealtWith(source: { network: string }, from: string, to: string, options: { signal?: AbortSignal; fetch?: typeof fetch } = {}): Promise<boolean> {
  const res = await (options.fetch ?? fetch)(`https://graphql.${source.network}.sui.io/graphql`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: DEALT, variables: { from: normalizeSuiAddress(from), with: normalizeSuiAddress(to) } }),
    signal: options.signal,
  });
  if (!res.ok) throw new Error(`activity: the service answered ${res.status}`);
  const body = (await res.json()) as { data?: { transactions?: { nodes?: unknown[] | null } | null } | null; errors?: { message?: string }[] };
  const nodes = body.data?.transactions?.nodes;
  if (!nodes) throw new Error(`activity: ${body.errors?.[0]?.message ?? "no answer"}`);
  return nodes.length > 0;
}

/** The last few things that happened to `owner`'s coins, newest first. Throws if the service can't be read. */
export async function readActivity(config: Parameters<typeof readActivityPage>[0], owner: string, options: { limit?: number; signal?: AbortSignal; fetch?: typeof fetch } = {}): Promise<ActivityItem[]> {
  return (await readActivityPage(config, owner, options)).items;
}
