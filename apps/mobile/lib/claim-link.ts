/**
 * Money links on the phone: making one, opening one, taking one back, and the
 * copies this phone keeps. The rules are `claimLink` in `@umbra/core`, and the
 * web wallet does the same (apps/web/lib/claim-link.ts): a link made on one
 * opens on the other.
 *
 * No ReeF server takes part in moving the money. One keeps the public half of a
 * link so its web address can be short, and none is ever told a link's secret:
 * that is in the part of the address after `#` and, for links made here, in
 * this phone's secure store until the link is used up.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { TransactionDataBuilder } from "@mysten/sui/transactions";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { claimLink, wallet } from "@umbra/core";
import { useAuth } from "./auth";
import { WALLET_API_URL, walletConfig } from "./config";
import { changeLinks, dropLink, keptNow, updateLink, useKeptLinks, type KeptLink } from "./kept-links";
import { passkeyMessage, walletPasskeyProvider } from "./passkey";
import { NotSignedError, signAndRun } from "./wallet-actions";
import { walletClient } from "./wallet-client";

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
export class UnsureError extends Error {}

export function useMakeLink() {
  const { passkeyWallet } = useAuth();
  const qc = useQueryClient();

  /** Build the link and try it out. Nothing is signed and nothing moves. */
  const prepare = useCallback(
    async (asked: claimLink.LinkPart[], look: claimLink.LinkLook, typed: claimLink.LinkWords): Promise<PreparedLink> => {
      if (!walletClient || !walletConfig) throw new Error("The wallet isn't part of this build.");
      if (!passkeyWallet) throw new Error("Open your wallet with its passkey to make a link.");
      const sender = passkeyWallet.address;
      const words = claimLink.checkWords(typed);
      const balances = await wallet.getWalletBalances(walletClient, sender, walletConfig.coins);
      claimLink.checkParts(asked, balances);
      // A free transfer may not leave a fraction of a cent behind: it goes into the link too.
      const parts = claimLink.withCrumbs(asked, balances);
      const secret = claimLink.newLinkSecret();
      const keys: claimLink.LinkKeys = { linkKey: claimLink.linkKeypair(secret).getPublicKey().toRawBytes(), senderKey: claimLink.senderKeyOf(passkeyWallet) };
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
      const url = claimLink.claimUrl(WALLET_API_URL, { secret, senderKey: keys.senderKey, look, words });
      // Read our own link back before any money goes to it.
      const id = claimLink.encodeLinkId(keys, look);
      const address = claimLink.linkAddress(keys);
      if (claimLink.openLink(id, fragmentOf(url)).address !== address) throw new Error("The link couldn't be made. Nothing was sent.");
      return { sender, address, id, url, parts, look, words, bytes, gasless, fee: fee > 0n ? fee : 0n };
    },
    [passkeyWallet],
  );

  /** Sign exactly what was prepared (one prompt) and put the money in. */
  const make = useCallback(
    async (p: PreparedLink): Promise<{ digest: string }> => {
      if (!passkeyWallet || passkeyWallet.address !== p.sender) throw new Error("Open your wallet with its passkey to make a link.");
      const digest = TransactionDataBuilder.getDigestFromBytes(p.bytes);
      // In the store before the money moves, so an app closed at the wrong moment can't lose the link.
      const link: KeptLink = { id: p.id, address: p.address, url: p.url, card: p.look.card, surprise: p.look.surprise, ...p.words, amount: claimLink.moneyText(p.parts), digest, confirmed: false, at: Date.now() };
      await changeLinks(p.sender, (all) => [link, ...all.filter((l) => l.address !== p.address)]);
      const went = () => {
        void updateLink(p.sender, p.address, { confirmed: true });
        void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
        void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
        void qc.invalidateQueries({ queryKey: ["claim-links"] });
        return { digest };
      };
      try {
        await signAndRun(passkeyWallet, p.bytes, "send", "The network turned this link down. Nothing was sent.");
        return went();
      } catch (e) {
        // The prompt was closed: nothing was signed, so nothing can arrive.
        if (e instanceof NotSignedError) {
          await dropLink(p.sender, p.address);
          throw e;
        }
        // Signed and perhaps sent. A weak connection can lose the answer to a transfer that worked: ask what became of it.
        const settled = await outcome(digest, 8);
        if (settled === "done") return went();
        if (settled === "failed") {
          await dropLink(p.sender, p.address);
          throw e;
        }
        throw new UnsureError("The network's answer got lost, so we can't tell yet if the money went in. It shows here in a minute. Look before you make another.");
      }
    },
    [passkeyWallet, qc],
  );

  return { prepare, make, canSign: passkeyWallet !== null };
}

/** The part of a link's web address that holds its secret. */
const fragmentOf = (url: string) => claimLink.linkFromText(url)?.fragment ?? "";

/** Links being shortened right now, by address: two screens may ask at once. */
const shortening = new Map<string, Promise<string>>();

/**
 * The short web address of a link that has money in it, and from then on the
 * one this phone keeps. The long one always works, so whatever goes wrong the
 * answer is simply the address it was given.
 */
export function shorten(owner: string, link: { id: string; address: string; url: string }): Promise<string> {
  const running = shortening.get(link.address);
  if (running) return running;
  const work = askForShort(link)
    .catch(() => link.url)
    .then(async (url) => {
      // Only where it is still the one kept: the link may have been used up meanwhile.
      if (url !== link.url) await changeLinks(owner, (all) => (all.some((l) => l.address === link.address && l.url === link.url) ? all.map((l) => (l.address === link.address ? { ...l, url } : l)) : all));
      return url;
    })
    .finally(() => shortening.delete(link.address));
  shortening.set(link.address, work);
  return work;
}

async function askForShort({ id, url }: { id: string; url: string }): Promise<string> {
  if (claimLink.isShortCode(claimLink.linkFromText(url)?.id ?? "")) return url;
  const { secret, from, note } = claimLink.openLink(id, fragmentOf(url));
  const [code, words] = await Promise.all([claimLink.shortCode(id), claimLink.sealWords(secret, id, { from, note })]);
  const until = Date.now() + 8_000;
  while (Date.now() < until) {
    const res = await fetch(`${WALLET_API_URL}/api/claim/short`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, words }), signal: AbortSignal.timeout(6_000) });
    if (res.ok) {
      const row = (await res.json()) as { code: string; words: string | null };
      // The first row for a code stays. If somebody else wrote it, their words aren't ours: keep the long link.
      const said = await claimLink.unsealWords(secret, id, row.words);
      return row.code === code && said.from === from && said.note === note ? claimLink.shortUrl(WALLET_API_URL, code, secret) : url;
    }
    // 409: our server's node hasn't seen the money yet.
    if (res.status !== 409) return url;
    await pause(900);
  }
  return url;
}

// ---- emptying one: opening, and taking back ---------------------------------------------

/** The money isn't there any more. */
export class LinkEmptyError extends Error {
  constructor() {
    super("The money in this link is gone: it was collected, or the sender took it back.");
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
 * Every try at emptying a link that was really sent from this phone, noted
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
const TRIES = (address: string) => `reef.tries.${normalizeSuiAddress(address).slice(2, 14)}`;
const triesHere = new Map<string, Try[]>();

export function readTries(address: string): Try[] {
  const here = triesHere.get(address);
  if (here) return here;
  let found: Try[] = [];
  try {
    const v = JSON.parse(SecureStore.getItem(TRIES(address)) ?? "null") as unknown;
    if (Array.isArray(v)) found = v.filter((t): t is Try => Boolean(t) && typeof t.digest === "string" && typeof t.to === "string" && typeof t.amount === "string" && typeof t.at === "number");
  } catch {
    /* none that can be read */
  }
  triesHere.set(address, found);
  return found;
}
async function noteTry(address: string, t: Try) {
  const all = [t, ...readTries(address)].slice(0, 8);
  triesHere.set(address, all);
  await SecureStore.setItemAsync(TRIES(address), JSON.stringify(all)).catch(() => undefined);
}
function forgetTries(address: string) {
  triesHere.set(address, []);
  void SecureStore.deleteItemAsync(TRIES(address)).catch(() => undefined);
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
 * `first` is a transaction built beforehand, for the passkey to sign; with it
 * there is one try. Otherwise the address is read and the move built right
 * before it is sent, and once more if someone changed the balance in between.
 */
async function empty(address: string, recipient: string, sign: (bytes: Uint8Array) => Promise<string>, first?: ReadyToEmpty): Promise<Emptied> {
  if (!walletClient || !walletConfig) throw new Error("The wallet isn't part of this build.");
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
    await noteTry(address, { digest, to: recipient, amount: claimLink.moneyText(ready.money.parts), at: Date.now() });
    try {
      const res = await walletClient.core.executeTransaction({ transaction: ready.bytes, signatures: [signature], include: { effects: true, balanceChanges: true } });
      if (res.$kind === "Transaction" && res.Transaction.effects?.status.success) {
        await walletClient.core.waitForTransaction({ digest }).catch(() => undefined);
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
  if (!left && readTries(address).length > 0) throw new UnsureError("The network's answer got lost, so we can't tell yet if it went through. This screen keeps checking.");
  throw last instanceof Error ? last : new Error("That didn't go through. The money is still in the link. Try again.");
}

/** Move a link's money into `recipient`. No prompt: whoever holds the link may take it. */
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
  /** the whole link, when this phone still has it */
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
 * link's secret still kept here there is no prompt; without it (made on
 * another device, or before signing out) the passkey signs.
 */
export function useTakeBack() {
  const { passkeyWallet } = useAuth();
  const qc = useQueryClient();
  const prepare = useCallback(async (owner: string, link: LinkToTakeBack): Promise<ReadyToTakeBack> => {
    if (!walletClient || !walletConfig) throw new Error("The wallet isn't part of this build.");
    return { link, owner: normalizeSuiAddress(owner), ready: link.url ? null : await buildEmptying(link.address, owner) };
  }, []);
  const take = useCallback(
    async ({ link, owner, ready }: ReadyToTakeBack): Promise<Emptied> => {
      if (!passkeyWallet || passkeyWallet.address !== owner) throw new Error("Open your wallet with its passkey first.");
      const keys = claimLink.decodeLinkId(link.id);
      const held = link.url ? claimLink.openLink(link.id, fragmentOf(link.url)) : null;
      const byPasskey = async (bytes: Uint8Array) => {
        try {
          return await claimLink.signWithSenderPasskey(passkeyWallet, walletPasskeyProvider(), keys, bytes);
        } catch (e) {
          throw new NotSignedError(passkeyMessage(e, "send"));
        }
      };
      const done = held ? await empty(link.address, owner, (bytes) => claimLink.signWithLink(held, bytes)) : await empty(link.address, owner, byPasskey, ready ?? undefined);
      void updateLink(owner, link.address, { url: null });
      for (const key of ["wallet-balances", "wallet-activity", "claim-links"]) void qc.invalidateQueries({ queryKey: [key] });
      return done;
    },
    [passkeyWallet, qc],
  );
  return { prepare, take };
}

// ---- the list of a wallet's own links --------------------------------------------------------

/** One link as `/api/claim/links` describes it. */
interface ListedLink {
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
  /** this phone's copy, when it made the link: the look, the words and the web address to share again */
  kept: KeptLink | null;
}

/** How long a signed transaction can still land: the network takes it until the end of the next epoch, about two days. */
const CAN_STILL_LAND_MS = 48 * 60 * 60_000;
/** How far back the list looks at first, in pages of 50 transactions, and at most. */
const PAGES = 4;
const MOST_PAGES = 20;

/**
 * Every link the wallet made, newest first: found on the chain, so it is the
 * same list on every device, with this phone's own copies added.
 */
export function useOwnLinks(owner: string | null) {
  const mine = useKeptLinks(owner);
  const [pages, setPages] = useState(PAGES);
  const query = useQuery({
    queryKey: ["claim-links", owner, pages],
    enabled: Boolean(walletConfig && owner),
    staleTime: 10_000,
    refetchInterval: 20_000,
    placeholderData: (previous: { links: ListedLink[]; more: boolean } | undefined) => previous,
    queryFn: async (): Promise<{ links: ListedLink[]; more: boolean }> => {
      const res = await fetch(`${WALLET_API_URL}/api/claim/links?owner=${owner}&pages=${pages}`);
      if (!res.ok) throw new Error("Your links can't be read right now.");
      return (await res.json()) as { links: ListedLink[]; more: boolean };
    },
  });

  const listed = query.data?.links;
  const links = useMemo<OwnLink[]>(() => {
    const copies = new Map(mine.map((k) => [k.address, k]));
    const found = (listed ?? []).map((l): OwnLink => ({ ...l, amount: l.amount || copies.get(l.address)?.amount || "", kept: copies.get(l.address) ?? null }));
    const seen = new Set(found.map((l) => l.address));
    // Just made: here before the history service has it. Unconfirmed ones say "checking" until the network settles them.
    const fresh = mine
      .filter((k) => !seen.has(k.address) && (k.confirmed || Date.now() - k.at < CAN_STILL_LAND_MS))
      .map((k): OwnLink => ({ id: k.id, address: k.address, amount: k.amount, at: k.at, state: k.confirmed ? "waiting" : "unknown", taken: null, kept: k }));
    return [...fresh, ...found].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  }, [mine, listed]);

  // Settle the ones whose answer was lost: confirmed, or never happened.
  const unsure = mine.filter((k) => !k.confirmed).map((k) => k.address).join();
  useEffect(() => {
    if (!owner || !unsure) return;
    let stopped = false;
    const look = async () => {
      for (const k of keptNow(owner).filter((l) => !l.confirmed)) {
        const now = await outcome(k.digest, 1);
        if (stopped) return;
        if (now === "done") void updateLink(owner, k.address, { confirmed: true });
        else if (now === "failed") void dropLink(owner, k.address);
      }
    };
    void look();
    const timer = setInterval(() => void look(), 8_000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [owner, unsure]);

  // A used-up link's secret opens nothing: don't keep it lying around.
  useEffect(() => {
    if (!owner) return;
    for (const l of links) if (l.kept?.url && (l.state === "claimed" || l.state === "returned")) void updateLink(owner, l.address, { url: null });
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
