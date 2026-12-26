/**
 * SERVER-ONLY. What ReeF's server can say about a claim link: how much waits
 * there, and what became of it. Everything here is read from public Sui nodes
 * with the PUBLIC half of the link, so it could be asked by anyone, and nothing
 * here can move money: the other half never reaches a server.
 *
 * The amount shown on a preview picture comes from here, so it is always what
 * the chain says and never what a link claims about itself.
 */
import { claimLink, createSuiClient, type wallet } from "@umbra/core";
import { HISTORY_NETWORK, walletConfig } from "@/lib/config";

const client = walletConfig ? createSuiClient(walletConfig) : null;
/** Where the history of links is read. */
const history = walletConfig ? { network: HISTORY_NETWORK, coins: walletConfig.coins } : null;

export interface LinkFacts {
  /** "waiting" has money in it; "unread" means the network couldn't be asked just now */
  state: claimLink.LinkState | "unread";
  address: string;
  /** what waits, as a person says it: `$10.00 + 2 SUI`; null when nothing does */
  amount: string | null;
  parts: { symbol: string; decimals: number; amount: string }[];
  /** when it was emptied and into which wallet, if it was */
  taken: { at: number | null; who: string | null } | null;
  /** the wallet that really put the money in, as the chain has it; null until the history has been asked */
  from: string | null;
}

export const within = <T,>(work: Promise<T>, ms: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("took too long")), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });

const wire = (parts: claimLink.LinkPart[]) => parts.map((p) => ({ symbol: p.coin.symbol, decimals: p.coin.decimals, amount: p.amount.toString() }));

/** One answer serves the title, the page and the picture of the same visit. */
const recent = new Map<string, { at: number; facts: Promise<LinkFacts> }>();
const FRESH_MS = 4_000;

/** The facts of one link. Throws `claimLink.ClaimLinkError` for something that isn't a link's public half. */
export function readLinkFacts(id: string): Promise<LinkFacts> {
  const keys = claimLink.decodeLinkId(id);
  const hit = recent.get(id);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.facts;
  const facts = read(keys);
  recent.set(id, { at: Date.now(), facts });
  if (recent.size > 500) for (const [key, value] of recent) if (Date.now() - value.at > FRESH_MS) recent.delete(key);
  return facts;
}

async function read(keys: claimLink.LinkKeys): Promise<LinkFacts> {
  const address = claimLink.linkAddress(keys);
  const none: LinkFacts = { state: "unread", address, amount: null, parts: [], taken: null, from: null };
  if (!client || !walletConfig || !history) return none;
  let money: claimLink.LinkMoney;
  try {
    money = await within(claimLink.readLinkMoney(client, address, walletConfig.coins), 4_000);
  } catch {
    return none;
  }
  if (money.parts.length > 0) return { ...none, state: "waiting", amount: claimLink.moneyText(money.parts), parts: wire(money.parts) };
  // Empty: was it claimed, taken back, or only just made?
  const story = await claimLink
    .readLinkStories(history, [address], { signal: AbortSignal.timeout(3_500) })
    .then((s) => s.get(address))
    .catch(() => undefined);
  return { ...none, state: claimLink.linkState(false, story), taken: story?.taken ? { at: story.taken.at, who: story.taken.who } : null, from: story?.made?.who ?? null };
}

export interface ListedLink {
  id: string;
  address: string;
  digest: string;
  at: number | null;
  amount: string;
  state: claimLink.LinkState;
  taken: { at: number | null; who: string | null } | null;
}

/** The links `owner` made in its last `pages` pages of 50 transactions, newest first, and whether there is older history. */
export async function listOwnLinks(owner: string, config: wallet.WalletConfig, pages: number): Promise<{ links: ListedLink[]; more: boolean }> {
  if (!history) return { links: [], more: false };
  const signal = AbortSignal.timeout(20_000);
  const found: claimLink.FoundLink[] = [];
  let before: string | null = null;
  for (let page = 0; page < pages; page++) {
    const { links, older }: claimLink.FoundPage = await claimLink.readOwnLinks(history, owner, { before, signal });
    found.push(...links);
    before = older;
    if (!older) break;
  }
  const stories = await claimLink.readLinkStories(history, found.map((l) => l.address), { signal });
  const links = found.map((link): ListedLink => {
    const story = stories.get(link.address);
    const left = story?.left ?? [];
    // Made, and the history hasn't caught up with its balance yet: it is there.
    const waiting = left.length > 0 || !story?.taken;
    return {
      id: claimLink.encodeLinkId(link),
      address: link.address,
      digest: link.digest,
      at: link.at,
      amount: claimLink.moneyText(waiting && left.length > 0 ? left : (story?.made?.parts ?? [])),
      state: claimLink.linkState(waiting, story),
      taken: story?.taken && !waiting ? { at: story.taken.at, who: story.taken.who } : null,
    };
  });
  return { links, more: before !== null };
}

/**
 * Set a wallet's history straight about money that came out of claim links. The
 * transaction alone can't tell "you took your own money back" from "you claimed
 * a link that merely names your passkey": only the wallet that put the money in
 * can take it back.
 */
export async function settleReturned<T extends { link?: claimLink.LinkRole }>(items: T[], owner: string): Promise<T[]> {
  const doubtful = items.flatMap((i) => (i.link?.role === "returned" ? [i.link.address] : []));
  if (doubtful.length === 0 || !history) return items;
  const stories = await claimLink.readLinkStories(history, doubtful, { signal: AbortSignal.timeout(4_000) }).catch(() => new Map<string, claimLink.LinkStory>());
  return items.map((i) => (i.link?.role === "returned" && stories.get(i.link.address)?.made?.who !== owner ? { ...i, link: { ...i.link, role: "claimed" as const } } : i));
}
