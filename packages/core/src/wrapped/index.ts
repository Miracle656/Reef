/**
 * Sui Wrapped: one address's year on Sui mainnet, read from Sui's public
 * GraphQL service and turned into the numbers the story shows.
 *
 * Two halves. `readWrappedPage` fetches what the address SENT, newest first,
 * 50 at a time, cut down to a few fields per transaction. `summarise` is a
 * pure function over those rows, so every number on a card is unit-tested.
 *
 * It is all public chain data for any address: nothing is signed and nothing
 * here can move a coin.
 */
import { normalizeSuiAddress } from "@mysten/sui/utils";

export const WRAPPED_YEAR = 2026;
/** The most transactions one story reads. A wallet with more is a bot; its story says "your last N". */
export const WRAPPED_MAX_TX = 3000;
const GRAPHQL = "https://graphql.mainnet.sui.io/graphql";
const MVR = "https://mainnet.mvr.mystenlabs.com/v1/reverse-resolution/bulk";
/** Sui's own packages (0x1 std, 0x2 framework, 0x3 system): calling them isn't "using an app". */
const FRAMEWORK = /^0x0{62}0[123]$/;
const SYSTEM = normalizeSuiAddress("0x3");

/** One transaction the address sent, cut down. */
export interface WrappedRow {
  /** when, in ms */
  t: number;
  ok: boolean;
  /** net gas paid, in MIST (can be negative: a storage rebate); 0 when somebody else paid it */
  gas: number;
  /** distinct `package::module::function` calls outside Sui's own packages, in order */
  calls: string[];
  /** symbols of the coins whose balance changed (e.g. SUI, USDC) */
  coins: string[];
  /** "ptb", or what else it was (e.g. "publish" when it published a package, "stake" when it staked SUI or took it back) */
  kind: "ptb" | "publish" | "stake" | "other";
}

export interface WrappedPage {
  rows: WrappedRow[];
  /** pass as `before` for the page of older history; null when the year (or the history) is done */
  older: string | null;
}

interface RawTx {
  sender?: { address?: string | null } | null;
  gasInput?: { gasSponsor?: { address?: string | null } | null } | null;
  effects?: {
    status?: string | null;
    timestamp?: string | null;
    gasEffects?: { gasSummary?: { computationCost?: number | string | null; storageCost?: number | string | null; storageRebate?: number | string | null } | null } | null;
    balanceChanges?: { nodes?: { coinType?: { repr?: string | null } | null }[] | null } | null;
  } | null;
  kind?: { __typename?: string; commands?: { nodes?: { __typename?: string; function?: { name?: string | null; module?: { name?: string | null; package?: { address?: string | null } | null } | null } | null }[] | null } | null } | null;
}

const QUERY = `query Wrapped($a: SuiAddress!, $before: String) {
  transactions(last: 50, before: $before, filter: { sentAddress: $a }) {
    pageInfo { startCursor hasPreviousPage }
    nodes {
      sender { address }
      gasInput { gasSponsor { address } }
      effects { status timestamp gasEffects { gasSummary { computationCost storageCost storageRebate } } balanceChanges(first: 6) { nodes { coinType { repr } } } }
      kind { __typename ... on ProgrammableTransaction { commands(first: 10) { nodes { __typename ... on MoveCallCommand { function { name module { name package { address } } } } } } } }
    }
  }
}`;

/** Coins Wormhole brought over are all called `…::coin::COIN`. These are its known ones, by package; the dollars get a "w", to stand apart from Sui's own. */
const WORMHOLE: Record<string, string> = {
  "0x5d4b302506645c37ff133b98c4b50a5ae14841659738d6d733d59d0d217a93bf": "wUSDC",
  "0xc060006111016b8a020ad5b33834984a437aaa7d3c74c18e09a95d48aceab08c": "wUSDT",
  "0xaf8cd5edc19c4512f4259f0bee101a40d41ebed738ade5874359610ef8eeced5": "WETH",
  "0x027792d9fed7f9844eb4839566001bb6f6cb4804f66aa2da6fe1ee242d896881": "WBTC",
  "0xb7844e289a8410e50fb3ca48d69eb9cf29e27d223ef90353fe1bd8e27ff8f3f8": "wSOL",
  "0xb848cce11ef3a8f62eccea6eb5b35a12c4c2b1ee1af7755d02d7bd6218e8226f": "WBNB",
  "0x1e8b532cca6569cab9f9b9ebc73f8c13885012ade714729aa3b450e0339ac766": "WAVAX",
};

/** `0x2::sui::SUI` → `SUI`; a coin type's last name is what people call it. */
export function coinSymbol(type: string): string {
  const [pkg = "", module, last = type] = type.split("<")[0]!.split("::");
  // Two bridged coins nobody has named are two coins, not one called COIN.
  if (module === "coin" && last === "COIN") return WORMHOLE[normalizeSuiAddress(pkg)] ?? `COIN ${pkg.slice(0, 6)}`;
  return last.length > 12 ? `${last.slice(0, 11)}…` : last;
}

export function rowFrom(raw: RawTx): WrappedRow | null {
  const at = raw.effects?.timestamp ? Date.parse(raw.effects.timestamp) : NaN;
  if (!Number.isFinite(at)) return null;
  const g = raw.effects?.gasEffects?.gasSummary;
  // An app may pay the fee: then it cost this wallet nothing.
  const sponsor = raw.gasInput?.gasSponsor?.address;
  const treated = Boolean(sponsor && raw.sender?.address && normalizeSuiAddress(sponsor) !== normalizeSuiAddress(raw.sender.address));
  const gas = treated ? 0 : Number(g?.computationCost ?? 0) + Number(g?.storageCost ?? 0) - Number(g?.storageRebate ?? 0);
  const commands = raw.kind?.commands?.nodes ?? [];
  const calls: string[] = [];
  for (const c of commands) {
    const pkg = c.function?.module?.package?.address;
    if (!pkg || FRAMEWORK.test(normalizeSuiAddress(pkg))) continue;
    const call = `${normalizeSuiAddress(pkg)}::${c.function?.module?.name ?? ""}::${c.function?.name ?? ""}`;
    if (!calls.includes(call)) calls.push(call);
  }
  const coins = [...new Set((raw.effects?.balanceChanges?.nodes ?? []).map((b) => b.coinType?.repr).filter((r): r is string => Boolean(r)).map(coinSymbol))];
  const publish = commands.some((c) => c.__typename === "PublishCommand" || c.__typename === "UpgradeCommand");
  const stake = commands.some((c) => c.function?.module?.name === "sui_system" && /^request_(add|withdraw)_stake/.test(c.function.name ?? "") && normalizeSuiAddress(c.function.module.package?.address ?? "0x0") === SYSTEM);
  return {
    t: at,
    ok: raw.effects?.status === "SUCCESS",
    gas: Number.isFinite(gas) ? gas : 0,
    calls,
    coins,
    kind: publish ? "publish" : stake ? "stake" : raw.kind?.__typename === "ProgrammableTransaction" ? "ptb" : "other",
  };
}

async function gql<T>(query: string, variables: Record<string, unknown>, options: { signal?: AbortSignal; fetch?: typeof fetch }): Promise<T> {
  const res = await (options.fetch ?? fetch)(GRAPHQL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }), signal: options.signal });
  if (!res.ok) throw new Error(`wrapped: the service answered ${res.status}`);
  const body = (await res.json()) as { data?: T | null; errors?: { message?: string }[] };
  if (!body.data) throw new Error(`wrapped: ${body.errors?.[0]?.message ?? "no answer"}`);
  return body.data;
}

/**
 * One page (up to 50) of what `address` sent, newest first, stopping at the
 * start of `year`. Throws if the service can't be read.
 */
export async function readWrappedPage(address: string, options: { before?: string | null; year?: number; signal?: AbortSignal; fetch?: typeof fetch } = {}): Promise<WrappedPage> {
  const from = Date.UTC(options.year ?? WRAPPED_YEAR, 0, 1);
  const until = Date.UTC((options.year ?? WRAPPED_YEAR) + 1, 0, 1);
  const data = await gql<{ transactions?: { pageInfo?: { startCursor?: string | null; hasPreviousPage?: boolean | null } | null; nodes?: RawTx[] | null } | null }>(
    QUERY,
    { a: normalizeSuiAddress(address), before: options.before ?? null },
    options,
  );
  const page = data.transactions;
  if (!page?.nodes) throw new Error("wrapped: no answer");
  const all = page.nodes.map(rowFrom).filter((r): r is WrappedRow => r !== null).reverse();
  const rows = all.filter((r) => r.t >= from && r.t < until);
  // Older than the year's first day: everything before it is older still.
  const reachedStart = all.some((r) => r.t < from);
  return { rows, older: !reachedStart && page.pageInfo?.hasPreviousPage && page.pageInfo.startCursor ? page.pageInfo.startCursor : null };
}

/** When the address sent its very first transaction, in ms, or null if it never has. */
export async function readFirstEver(address: string, options: { signal?: AbortSignal; fetch?: typeof fetch } = {}): Promise<number | null> {
  const data = await gql<{ transactions?: { nodes?: { effects?: { timestamp?: string | null } | null }[] | null } | null }>(
    `query($a: SuiAddress!) { transactions(first: 1, filter: { sentAddress: $a }) { nodes { effects { timestamp } } } }`,
    { a: normalizeSuiAddress(address) },
    options,
  );
  const at = data.transactions?.nodes?.[0]?.effects?.timestamp;
  return at ? Date.parse(at) : null;
}

/** Names for packages from the Move Registry (e.g. `@deepbook/core`). Packages it doesn't know are left out. Never throws. */
export async function readPackageNames(packages: readonly string[], options: { signal?: AbortSignal; fetch?: typeof fetch } = {}): Promise<Record<string, string>> {
  const ids = [...new Set(packages.map((p) => normalizeSuiAddress(p)))].slice(0, 50);
  if (!ids.length) return {};
  try {
    const res = await (options.fetch ?? fetch)(MVR, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ package_ids: ids }), signal: options.signal });
    if (!res.ok) return {};
    const body = (await res.json()) as { resolution?: Record<string, { name?: string } | null> };
    const out: Record<string, string> = {};
    for (const [id, v] of Object.entries(body.resolution ?? {})) if (v?.name) out[normalizeSuiAddress(id)] = v.name;
    return out;
  } catch {
    return {};
  }
}

// ---- the numbers ----------------------------------------------------------------------

/** Registry organisations whose handle isn't how people write the app's name. */
const PRETTY: Record<string, string> = {
  deepbook: "DeepBook",
  bluefinprotocol: "Bluefin",
  "magma-finance": "Magma",
  suilend: "Suilend",
  cetus: "Cetus",
  cetusprotocol: "Cetus",
  cetuspackages: "Cetus",
  scallop: "Scallop",
  navi: "NAVI",
  naviprotocol: "NAVI",
  "navi-protocol": "NAVI",
  volosui: "Volo",
  "volo-sui": "Volo",
  suilendprotocol: "Suilend",
  mystenlabs: "Mysten",
  aftermath: "Aftermath",
  suins: "SuiNS",
  mysten: "Mysten",
  walrus: "Walrus",
  pyth: "Pyth",
  "7k": "7K",
  flowx: "FlowX",
  turbos: "Turbos",
  kriya: "Kriya",
  momentum: "Momentum",
  mmt: "Momentum",
  haedal: "Haedal",
  springsui: "SpringSui",
  bucket: "Bucket",
  alphafi: "AlphaFi",
  typus: "Typus",
  volo: "Volo",
};

/** `@deepbook/core` → `DeepBook`. One app has many packages; its registry organisation is what names it. */
export function appFromRegistryName(name: string): string {
  const org = name.replace(/^@/, "").split("/")[0]!.toLowerCase();
  if (PRETTY[org]) return PRETTY[org];
  return org
    .split(/[-_.]/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}

export type Persona = "builder" | "trader" | "farmer" | "collector" | "explorer" | "sender" | "nightdiver" | "drifter";

export interface WrappedApp {
  /** what to call it: the registry's name, or null when the registry doesn't know the contract */
  name: string | null;
  /** one of its packages (the most used) */
  pkg: string;
  /** the module most called, for a contract with no name */
  module: string;
  count: number;
}

export interface WrappedSummary {
  year: number;
  total: number;
  failed: number;
  /** true when the wallet has more than was read: the numbers are its most recent `total` */
  capped: boolean;
  activeDays: number;
  longestStreak: number;
  /** 12 counts, January first, in the viewer's time zone */
  months: number[];
  /** the one month with the most, or null when none stands out */
  busiestMonth: number | null;
  /** the same for a day */
  busiestDay: { at: number; count: number } | null;
  /** counts by time of day, in the viewer's time zone: 5–12, 12–18, 18–24 and 0–5 */
  rhythm: { morning: number; afternoon: number; evening: number; night: number };
  /** net gas this wallet paid over the year, in MIST */
  gas: number;
  /** distinct contracts (packages) called */
  contracts: number;
  /** apps by number of transactions, most used first */
  apps: WrappedApp[];
  /** the app most used in each month that had one, and how often, January first */
  eras: { month: number; app: string; count: number }[];
  /** coins by number of transactions they moved in, most first */
  coins: { symbol: string; count: number }[];
  /** the year's first transaction, in ms */
  first: number | null;
  published: number;
  persona: Persona;
}

const TRADE = /swap|order|trade|route|fill|liquidat|flash|perp|position|market/i;
const FARM = /deposit|supply|borrow|repay|stake|unstake|claim|harvest|lend|withdraw|reward|vault|farm/i;
const COLLECT = /mint|nft|kiosk|collect|buy|list|auction|bid|claim_nft/i;

/**
 * An hour of the day, a month and a day's number, in a time zone that is
 * `offsetMinutes` ahead of UTC. The year read is UTC's, so its first and last
 * hours can fall in the year beside it where the viewer is: those count for
 * the year's first or last day, not for the wrong end of the chart.
 */
function local(t: number, offsetMinutes: number, year: number) {
  const here = t + offsetMinutes * 60_000;
  const d = new Date(Math.min(Math.max(here, Date.UTC(year, 0, 1)), Date.UTC(year + 1, 0, 1) - 1));
  return { month: d.getUTCMonth(), hour: new Date(here).getUTCHours(), day: Math.floor(d.getTime() / 86_400_000) };
}

/** What stands alone at the top, or null when several share it or nothing happened more than once. */
function alone<K>(counts: Iterable<readonly [K, number]>): readonly [K, number] | null {
  const [first, second] = [...counts].sort((a, b) => b[1] - a[1]);
  return first && first[1] > 1 && first[1] !== second?.[1] ? first : null;
}

/**
 * Every number the story shows. `offsetMinutes` is how far the viewer is ahead
 * of UTC (Lagos: 60), so "night" and "busiest day" are theirs, not Greenwich's.
 * Where the clocks change it depends on the time: pass a function then.
 */
export function summarise(rows: readonly WrappedRow[], names: Readonly<Record<string, string>> = {}, options: { offsetMinutes?: number | ((t: number) => number); capped?: boolean; year?: number } = {}): WrappedSummary {
  const given = options.offsetMinutes ?? 0;
  const offset = typeof given === "function" ? given : () => given;
  const year = options.year ?? WRAPPED_YEAR;
  const months = new Array<number>(12).fill(0);
  const rhythm = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  const days = new Map<number, number>();
  const byApp = new Map<string, { name: string | null; pkgs: Map<string, number>; modules: Map<string, number>; count: number }>();
  const monthApps = Array.from({ length: 12 }, () => new Map<string, number>());
  const coins = new Map<string, number>();
  const pkgs = new Set<string>();
  let gas = 0;
  let failed = 0;
  let published = 0;
  let first: number | null = null;
  let trade = 0;
  let farm = 0;
  let collect = 0;
  let plain = 0;

  for (const r of rows) {
    const at = local(r.t, offset(r.t), year);
    months[at.month]!++;
    days.set(at.day, (days.get(at.day) ?? 0) + 1);
    if (at.hour < 5) rhythm.night++;
    else if (at.hour < 12) rhythm.morning++;
    else if (at.hour < 18) rhythm.afternoon++;
    else rhythm.evening++;
    gas += r.gas;
    if (!r.ok) failed++;
    if (r.kind === "publish") published++;
    if (first === null || r.t < first) first = r.t;
    for (const c of r.coins) coins.set(c, (coins.get(c) ?? 0) + 1);
    if (!r.calls.length && r.kind !== "stake") plain++;

    // One transaction counts once for each app it touched.
    const touched = new Set<string>();
    let kind: "trade" | "farm" | "collect" | null = null;
    for (const call of r.calls) {
      const [pkg = "", module = "", fn = ""] = call.split("::");
      pkgs.add(pkg);
      const named = names[pkg] ? appFromRegistryName(names[pkg]!) : null;
      const key = named ?? pkg;
      let app = byApp.get(key);
      if (!app) byApp.set(key, (app = { name: named, pkgs: new Map(), modules: new Map(), count: 0 }));
      app.pkgs.set(pkg, (app.pkgs.get(pkg) ?? 0) + 1);
      app.modules.set(module, (app.modules.get(module) ?? 0) + 1);
      touched.add(key);
      const what = `${module} ${fn}`;
      if (!kind) kind = TRADE.test(what) ? "trade" : FARM.test(what) ? "farm" : COLLECT.test(what) ? "collect" : null;
    }
    for (const key of touched) {
      byApp.get(key)!.count++;
      if (byApp.get(key)!.name) monthApps[at.month]!.set(byApp.get(key)!.name!, (monthApps[at.month]!.get(byApp.get(key)!.name!) ?? 0) + 1);
    }
    if (!kind && r.kind === "stake") kind = "farm";
    if (kind === "trade") trade++;
    else if (kind === "farm") farm++;
    else if (kind === "collect") collect++;
  }

  const top = <K>(m: Map<K, number>): K | null => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const apps: WrappedApp[] = [...byApp.values()]
    .map((a) => ({ name: a.name, pkg: top(a.pkgs) ?? "", module: top(a.modules) ?? "", count: a.count }))
    // Named apps first at equal use: a name is worth more on a card than an address.
    .sort((a, b) => b.count - a.count || Number(Boolean(b.name)) - Number(Boolean(a.name)));

  const sortedDays = [...days.keys()].sort((a, b) => a - b);
  let longestStreak = 0;
  let run = 0;
  sortedDays.forEach((d, i) => {
    run = i > 0 && d === sortedDays[i - 1]! + 1 ? run + 1 : 1;
    if (run > longestStreak) longestStreak = run;
  });
  const busiest = alone(days);
  const total = rows.length;
  const namedApps = apps.filter((a) => a.name).length;

  let persona: Persona;
  if (published > 0) persona = "builder";
  // One or two transactions say nothing about a habit.
  else if (total < 3) persona = "drifter";
  else if (trade >= total * 0.35) persona = "trader";
  else if (farm >= total * 0.35) persona = "farmer";
  else if (collect >= total * 0.3) persona = "collector";
  else if (rhythm.night >= total * 0.3) persona = "nightdiver";
  else if (namedApps >= 5 || pkgs.size >= 12) persona = "explorer";
  else if (plain >= total * 0.5) persona = "sender";
  else if (trade >= farm && trade >= collect && trade > 0) persona = "trader";
  else if (farm >= collect && farm > 0) persona = "farmer";
  else if (collect > 0) persona = "collector";
  else persona = total < 10 ? "drifter" : "explorer";

  return {
    year,
    total,
    failed,
    capped: Boolean(options.capped),
    activeDays: days.size,
    longestStreak,
    months,
    busiestMonth: alone(months.entries())?.[0] ?? null,
    // Midday of that local day, so formatting it in any nearby zone gives the same date.
    busiestDay: busiest ? { at: busiest[0] * 86_400_000 - offset(busiest[0] * 86_400_000) * 60_000 + 43_200_000, count: busiest[1] } : null,
    rhythm,
    gas,
    contracts: pkgs.size,
    apps,
    eras: monthApps.flatMap((m, month) => {
      const app = top(m);
      return app === null ? [] : [{ month, app, count: m.get(app)! }];
    }),
    coins: [...coins].map(([symbol, count]) => ({ symbol, count })).sort((a, b) => b.count - a.count),
    first,
    published,
    persona,
  };
}

/** The packages worth asking the registry about: the most called, most first. */
export function packagesToName(rows: readonly WrappedRow[], limit = 50): string[] {
  const count = new Map<string, number>();
  for (const r of rows) for (const pkg of new Set(r.calls.map((c) => c.split("::")[0]!))) count.set(pkg, (count.get(pkg) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([p]) => p);
}

// ---- whose year: an address or a SuiNS name ---------------------------------------------

/** What someone may type in the box besides an address: `alice.sui`, `pay.alice.sui`, `@alice`, `pay@alice`. */
const SUINS_NAME = /^(?:@[a-z0-9-]{1,63}|[a-z0-9-]{1,63}@[a-z0-9-]{1,63}|(?:[a-z0-9-]{1,63}\.)+sui)$/;

/** The address typed, or the SuiNS name, tidied; null when it is neither. */
export function parseWrappedInput(input: string): { address: string } | { name: string } | null {
  const text = input.trim();
  if (/^0x[0-9a-fA-F]{1,64}$/.test(text)) return { address: normalizeSuiAddress(text) };
  const name = text.toLowerCase();
  return name.length <= 100 && SUINS_NAME.test(name) ? { name } : null;
}

/**
 * Whose year to read. A name is looked up on mainnet (null when nobody holds
 * it); an address is given its default SuiNS name when it has one, so the
 * story can say `alice.sui` in place of `0x12…ab`. Throws if the service can't be read.
 */
export async function resolveWrappedOwner(input: string, options: { signal?: AbortSignal; fetch?: typeof fetch } = {}): Promise<{ address: string; name: string | null } | null> {
  const parsed = parseWrappedInput(input);
  if (!parsed) return null;
  const data = await gql<{ address?: { address?: string | null; defaultNameRecord?: { domain?: string | null } | null } | null }>(
    "name" in parsed
      ? `query($n: String!) { address(name: $n) { address defaultNameRecord { domain } } }`
      : `query($a: SuiAddress!) { address(address: $a) { address defaultNameRecord { domain } } }`,
    "name" in parsed ? { n: parsed.name } : { a: parsed.address },
    options,
  ).catch((e) => {
    // An address is good without its name; a name that can't be looked up is an error.
    if ("address" in parsed) return { address: { address: parsed.address, defaultNameRecord: null } };
    throw e;
  });
  const address = data.address?.address ?? ("address" in parsed ? parsed.address : null);
  if (!address) return null;
  // Show the name they typed when it is a `.sui` name; otherwise the wallet's own default name.
  const typed = "name" in parsed && parsed.name.endsWith(".sui") ? parsed.name : null;
  return { address: normalizeSuiAddress(address), name: typed ?? data.address?.defaultNameRecord?.domain ?? null };
}
