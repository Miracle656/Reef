"use client";

/**
 * Claim links in the browser: making one, claiming one, taking one back, and
 * the copies this browser keeps. The rules are `claimLink` in `@umbra/core`.
 *
 * No ReeF server takes part in moving the money. One keeps the public half of a
 * link so the web address can be short, and none is ever told a link's secret: it lives in the part of the web address after `#`, and, for
 * links made here, in this browser until the link is used up.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { TransactionDataBuilder } from "@mysten/sui/transactions";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { claimLink, wallet } from "@umbra/core";
import { WALLET_NETWORK, walletConfig } from "./config";
import { passkeyWallet, walletPasskeyProvider } from "./passkey-wallet";
import { isPromptFailure, useWalletExecute, walletClient } from "./wallet";

// ---- the copies this browser keeps ------------------------------------------------

/** A link made in this browser. */
export interface KeptLink {
  /** the public half, as in the web address */
  id: string;
  address: string;
  /** the whole web address, secret included; null once the link is used up */
  url: string | null;
  card: claimLink.CardSlug;
  surprise: boolean;
  from: string | null;
  note: string | null;
  /** what was put in: `$10.00 + 2 SUI` */
  amount: string;
  /** the transaction that makes it, known before it is sent, so a lost answer can be looked up */
  digest: string;
  /** the network has confirmed that transaction */
  confirmed: boolean;
  at: number;
}

const PREFIX = "reef:links:";
const EVENT = "reef:links-change";
/** More than anyone has open at once; old ones can still be found on the chain. */
const KEEP = 100;
const keyOf = (owner: string) => `${PREFIX}${normalizeSuiAddress(owner)}`;
const memory = new Map<string, string>();

function raw(owner: string): string {
  const key = keyOf(owner);
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? "";
  } catch {
    return memory.get(key) ?? "";
  }
}

function parse(text: string): KeptLink[] {
  try {
    const value = JSON.parse(text || "[]") as unknown;
    return Array.isArray(value) ? value.filter((v): v is KeptLink => Boolean(v) && typeof v.id === "string" && typeof v.address === "string" && typeof v.digest === "string" && typeof v.at === "number") : [];
  } catch {
    return [];
  }
}

function save(owner: string, links: KeptLink[]) {
  const text = JSON.stringify(links.slice(0, KEEP));
  memory.set(keyOf(owner), text);
  try {
    localStorage.setItem(keyOf(owner), text);
  } catch {
    /* kept for this visit only: the passkey can still take the money back */
  }
  window.dispatchEvent(new Event(EVENT));
}

const update = (owner: string, address: string, change: Partial<KeptLink>) => save(owner, parse(raw(owner)).map((l) => (l.address === address ? { ...l, ...change } : l)));
const drop = (owner: string, address: string) => save(owner, parse(raw(owner)).filter((l) => l.address !== address));
/** Links kept here that can still be sent on: what signing out would forget. */
export const openKeptLinks = (owner: string): KeptLink[] => parse(raw(owner)).filter((l) => l.url !== null);

/** Forget every kept link, on signing out. The money isn't touched: the links work, and the passkey can take them back. */
export function forgetLinks() {
  memory.clear();
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch {
    /* nothing was stored */
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useKeptLinks(owner: string | null): KeptLink[] {
  const text = useSyncExternalStore(
    subscribe,
    () => (owner ? raw(owner) : ""),
    () => "",
  );
  return useMemo(() => parse(text), [text]);
}

// ---- making one ---------------------------------------------------------------------

/** A link that has been built and tried out on the network, ready to be confirmed. */
export interface PreparedLink {
  sender: string;
  address: string;
  id: string;
  /** the whole web address, secret included. Worth nothing until the money is in it */
  url: string;
  parts: claimLink.LinkPart[];
  look: claimLink.LinkLook;
  words: claimLink.LinkWords;
  /** exactly what will be signed */
  bytes: Uint8Array;
  /** the network runs it for free */
  gasless: boolean;
  /** network fee in MIST (0 when free) */
  fee: bigint;
}

/** The network's limit for a free transfer is about to be 8 KB. */
const FREE_SIZE = 8_000;

/** The money may or may not have moved: the network's answer got lost and hasn't turned up since. */
export class UnsureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsureError";
  }
}

export function useMakeLink() {
  const { execute, canSign } = useWalletExecute();
  const qc = useQueryClient();

  /** Build the link and try it out. Nothing is signed and nothing moves. */
  const prepare = useCallback(
    async (sender: string, asked: claimLink.LinkPart[], look: claimLink.LinkLook, typed: claimLink.LinkWords): Promise<PreparedLink> => {
      if (!walletClient || !walletConfig) throw new Error("The wallet isn't switched on");
      const signedIn = passkeyWallet.current();
      if (!signedIn || signedIn.address !== normalizeSuiAddress(sender)) throw new Error("Open your wallet first");
      const words = claimLink.checkWords(typed);
      const balances = await wallet.getWalletBalances(walletClient, sender, walletConfig.coins);
      claimLink.checkParts(asked, balances);
      // A free transfer may not leave a fraction of a cent behind: it goes into the link too.
      const parts = claimLink.withCrumbs(asked, balances);
      const secret = claimLink.newLinkSecret();
      const keys: claimLink.LinkKeys = { linkKey: claimLink.linkKeypair(secret).getPublicKey().toRawBytes(), senderKey: claimLink.senderKeyOf(signedIn) };
      let tx = claimLink.buildLinkTx({ sender, ...keys, parts });
      let bytes = await tx.build({ client: walletClient });
      if (wallet.isGaslessBuilt(tx) && bytes.length > FREE_SIZE) {
        // A wallet whose dollars are in very many pieces: too big to run for free, so it pays the ordinary fee.
        tx = claimLink.buildLinkTx({ sender, ...keys, parts });
        tx.setGasPrice((await walletClient.core.getReferenceGasPrice()).referenceGasPrice);
        bytes = await tx.build({ client: walletClient });
      }
      const gasless = wallet.isGaslessBuilt(tx);
      const sim = await walletClient.core.simulateTransaction({ transaction: bytes, include: { effects: true } });
      const effects = (sim.Transaction ?? sim.FailedTransaction)?.effects;
      if (sim.$kind !== "Transaction" || !effects?.status.success) throw new Error(effects?.status.error?.message ?? "The network rejected this link");
      const g = effects.gasUsed;
      const fee = gasless ? 0n : BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate);
      const url = claimLink.claimUrl(window.location.origin, { secret, senderKey: keys.senderKey, look, words });
      // Read our own link back before any money goes to it.
      const id = claimLink.encodeLinkId(keys, look);
      const again = claimLink.openLink(id, new URL(url).hash);
      const address = claimLink.linkAddress(keys);
      if (again.address !== address) throw new Error("The link couldn't be made. Nothing was sent.");
      return { sender: signedIn.address, address, id, url, parts, look, words, bytes, gasless, fee: fee > 0n ? fee : 0n };
    },
    [],
  );

  /** Sign exactly what was prepared (one prompt) and put the money in. Call it from a tap. */
  const make = useCallback(
    async (p: PreparedLink): Promise<{ digest: string }> => {
      const digest = TransactionDataBuilder.getDigestFromBytes(p.bytes);
      // Kept before the money moves, so a page closed at the wrong moment can't lose the link.
      const kept: KeptLink = {
        id: p.id,
        address: p.address,
        url: p.url,
        card: p.look.card,
        surprise: p.look.surprise,
        ...p.words,
        amount: claimLink.moneyText(p.parts),
        digest,
        confirmed: false,
        at: Date.now(),
      };
      save(p.sender, [kept, ...parse(raw(p.sender)).filter((l) => l.address !== p.address)]);
      const went = () => {
        update(p.sender, p.address, { confirmed: true });
        void qc.invalidateQueries({ queryKey: ["claim-links"] });
        return { digest };
      };
      try {
        await execute(p.bytes, "The network turned this link down. Nothing was sent.");
        return went();
      } catch (e) {
        // The prompt was closed: nothing was signed, so nothing can arrive.
        if (isPromptFailure(e)) {
          drop(p.sender, p.address);
          throw e;
        }
        // Signed and perhaps sent. A weak connection can lose the answer to a transfer that worked: ask what became of it.
        const settled = await outcome(digest, 8);
        if (settled === "done") return went();
        if (settled === "failed") {
          drop(p.sender, p.address);
          throw e;
        }
        throw new UnsureError("The network's answer got lost, so we can't tell yet if the money went in. Look in Your links in a minute, before you make another.");
      }
    },
    [execute, qc],
  );

  return { prepare, make, canSign };
}

/** Links being shortened right now, by address: two screens may ask at once. */
const shortening = new Map<string, Promise<string>>();

/**
 * The short web address of a link that has money in it, and from then on the
 * one this browser keeps. The long one always works, so whatever goes wrong
 * the answer is simply the address it was given.
 */
export function shorten(owner: string, link: { id: string; address: string; url: string }): Promise<string> {
  const running = shortening.get(link.address);
  if (running) return running;
  const work = askForShort(link)
    .catch(() => link.url)
    .then((url) => {
      // Only if it is still the one kept: the link may have been used up meanwhile.
      if (url !== link.url && parse(raw(owner)).some((l) => l.address === link.address && l.url === link.url)) update(owner, link.address, { url });
      return url;
    })
    .finally(() => shortening.delete(link.address));
  shortening.set(link.address, work);
  return work;
}

async function askForShort({ id, url }: { id: string; url: string }): Promise<string> {
  const from = new URL(url);
  if (claimLink.isShortCode(claimLink.linkFromText(url)?.id ?? "")) return url;
  const { secret, from: name, note } = claimLink.openLink(id, from.hash);
  const [code, words] = await Promise.all([claimLink.shortCode(id), claimLink.sealWords(secret, id, { from: name, note })]);
  const until = Date.now() + 8_000;
  while (Date.now() < until) {
    const res = await fetch("/api/claim/short", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, words }), signal: AbortSignal.timeout(6_000) });
    if (res.ok) {
      const kept = (await res.json()) as { code: string; words: string | null };
      // The first row for a code stays. If somebody else wrote it, their words aren't ours: keep the long link.
      const said = await claimLink.unsealWords(secret, id, kept.words);
      return kept.code === code && said.from === name && said.note === note ? claimLink.shortUrl(from.origin, code, secret) : url;
    }
    // 409: our server's node hasn't seen the money yet.
    if (res.status !== 409) return url;
    await pause(900);
  }
  return url;
}

// ---- emptying one: claiming, and taking back ---------------------------------------------

/** The money isn't there any more. */
export class LinkEmptyError extends Error {
  constructor() {
    super("The money in this link is gone: it was claimed, or the sender took it back.");
    this.name = "LinkEmptyError";
  }
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What became of a transaction, asked by its digest; "unknown" when the network can't say (yet). */
async function outcome(digest: string, tries: number): Promise<"done" | "failed" | "unknown"> {
  for (let i = 0; i < tries; i++) {
    try {
      const { Transaction: ok, FailedTransaction: failed } = await walletClient!.core.getTransaction({ digest, include: { effects: true } });
      if (ok ?? failed) return ok?.effects?.status.success ? "done" : "failed";
    } catch {
      /* not known yet, or the network is out of reach */
    }
    if (i < tries - 1) await pause(1_000);
  }
  return "unknown";
}

export interface Emptied {
  digest: string;
  /** the wallet it went to */
  to: string;
  /** what arrived, after any fee */
  parts: claimLink.LinkPart[];
}

/**
 * Every try at emptying a link that was really sent from this browser, noted
 * before it goes out. A lost answer is then looked up instead of guessed at:
 * "someone else took it" must never be said about money that is in the
 * person's own wallet.
 */
interface Try {
  digest: string;
  to: string;
  amount: string;
  at: number;
}
const TRIES = (address: string) => `reef:claim-tries:${address}`;
const triesHere = new Map<string, Try[]>();
export function readTries(address: string): Try[] {
  try {
    const v = JSON.parse(localStorage.getItem(TRIES(address)) ?? "null") as unknown;
    if (Array.isArray(v)) return v.filter((t): t is Try => Boolean(t) && typeof t.digest === "string" && typeof t.to === "string" && typeof t.amount === "string" && typeof t.at === "number");
  } catch {
    /* storage is blocked: this page's own memory still has them */
  }
  return triesHere.get(address) ?? [];
}
function noteTry(address: string, t: Try) {
  const all = [t, ...readTries(address)].slice(0, 12);
  triesHere.set(address, all);
  try {
    localStorage.setItem(TRIES(address), JSON.stringify(all));
  } catch {
    /* kept for this visit */
  }
}
function forgetTries(address: string) {
  triesHere.delete(address);
  try {
    localStorage.removeItem(TRIES(address));
  } catch {
    /* nothing was stored */
  }
}

/** The try that worked, if one of ours did. Asks a little while: the node may not have caught up. */
async function wonBy(address: string, tries: number): Promise<Try | null> {
  for (let i = 0; i < tries; i++) {
    for (const t of readTries(address)) if ((await outcome(t.digest, 1)) === "done") return t;
    if (readTries(address).length === 0) return null;
    if (i < tries - 1) await pause(1_200);
  }
  return null;
}

/** A transaction that empties a link, built and ready to be signed. */
interface ReadyToEmpty {
  bytes: Uint8Array;
  money: claimLink.LinkMoney;
}

/** Read the address and build the move. Dollars go alone when the SUI beside them won't move. */
async function buildEmptying(address: string, recipient: string, leaveACent = false): Promise<ReadyToEmpty> {
  const money = await claimLink.readLinkMoney(walletClient!, address, walletConfig!.coins);
  if (money.parts.length === 0) throw new LinkEmptyError();
  const build = (m: claimLink.LinkMoney) => claimLink.buildClaimTx({ address, recipient, money: m, leaveACent }).build({ client: walletClient! });
  try {
    return { bytes: await build(money), money };
  } catch (e) {
    if (e instanceof wallet.WalletInputError || money.sui.length === 0 || money.dollars.length === 0) throw e;
    const dollars = claimLink.dollarsOnly(money);
    return { bytes: await build(dollars), money: dollars };
  }
}

/** How long a sent try may still land before a different wallet may be chosen. */
const UNSETTLED_MS = 90_000;

/**
 * Move everything in a link to `recipient`. `sign` signs for the link's
 * address: the link's own key, or the sender's passkey.
 *
 * `first` is a transaction built beforehand, so that a passkey prompt can
 * follow the tap at once; with it there is one try. Otherwise the address is
 * read and the move built right before it is sent, and once more if someone
 * changed the balance in between.
 */
async function empty(address: string, recipient: string, sign: (bytes: Uint8Array) => Promise<string>, first?: ReadyToEmpty): Promise<Emptied> {
  if (!walletClient || !walletConfig) throw new Error("The wallet isn't switched on");
  const finish = (digest: string, to: string, parts: claimLink.LinkPart[]): Emptied => {
    forgetTries(address);
    return { digest, to, parts };
  };
  const waiting = readTries(address).filter((t) => Date.now() - t.at < UNSETTLED_MS);
  if (waiting.length > 0 && !first) {
    // An earlier try from here went out and was never answered: settle that before sending another.
    const won = await wonBy(address, 2);
    if (won) return finish(won.digest, won.to, []);
    if (waiting.some((t) => t.to !== recipient)) throw new UnsureError("Still checking whether the last try went through. Give it a minute before choosing another wallet.");
  }
  const tries = first ? 1 : 4;
  let last: unknown = null;
  for (let i = 0; i < tries; i++) {
    let ready: ReadyToEmpty;
    try {
      // The last try gives up a cent, which is what it takes when someone keeps dropping crumbs on the address.
      ready = first ?? (await buildEmptying(address, recipient, i === tries - 1));
    } catch (e) {
      if (e instanceof LinkEmptyError) {
        const won = await wonBy(address, 8);
        if (won) return finish(won.digest, won.to, []);
        throw e;
      }
      if (e instanceof wallet.WalletInputError) throw e;
      last = e;
      await pause(500 * (i + 1));
      continue;
    }
    // Outside the retry: a prompt that was closed is an answer, not a hiccup.
    const signature = await sign(ready.bytes);
    const digest = TransactionDataBuilder.getDigestFromBytes(ready.bytes);
    noteTry(address, { digest, to: recipient, amount: claimLink.moneyText(ready.money.parts), at: Date.now() });
    try {
      const res = await walletClient.core.executeTransaction({ transaction: ready.bytes, signatures: [signature], include: { effects: true, balanceChanges: true } });
      if (res.$kind === "Transaction" && res.Transaction.effects?.status.success) {
        await walletClient.core.waitForTransaction({ digest }).catch(() => {});
        const changes = (res.Transaction.balanceChanges ?? []).map((c) => ({ coinType: c.coinType, address: c.address, amount: String(c.amount) }));
        const arrived = claimLink.delivered(changes, recipient, walletConfig.coins);
        return finish(digest, recipient, arrived.length ? arrived : ready.money.parts);
      }
      last = new Error("The network turned the transfer down. The money is still in the link.");
    } catch (e) {
      last = e;
      if ((await outcome(digest, 4)) === "done") return finish(digest, recipient, ready.money.parts);
    }
    await pause(600 * (i + 1));
  }
  // Every try was sent or refused, and none is known to have worked. Say only what is known.
  const left = await claimLink.readLinkMoney(walletClient, address, walletConfig.coins).catch(() => null);
  if (left?.parts.length === 0) {
    const won = await wonBy(address, 10);
    if (won) return finish(won.digest, won.to, []);
    throw new LinkEmptyError();
  }
  if (!left && readTries(address).length > 0) throw new UnsureError("The network's answer got lost, so we can't tell yet if it went through. This page keeps checking.");
  throw last instanceof Error ? last : new Error("That didn't go through. The money is still in the link. Try again.");
}

/** Claim a link into `recipient`. No prompt: whoever holds the link may claim it. */
export function useClaim() {
  const qc = useQueryClient();
  return useCallback(
    async (link: claimLink.OpenedLink, recipient: string): Promise<Emptied> => {
      const done = await empty(link.address, wallet.parseRecipient(recipient), (bytes) => claimLink.signWithLink(link, bytes));
      void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
      return done;
    },
    [qc],
  );
}

export interface LinkToTakeBack {
  id: string;
  address: string;
  /** the whole link, when this browser still has it */
  url: string | null;
}

/** A take-back that is ready for the tap. */
export interface ReadyToTakeBack {
  link: LinkToTakeBack;
  owner: string;
  /** built already when the passkey has to sign; null when the kept link can sign by itself */
  ready: ReadyToEmpty | null;
}

/**
 * Take the money back out of a link the wallet made, in two steps: `prepare`
 * when the question is asked, `take` on the tap that answers it. With the
 * link's secret still kept here there is no prompt; without it (another
 * device, or after signing out) the passkey signs, and its prompt must follow
 * the tap with nothing in between.
 */
export function useTakeBack() {
  const qc = useQueryClient();
  const prepare = useCallback(async (owner: string, link: LinkToTakeBack): Promise<ReadyToTakeBack> => {
    if (!walletClient || !walletConfig) throw new Error("The wallet isn't switched on");
    return { link, owner: normalizeSuiAddress(owner), ready: link.url ? null : await buildEmptying(link.address, owner) };
  }, []);
  const take = useCallback(
    async ({ link, owner, ready }: ReadyToTakeBack): Promise<Emptied> => {
      const signedIn = passkeyWallet.current();
      if (!signedIn || signedIn.address !== owner) throw new Error("Open your wallet first");
      const keys = claimLink.decodeLinkId(link.id);
      const held = link.url ? claimLink.openLink(link.id, new URL(link.url).hash) : null;
      const done = held
        ? await empty(link.address, owner, (bytes) => claimLink.signWithLink(held, bytes))
        : await empty(link.address, owner, (bytes) => claimLink.signWithSenderPasskey(signedIn, walletPasskeyProvider(), keys, bytes), ready ?? undefined);
      update(owner, link.address, { url: null });
      void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
      void qc.invalidateQueries({ queryKey: ["claim-links"] });
      return done;
    },
    [qc],
  );
  return { prepare, take };
}

// ---- the list of a wallet's own links --------------------------------------------------------

/** One link as `/api/claim/links` describes it. */
export interface ListedLink {
  id: string;
  address: string;
  digest: string;
  at: number | null;
  amount: string;
  state: claimLink.LinkState;
  /** when it was emptied, and into which wallet, once it was */
  taken: { at: number | null; who: string | null } | null;
}

export interface OwnLink {
  id: string;
  address: string;
  amount: string;
  at: number | null;
  state: claimLink.LinkState;
  taken: ListedLink["taken"];
  /** this browser's copy, when it made the link: the look, the words and the web address to share again */
  kept: KeptLink | null;
}

/** How long a signed transaction can still land: the network takes it until the end of the next epoch, about two days. */
const CAN_STILL_LAND_MS = 48 * 60 * 60_000;
/** How far back the list looks at first, in pages of 50 transactions, and at most. */
const PAGES = 4;
const MOST_PAGES = 20;

/**
 * Every link the wallet made, newest first: found on the chain, so it is the
 * same list on every device, with this browser's own copies added.
 */
export function useOwnLinks(owner: string | null) {
  const kept = useKeptLinks(owner);
  const [pages, setPages] = useState(PAGES);
  const query = useQuery({
    queryKey: ["claim-links", WALLET_NETWORK, owner, pages],
    enabled: Boolean(walletConfig && owner),
    staleTime: 10_000,
    refetchInterval: 20_000,
    placeholderData: (previous: { links: ListedLink[]; more: boolean } | undefined) => previous,
    queryFn: async (): Promise<{ links: ListedLink[]; more: boolean }> => {
      const res = await fetch(`/api/claim/links?owner=${owner}&pages=${pages}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Your links can't be read right now.");
      return (await res.json()) as { links: ListedLink[]; more: boolean };
    },
  });

  const listed = query.data?.links;
  const links = useMemo<OwnLink[]>(() => {
    const mine = new Map(kept.map((k) => [k.address, k]));
    const found = (listed ?? []).map((l): OwnLink => ({ ...l, amount: l.amount || mine.get(l.address)?.amount || "", kept: mine.get(l.address) ?? null }));
    const seen = new Set(found.map((l) => l.address));
    // Just made: here before the history service has it. Unconfirmed ones say "checking" until the network settles them.
    const fresh = kept
      .filter((k) => !seen.has(k.address) && (k.confirmed || Date.now() - k.at < CAN_STILL_LAND_MS))
      .map((k): OwnLink => ({ id: k.id, address: k.address, amount: k.amount, at: k.at, state: k.confirmed ? "waiting" : "unknown", taken: null, kept: k }));
    return [...fresh, ...found].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  }, [kept, listed]);

  // Settle the ones whose answer was lost: confirmed, or never happened.
  const unsure = kept.filter((k) => !k.confirmed).map((k) => k.address).join();
  useEffect(() => {
    if (!owner || !unsure) return;
    let stopped = false;
    const look = async () => {
      for (const k of parse(raw(owner)).filter((l) => !l.confirmed)) {
        const now = await outcome(k.digest, 1);
        if (stopped) return;
        if (now === "done") update(owner, k.address, { confirmed: true });
        else if (now === "failed") drop(owner, k.address);
      }
    };
    void look();
    const timer = setInterval(look, 8_000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [owner, unsure]);

  // A used-up link's secret opens nothing: don't keep it lying around.
  useEffect(() => {
    if (!owner) return;
    for (const l of links) if (l.kept?.url && (l.state === "claimed" || l.state === "returned")) update(owner, l.address, { url: null });
  }, [owner, links]);

  return {
    links,
    loading: query.isLoading,
    error: query.isError,
    refetch: query.refetch,
    /** there is older history to look through; null when there isn't, or this is as far as the list goes */
    lookFurther: query.data?.more && pages < MOST_PAGES ? () => setPages((n) => Math.min(n * 2, MOST_PAGES)) : null,
    looking: query.isFetching && query.isPlaceholderData,
  };
}
