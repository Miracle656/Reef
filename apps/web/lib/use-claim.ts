"use client";

/**
 * What a claim link's page does, without a look: open the link, watch the
 * money, work out where it should go, and move it there. The drawing is in
 * `components/claim-page.tsx`.
 *
 * Nothing moves on its own. Link scanners and the built-in browsers of some
 * apps open pages nobody is looking at and run their scripts, so money moves
 * only after a tap that said so.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, claimLink, fetchWithin, wallet } from "@umbra/core";
import { LinkEmptyError, UnsureError, readTries, useClaim } from "./claim-link";
import { walletConfig } from "./config";
import { usePasskeyWallet } from "./passkey-wallet";
import type { LinkFacts } from "./server/claim-link";
import { sendErrorMessage } from "./wallet";

/** What this browser remembers of a link it emptied, so opening the link again says so. */
interface Collected {
  to: string;
  amount: string;
  digest: string;
  at: number;
}
const COLLECTED = (address: string) => `reef:collected:${address}`;
function readCollected(address: string): Collected | null {
  try {
    const v = JSON.parse(localStorage.getItem(COLLECTED(address)) ?? "null") as Partial<Collected> | null;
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
  parts: claimLink.LinkPart[];
  /** the wallet signed in here, if any */
  mine: string | null;
  /** the wallet signed in here can take this money back: it is their own link */
  isMaker: boolean;
  /** what went wrong with the last try, in a sentence */
  error: string | null;
  claim: (to: string) => Promise<void>;
  clearError: () => void;
}

/** What a short code stands for: the public half (null when no link has the code) and the locked name and note. */
export interface ShortLink {
  id: string | null;
  words: string | null;
}

/**
 * `path` is the part of the web address after `/c/`: a link's public half, or
 * the short code that stands for it. `short` is what the server found for a
 * code; null when it couldn't look, and then this keeps asking.
 */
export function useClaimFlow(path: string, short: ShortLink | null, first: LinkFacts | null): ClaimFlow {
  const isShort = claimLink.isShortCode(path);
  const lookup = useQuery({
    queryKey: ["claim-short", path],
    enabled: isShort,
    initialData: short ?? undefined,
    staleTime: Infinity,
    retry: 1,
    refetchInterval: (q) => (q.state.data ? false : 4_000),
    queryFn: async (): Promise<ShortLink> => {
      const res = await fetchWithin(ANSWER_MS, `/api/claim/short?code=${path}`);
      if (res.status === 404) return { id: null, words: null };
      if (!res.ok) throw new Error("unread");
      return (await res.json()) as ShortLink;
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
  const me = usePasskeyWallet();
  const running = useRef(false);

  // The key is in the address bar, which only the browser can read. Read it again if the person pastes a fuller link.
  useEffect(() => {
    let stopped = false;
    const read = async () => {
      try {
        const halves = claimLink.linkFromText(window.location.href);
        if (!halves) throw new claimLink.ClaimLinkError("damaged");
        let opened: claimLink.OpenedLink;
        if (claimLink.isShortCode(halves.id)) {
          if (!found) return; // still being looked up
          // The code is a fingerprint of the public half: a wrong answer shows here.
          if (!found.id || (await claimLink.shortCode(found.id)) !== halves.id) throw new claimLink.ClaimLinkError("damaged");
          opened = claimLink.openLink(found.id, halves.fragment);
          opened = { ...opened, ...(await claimLink.unsealWords(opened.secret, found.id, found.words)) };
        } else opened = claimLink.openLink(halves.id, halves.fragment);
        if (stopped) return;
        setLink(opened);
        setBroken(null);
      } catch (e) {
        if (stopped) return;
        setLink(null);
        setBroken(e instanceof claimLink.ClaimLinkError ? e.message : "This link can't be opened. Ask for it again, and copy all of it.");
      }
    };
    void read();
    window.addEventListener("hashchange", read);
    return () => {
      stopped = true;
      window.removeEventListener("hashchange", read);
    };
  }, [found]);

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
  // link doesn't each lean on the public node. The claim itself reads the node, right before it moves anything.
  const facts = useQuery({
    queryKey: ["claim-link", id],
    enabled: Boolean(publicHalf && !done),
    initialData: first ?? undefined,
    staleTime: 2_000,
    retry: 2,
    refetchInterval: (q) => (q.state.data && (q.state.data.state === "claimed" || q.state.data.state === "returned") ? 30_000 : 5_000),
    queryFn: async (): Promise<LinkFacts> => {
      const res = await fetchWithin(ANSWER_MS, `/api/claim/${id}`);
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

  const claim = useCallback(
    async (to: string) => {
      if (!link || running.current) return;
      running.current = true;
      setBusy(true);
      setError(null);
      // What the page says is inside, for the moment an old try turns out to have worked and only its digest is left.
      const expected = claimLink.moneyText(parts);
      try {
        const got = await claimTo(link, to);
        const amount = claimLink.moneyText(got.parts) || expected;
        try {
          localStorage.setItem(COLLECTED(link.address), JSON.stringify({ to: got.to, amount, digest: got.digest, at: Date.now() } satisfies Collected));
        } catch {
          /* not remembered: the chain still knows */
        }
        // The key opens nothing any more: don't leave it in the address bar, the history or a screenshot.
        window.history.replaceState(window.history.state, "", window.location.pathname);
        setDone({ name: "done", to: got.to, mine: me?.address === wallet.parseRecipient(got.to), amount, digest: got.digest });
      } catch (e) {
        if (e instanceof LinkEmptyError) void facts.refetch();
        setError(claimErrorMessage(e));
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [link, claimTo, me, facts, parts],
  );

  let view: ClaimView;
  if (done) view = done;
  else if (busy) view = { name: "claiming" };
  else if (now && (now.state === "claimed" || now.state === "returned")) {
    const who = now.taken?.who ?? null;
    // Mine if this browser saw it through, sent it and lost the answer, or if it went to the wallet open here.
    const tried = publicHalf && who ? readTries(publicHalf.address).find((t) => t.to === who) : undefined;
    const byMe = collected?.amount ?? tried?.amount ?? (who !== null && now.state === "claimed" && who === me?.address ? "" : null);
    view = { name: "gone", how: now.state, at: now.taken?.at ?? null, who, byMe };
  } else if (broken) view = { name: "broken", message: broken };
  else if (!link || !now) view = { name: facts.isError || lookup.isError ? "unread" : "opening" };
  else if (parts.length > 0) view = { name: "waiting" };
  else view = { name: now.state === "unread" || facts.isError ? "unread" : "nothing" };

  return {
    view,
    link,
    look: publicHalf?.look ?? claimLink.PLAIN_LOOK,
    amount: parts.length > 0 ? claimLink.moneyText(parts) : null,
    parts,
    mine: me?.address ?? null,
    isMaker: Boolean(link && me && me.address === link.sender),
    error,
    claim,
    clearError: () => setError(null),
  };
}

/** Turn whatever stopped a claim into a sentence, which says where the money is whenever that is known. */
export function claimErrorMessage(e: unknown): string {
  if (e instanceof LinkEmptyError || e instanceof UnsureError || e instanceof wallet.WalletInputError || e instanceof claimLink.ClaimLinkError) return e.message;
  const raw = e instanceof Error ? e.message : String(e);
  if (/too many requests|resource.?exhausted/i.test(raw)) return "The network is busy. The money is still in the link. Try again in a moment.";
  if (wallet.isNoAnswer(e) || /network|unavailable/i.test(raw)) return "The network isn't answering right now. Try again in a moment.";
  // Dollars move for free, so a link never lacks "enough": if the network talks of gas or funds, it isn't running free transfers right now.
  if (/insufficient|not enough|gas/i.test(raw)) return "The network wouldn't move it just now. The money is still in the link. Try again in a few minutes.";
  if (/lock|equivocat|reserved|another transaction|not available for consumption/i.test(raw)) return "Someone else is opening this link right now. If the money is still here in a minute, try again.";
  const said = sendErrorMessage(e).replace(/ ?Nothing was sent\.?/, "");
  return /still in the link/.test(said) ? said : `${said.replace(/\.?$/, ".")} The money is still in the link.`;
}
