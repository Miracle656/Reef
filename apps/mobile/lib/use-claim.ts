/**
 * What opening a money link does, without a look: read the link, watch the
 * money, work out where it should go, and move it there. The drawing is in
 * `app/c/[id].tsx`; the web's twin is apps/web/lib/use-claim.ts.
 *
 * Nothing moves on its own: money moves only after a tap that said so.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, claimLink, fetchWithin, wallet } from "@umbra/core";
import { useAuth } from "./auth";
import { LinkEmptyError, UnsureError, readTries, useClaim } from "./claim-link";
import { WALLET_API_URL, walletConfig } from "./config";
import { NotSignedError, problemText } from "./wallet-actions";

/** What ReeF's server says of a link: its public half only, and what the chain shows. */
interface LinkFacts {
  /** "waiting" has money in it; "unread" means the network couldn't be asked just now */
  state: claimLink.LinkState | "unread";
  parts: { symbol: string; decimals: number; amount: string }[];
  /** when it was emptied and into which wallet, if it was */
  taken: { at: number | null; who: string | null } | null;
}

/** What this phone remembers of a link it emptied, so opening the link again says so. */
interface Collected {
  to: string;
  amount: string;
  digest: string;
  at: number;
}
const COLLECTED = (address: string) => `reef.collected.${address.slice(2, 14)}`;
function readCollected(address: string): Collected | null {
  try {
    const v = JSON.parse(SecureStore.getItem(COLLECTED(address)) ?? "null") as Partial<Collected> | null;
    return v && typeof v.to === "string" && typeof v.amount === "string" && typeof v.digest === "string" && typeof v.at === "number" ? (v as Collected) : null;
  } catch {
    return null;
  }
}

export type ClaimView =
  /** the link is still being read */
  | { name: "opening" }
  /** the link itself is no good; `message` says what to do */
  | { name: "broken"; message: string }
  /** the money is there */
  | { name: "waiting" }
  /** the network can't be asked right now */
  | { name: "unread" }
  /** the address is empty and nothing says it ever held anything: perhaps still on its way */
  | { name: "nothing" }
  /** it was emptied: by the person looking (`byMe` is what they got, "" when that isn't known), by someone else, or by its sender */
  | { name: "gone"; how: "claimed" | "returned"; at: number | null; who: string | null; byMe: string | null }
  | { name: "claiming" }
  | { name: "done"; to: string; mine: boolean; amount: string; digest: string };

export interface ClaimFlow {
  view: ClaimView;
  /** the opened link; null until it is read, or when it is broken */
  link: claimLink.OpenedLink | null;
  look: claimLink.LinkLook;
  /** what waits, as a person says it: `$10.00 + 2 SUI` */
  amount: string | null;
  /** the wallet open on this phone, if any */
  mine: string | null;
  /** the wallet open here can take this money back: it is their own link */
  isMaker: boolean;
  /** what went wrong with the last try, in a sentence */
  error: string | null;
  claim: (to: string) => Promise<void>;
}

/**
 * `path` is the part of the web address after `/c/`: a link's public half, or
 * the short code that stands for it. `fragment` is what comes after the `#`:
 * the key, which never leaves this phone.
 */
export function useClaimFlow(path: string, fragment: string): ClaimFlow {
  const isShort = claimLink.isShortCode(path);
  const lookup = useQuery({
    queryKey: ["claim-short", path],
    enabled: isShort,
    staleTime: Infinity,
    retry: 1,
    refetchInterval: (q) => (q.state.data ? false : 4_000),
    queryFn: async (): Promise<{ id: string | null; words: string | null }> => {
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/claim/short?code=${encodeURIComponent(path)}`);
      if (res.status === 404) return { id: null, words: null };
      if (!res.ok) throw new Error("unread");
      return (await res.json()) as { id: string | null; words: string | null };
    },
  });
  const found = lookup.data;
  const id = isShort ? (found?.id ?? "") : path;
  const [link, setLink] = useState<claimLink.OpenedLink | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const [collected, setCollected] = useState<Collected | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Extract<ClaimView, { name: "done" }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const claimTo = useClaim();
  const me = useAuth().passkeyWallet?.address ?? null;
  const running = useRef(false);

  useEffect(() => {
    let stopped = false;
    void (async () => {
      try {
        let opened: claimLink.OpenedLink;
        if (isShort) {
          if (!found) return; // still being looked up
          // The code is a fingerprint of the public half: a wrong answer shows here.
          if (!found.id || (await claimLink.shortCode(found.id)) !== path) throw new claimLink.ClaimLinkError("damaged");
          opened = claimLink.openLink(found.id, fragment);
          opened = { ...opened, ...(await claimLink.unsealWords(opened.secret, found.id, found.words)) };
        } else opened = claimLink.openLink(path, fragment);
        if (stopped) return;
        setLink(opened);
        setBroken(null);
      } catch (e) {
        if (stopped) return;
        setLink(null);
        setBroken(e instanceof claimLink.ClaimLinkError ? e.message : "This link can't be opened. Ask for it again, and copy all of it.");
      }
    })();
    return () => {
      stopped = true;
    };
  }, [found, fragment, isShort, path]);

  /** The public half alone says how the card looks and where the money is, key or no key. */
  const publicHalf = useMemo(() => {
    try {
      const keys = claimLink.decodeLinkId(id);
      return { look: keys.look, address: claimLink.linkAddress(keys) };
    } catch {
      return null;
    }
  }, [id]);
  useEffect(() => {
    if (publicHalf) setCollected(readCollected(publicHalf.address));
  }, [publicHalf]);

  // ReeF's server is asked, and its answer shared for a few seconds, so a room full of people opening one
  // link doesn't each lean on the public node. Taking the money reads the node, right before it moves anything.
  const facts = useQuery({
    queryKey: ["claim-link", id],
    enabled: Boolean(publicHalf && !done),
    staleTime: 2_000,
    retry: 2,
    refetchInterval: (q) => (q.state.data && (q.state.data.state === "claimed" || q.state.data.state === "returned") ? 30_000 : 5_000),
    queryFn: async (): Promise<LinkFacts> => {
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/claim/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error("unread");
      return (await res.json()) as LinkFacts;
    },
  });
  const now = facts.data;

  const parts = useMemo<claimLink.LinkPart[]>(() => {
    const coins = walletConfig?.coins ?? [];
    return (now?.parts ?? []).flatMap((p) => {
      const coin = coins.find((c) => c.symbol === p.symbol);
      return coin ? [{ coin, amount: BigInt(p.amount) }] : [];
    });
  }, [now]);

  const { refetch } = facts;
  const claim = useCallback(
    async (to: string) => {
      if (!link || running.current) return;
      running.current = true;
      setBusy(true);
      setError(null);
      // What the screen says is inside, for the moment an old try turns out to have worked and only its digest is left.
      const expected = claimLink.moneyText(parts);
      try {
        const got = await claimTo(link, to);
        const amount = claimLink.moneyText(got.parts) || expected;
        await SecureStore.setItemAsync(COLLECTED(link.address), JSON.stringify({ to: got.to, amount, digest: got.digest, at: Date.now() } satisfies Collected)).catch(() => undefined);
        setDone({ name: "done", to: got.to, mine: me === wallet.parseRecipient(got.to), amount, digest: got.digest });
      } catch (e) {
        if (e instanceof LinkEmptyError) void refetch();
        setError(claimProblem(e));
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [link, claimTo, me, refetch, parts],
  );

  let view: ClaimView;
  if (done) view = done;
  else if (busy) view = { name: "claiming" };
  else if (now && (now.state === "claimed" || now.state === "returned")) {
    const who = now.taken?.who ?? null;
    // Mine if this phone saw it through, sent it and lost the answer, or if it went to the wallet open here.
    const tried = publicHalf && who ? readTries(publicHalf.address).find((t) => t.to === who) : undefined;
    const byMe = collected?.amount ?? tried?.amount ?? (who !== null && now.state === "claimed" && who === me ? "" : null);
    view = { name: "gone", how: now.state, at: now.taken?.at ?? null, who, byMe };
  } else if (broken) view = { name: "broken", message: broken };
  else if (!link || !now) view = { name: facts.isError || lookup.isError ? "unread" : "opening" };
  else if (parts.length > 0) view = { name: "waiting" };
  else view = { name: now.state === "unread" || facts.isError ? "unread" : "nothing" };

  return { view, link, look: publicHalf?.look ?? claimLink.PLAIN_LOOK, amount: parts.length > 0 ? claimLink.moneyText(parts) : null, mine: me, isMaker: Boolean(link && me === link.sender), error, claim };
}

/** Turn whatever stopped the money into a sentence, which says where the money is whenever that is known. */
export function claimProblem(e: unknown): string {
  if (e instanceof LinkEmptyError || e instanceof UnsureError || e instanceof NotSignedError || e instanceof wallet.WalletInputError || e instanceof claimLink.ClaimLinkError) return e.message;
  const raw = e instanceof Error ? e.message : String(e);
  if (/too many requests|resource.?exhausted/i.test(raw)) return "The network is busy. The money is still in the link. Try again in a moment.";
  if (wallet.isNoAnswer(e) || /network|unavailable/i.test(raw)) return "The network isn't answering right now. Try again in a moment.";
  // Dollars move for free, so a link never lacks "enough": if the network talks of gas or funds, it isn't running free transfers right now.
  if (/insufficient|not enough|gas/i.test(raw)) return "The network wouldn't move it just now. The money is still in the link. Try again in a few minutes.";
  if (/lock|equivocat|reserved|another transaction|not available for consumption/i.test(raw)) return "Someone else is opening this link right now. If the money is still here in a minute, try again.";
  const said = problemText(e, "transfer").replace(/ ?Nothing (?:was sent|moved)\.?/, "");
  return /still in the link/.test(said) ? said : `${said.replace(/\.?$/, ".")} The money is still in the link.`;
}
