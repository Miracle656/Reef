/**
 * What happened to claim links, read from Sui's public GraphQL service.
 * Display only: nothing that moves money is decided from it (a claim reads the
 * address itself, see {@link readLinkMoney} in ./index).
 *
 * The chain alone is enough to know every link a wallet made, on any device:
 * the transaction that made it is signed by the wallet's passkey, whose public
 * key is in the signature, and carries the link's public key; together they
 * make the address that was paid. See {@link ownLinkIn}.
 */
import { parseSerializedSignature } from "@mysten/sui/cryptography";
import { fromBase64, isValidSuiAddress, normalizeStructTag, normalizeSuiAddress } from "@mysten/sui/utils";
import type { WalletCoin, WalletConfig } from "../wallet/index";
import { linkAddress, ownLinkIn, senderAddress, worthMoving, type LinkKeys, type LinkPart } from "./index";

/** The parts of a transaction that say whether it has to do with a claim link, as the service returns them. */
export interface RawSent {
  digest: string;
  sender?: { address?: string | null } | null;
  signatures?: { signatureBytes?: string | null }[] | null;
  kind?: { inputs?: { nodes?: { __typename?: string; bytes?: string | null; type?: { repr?: string | null } | null; json?: unknown }[] | null } | null } | null;
  effects?: { status?: string | null; timestamp?: string | null } | null;
}

/** A link found in the wallet's own history. */
export interface FoundLink extends LinkKeys {
  address: string;
  /** the transaction that made it */
  digest: string;
  /** ms since 1970; null if the network didn't say */
  at: number | null;
}

const time = (text: string | null | undefined): number | null => {
  const at = text ? Date.parse(text) : NaN;
  return Number.isFinite(at) ? at : null;
};

/** What the service is asked for to fill a {@link RawSent}, inside a transaction. */
export const LINK_FIELDS =
  "sender { address } signatures { signatureBytes } kind { ... on ProgrammableTransaction { inputs(first: 40) { nodes { __typename ... on Pure { bytes } ... on MoveValue { type { repr } json } } } } }";

/** The members of a shared key in a signature, by scheme; empty for any other signature. */
function members(signature: string): { scheme: string; key: Uint8Array }[] {
  const parsed = parseSerializedSignature(signature);
  if (parsed.signatureScheme === "Passkey") return [{ scheme: "Passkey", key: parsed.publicKey }];
  if (parsed.signatureScheme !== "MultiSig") return [];
  return parsed.multisig.multisig_pk.pk_map.map(({ pubKey }) => {
    const [scheme, key] = Object.entries(pubKey).find(([name]) => name !== "$kind")!;
    return { scheme, key: Uint8Array.from(key as Uint8Array) };
  });
}

/** The public key of `owner`'s passkey, taken from a transaction it signed (alone, or with its quantum-safe key). */
function passkeyOf(raw: RawSent, owner: string): Uint8Array | null {
  for (const { signatureBytes } of raw.signatures ?? []) {
    try {
      const key = signatureBytes ? members(signatureBytes).find((m) => m.scheme === "Passkey")?.key : undefined;
      if (key && senderAddress({ senderKey: key }) === owner) return key;
    } catch {
      /* some other kind of signature */
    }
  }
  return null;
}

/** The claim link a transaction made, or null when it made none (or failed). */
export function foundLink(raw: RawSent, owner: string): FoundLink | null {
  if (raw.effects?.status !== "SUCCESS") return null;
  const spare: Uint8Array[] = [];
  const paid: string[] = [];
  for (const input of raw.kind?.inputs?.nodes ?? []) {
    if (input.__typename === "Pure" && input.bytes) {
      // The service only shows raw bytes for an input nothing used.
      try {
        spare.push(fromBase64(input.bytes));
      } catch {
        /* not ours */
      }
    } else if (input.type?.repr === "address" && typeof input.json === "string" && isValidSuiAddress(input.json)) {
      paid.push(input.json);
    }
  }
  if (!spare.length || !paid.length) return null;
  const senderKey = passkeyOf(raw, normalizeSuiAddress(owner));
  const own = senderKey ? ownLinkIn({ spare, paid }, senderKey) : null;
  return own ? { linkKey: own.linkKey, senderKey: own.senderKey, address: own.address, digest: raw.digest, at: time(raw.effects.timestamp) } : null;
}

/** The two keys of the claim link that sent this transaction, or null when a claim link didn't. */
export function linkThatSent(raw: RawSent): (LinkKeys & { address: string }) | null {
  const from = raw.sender?.address ? normalizeSuiAddress(raw.sender.address) : null;
  if (!from) return null;
  for (const { signatureBytes } of raw.signatures ?? []) {
    try {
      const [link, maker, ...more] = signatureBytes ? members(signatureBytes) : [];
      if (more.length || link?.scheme !== "ED25519" || maker?.scheme !== "Passkey") continue;
      const keys = { linkKey: link.key, senderKey: maker.key };
      // Any two keys can share an address; ours is the one our own rule makes.
      if (linkAddress(keys) === from) return { ...keys, address: from };
    } catch {
      /* some other kind of signature */
    }
  }
  return null;
}

/** What a transaction in a wallet's history had to do with a claim link. */
export interface LinkRole {
  /** the wallet made the link; got its money by claiming it; or seems to have taken its own money back out of it */
  role: "made" | "claimed" | "returned";
  /** the link's address */
  address: string;
  /**
   * The wallet whose passkey shares the link's address. Only when `role` is
   * "made" is it known who made the link: anyone can make one that names
   * someone else's passkey. Check {@link LinkStory} before saying "from".
   */
  maker: string;
}

/** The part a claim link played in one of `owner`'s transactions, or null. */
export function linkRole(raw: RawSent, owner: string): LinkRole | null {
  const me = normalizeSuiAddress(owner);
  if (raw.sender?.address && normalizeSuiAddress(raw.sender.address) === me) {
    const made = foundLink(raw, me);
    return made ? { role: "made", address: made.address, maker: me } : null;
  }
  const link = linkThatSent(raw);
  if (!link) return null;
  const maker = senderAddress(link);
  return { role: maker === me ? "returned" : "claimed", address: link.address, maker };
}

type Fetch = typeof fetch;

/** Which of Sui's public history services to ask. */
export interface HistorySource {
  network: string;
}

async function ask<T>(config: HistorySource, query: string, variables: Record<string, unknown>, options: { signal?: AbortSignal; fetch?: Fetch }): Promise<T> {
  const res = await (options.fetch ?? fetch)(`https://graphql.${config.network}.sui.io/graphql`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: options.signal,
  });
  if (!res.ok) throw new Error(`claim links: the service answered ${res.status}`);
  const body = (await res.json()) as { data?: T | null; errors?: { message?: string }[] };
  if (!body.data) throw new Error(`claim links: ${body.errors?.[0]?.message ?? "no answer"}`);
  return body.data;
}

const SENT = `query Sent($owner: SuiAddress!, $before: String) {
  transactions(last: 50, before: $before, filter: { sentAddress: $owner }) {
    pageInfo { startCursor hasPreviousPage }
    nodes {
      digest
      ${LINK_FIELDS}
      effects { status timestamp }
    }
  }
}`;

export interface FoundPage {
  /** newest first */
  links: FoundLink[];
  /** pass as `before` to look further back; null when there is nothing older */
  older: string | null;
}

/** The links made in one page (50) of what the wallet sent, newest first. Throws if the service can't be read. */
export async function readOwnLinks(
  config: HistorySource,
  owner: string,
  options: { before?: string | null; signal?: AbortSignal; fetch?: Fetch } = {},
): Promise<FoundPage> {
  const data = await ask<{ transactions?: { pageInfo?: { startCursor?: string | null; hasPreviousPage?: boolean | null } | null; nodes?: RawSent[] | null } | null }>(
    config,
    SENT,
    { owner: normalizeSuiAddress(owner), before: options.before ?? null },
    options,
  );
  const page = data.transactions;
  if (!page?.nodes) throw new Error("claim links: no answer");
  const links = page.nodes.map((n) => foundLink(n, owner)).filter((l): l is FoundLink => l !== null);
  return { links: links.reverse(), older: page.pageInfo?.hasPreviousPage && page.pageInfo.startCursor ? page.pageInfo.startCursor : null };
}

interface RawMove {
  digest: string;
  sender?: { address?: string | null } | null;
  effects?: {
    status?: string | null;
    timestamp?: string | null;
    balanceChanges?: { nodes?: { owner?: { address?: string | null } | null; amount?: string | null; coinType?: { repr?: string | null } | null }[] | null } | null;
  } | null;
}

/** Money arriving at, or leaving, a link's address. */
export interface LinkMove {
  digest: string;
  at: number | null;
  /** arriving: who sent it. Leaving: who got it */
  who: string | null;
  parts: LinkPart[];
}

export interface LinkStory {
  /** the first money that came in; null when the service hasn't seen any (yet) */
  made: LinkMove | null;
  /** the last time it was emptied; null when it never was */
  taken: LinkMove | null;
  /** what the service says is there now, crumbs left out */
  left: LinkPart[];
}

interface RawBalance {
  coinType?: { repr?: string | null } | null;
  totalBalance?: string | null;
  coinBalance?: string | null;
}

function partsOf(raw: RawMove, address: string, coins: readonly WalletCoin[]): LinkPart[] {
  const byType = new Map(coins.map((c) => [normalizeStructTag(c.type), c]));
  const sums = new Map<WalletCoin, bigint>();
  for (const c of raw.effects?.balanceChanges?.nodes ?? []) {
    if (!c.owner?.address || !c.coinType?.repr || !c.amount || !/^-?\d+$/.test(c.amount)) continue;
    if (normalizeSuiAddress(c.owner.address) !== address) continue;
    let coin: WalletCoin | undefined;
    try {
      coin = byType.get(normalizeStructTag(c.coinType.repr));
    } catch {
      continue;
    }
    if (coin) sums.set(coin, (sums.get(coin) ?? 0n) + BigInt(c.amount));
  }
  // In the wallet's own order, so two coins always read the same way round.
  return coins.flatMap((coin) => {
    const amount = sums.get(coin) ?? 0n;
    return amount === 0n ? [] : [{ coin, amount: amount < 0n ? -amount : amount }];
  });
}

/** What is worth counting of a link's balances: enough of a coin for a claim to move it. */
function leftOf(balances: readonly RawBalance[] | null | undefined, coins: readonly WalletCoin[]): LinkPart[] {
  return coins.flatMap((coin) => {
    const found = (balances ?? []).find((b) => {
      try {
        return b.coinType?.repr && normalizeStructTag(b.coinType.repr) === normalizeStructTag(coin.type);
      } catch {
        return false;
      }
    });
    // SUI only counts in coin objects, which is how a claim moves it.
    const amount = BigInt((coin.gasless ? found?.totalBalance : found?.coinBalance) ?? 0);
    return amount >= worthMoving(coin) ? [{ coin, amount }] : [];
  });
}

/** Turn the first arrival, the last departure and the balances into a story. Exported for the tests. */
export function linkStory(address: string, first: RawMove | null | undefined, last: RawMove | null | undefined, coins: readonly WalletCoin[], balances?: readonly RawBalance[] | null): LinkStory {
  const me = normalizeSuiAddress(address);
  const good = (raw: RawMove | null | undefined): raw is RawMove => raw?.effects?.status === "SUCCESS";
  let made: LinkMove | null = null;
  if (good(first)) {
    const parts = partsOf(first, me, coins);
    if (parts.length) made = { digest: first.digest, at: time(first.effects?.timestamp), who: first.sender?.address ? normalizeSuiAddress(first.sender.address) : null, parts };
  }
  let taken: LinkMove | null = null;
  if (good(last)) {
    // Whoever's balance grew got it. One address, or we don't say.
    const got = new Set((last.effects?.balanceChanges?.nodes ?? []).flatMap((c) => (c.owner?.address && c.amount && !c.amount.startsWith("-") ? [normalizeSuiAddress(c.owner.address)] : [])));
    got.delete(me);
    taken = { digest: last.digest, at: time(last.effects?.timestamp), who: got.size === 1 ? [...got][0]! : null, parts: partsOf(last, me, coins) };
  }
  return { made, taken, left: leftOf(balances, coins) };
}

const MOVE = "nodes { digest sender { address } effects { status timestamp balanceChanges { nodes { owner { address } amount coinType { repr } } } } }";
/** Three lookups a link, and the service allows 21 a request. */
const STORIES_AT_ONCE = 7;

/**
 * The story of each address: the first money in, the last money out, and what
 * is there now.
 */
export async function readLinkStories(
  config: HistorySource & Pick<WalletConfig, "coins">,
  addresses: readonly string[],
  options: { signal?: AbortSignal; fetch?: Fetch } = {},
): Promise<Map<string, LinkStory>> {
  const wanted = [...new Set(addresses.map((a) => normalizeSuiAddress(a)))];
  const stories = new Map<string, LinkStory>();
  const groups = Array.from({ length: Math.ceil(wanted.length / STORIES_AT_ONCE) }, (_, i) => wanted.slice(i * STORIES_AT_ONCE, (i + 1) * STORIES_AT_ONCE));
  await Promise.all(
    groups.map(async (group) => {
      const query = `query Stories($coins: [String!]!, ${group.map((_, i) => `$a${i}: SuiAddress!`).join(", ")}) {\n${group
        .map(
          (_, i) =>
            `  in${i}: transactions(first: 1, filter: { affectedAddress: $a${i} }) { ${MOVE} }\n  out${i}: transactions(last: 1, filter: { sentAddress: $a${i} }) { ${MOVE} }\n  has${i}: address(address: $a${i}) { multiGetBalances(keys: $coins) { coinType { repr } totalBalance coinBalance } }`,
        )
        .join("\n")}\n}`;
      type Answer = { nodes?: RawMove[] | null; multiGetBalances?: RawBalance[] | null } | null;
      const data = await ask<Record<string, Answer>>(config, query, { coins: config.coins.map((c) => c.type), ...Object.fromEntries(group.map((a, i) => [`a${i}`, a])) }, options);
      group.forEach((address, i) => stories.set(address, linkStory(address, data[`in${i}`]?.nodes?.[0], data[`out${i}`]?.nodes?.[0], config.coins, data[`has${i}`]?.multiGetBalances)));
    }),
  );
  return stories;
}

/**
 * Where a link stands:
 *  - "waiting":  the money is still there
 *  - "claimed":  someone claimed it
 *  - "returned": the sender took it back
 *  - "unknown":  it is empty and the network hasn't said why yet
 */
export type LinkState = "waiting" | "claimed" | "returned" | "unknown";

/**
 * `hasMoney` is what the address itself says, which counts for more than the
 * history service. "Returned" means it went back to the wallet that really put
 * the money in, whatever key the link names.
 */
export function linkState(hasMoney: boolean, story: LinkStory | undefined): LinkState {
  if (hasMoney) return "waiting";
  if (!story?.taken) return "unknown";
  return story.taken.who !== null && story.taken.who === story.made?.who ? "returned" : "claimed";
}
