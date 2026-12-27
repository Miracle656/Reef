"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ButtonHTMLAttributes } from "react";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Post, ReactionMessage, SignedReaction } from "@umbra/core";
import { useSocialAccount } from "@/lib/account";
import { forgetReactionSession, useSignReaction } from "@/lib/gasless";
import { plainly } from "@/lib/people";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { QuoteSheet } from "./compose-modal";
import { GLYPH, Glyph } from "./glyph";
import { toast } from "./toaster";

type Kind = ReactionMessage["kind"];
type Actions = Awaited<ReturnType<typeof trpc.postActions.query>>;
/** One press: what it turns on or off, and what the passkey's helper key is signing for it. */
type Press = { kind: Kind; on: boolean; signed: Promise<SignedReaction> };

/** How each of the three is kept: whether it is on, and how many people have. */
const HELD = { like: ["liked", "likes"], repost: ["reposted", "reposts"], bookmark: ["bookmarked", "bookmarks"] } as const satisfies Record<Kind, readonly [keyof Actions, keyof Actions]>;
const turned = (was: Actions, { kind, on }: Pick<Press, "kind" | "on">): Actions => {
  const [is, many] = HELD[kind];
  return was[is] === on ? was : { ...was, [is]: on, [many]: Math.max(0, was[many] + (on ? 1 : -1)) };
};

const short = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
/** What a button is for, with how many have done it once that is known. */
const says = (what: string, n: number | undefined, one: string, more: string) => (n === undefined ? what : `${what}: ${n === 0 ? `no ${more} yet` : n === 1 ? `1 ${one}` : `${n.toLocaleString("en")} ${more}`}`);

const PILL = "inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-[15px] font-bold tabular-nums transition-[background-color,color,transform] active:scale-90";
const PALE = "bg-ink/10 text-ink hover:bg-ink/15";
const DARK = "bg-ink text-on-ink";

/** It is said once, the first time somebody keeps a post: most apps keep this list to yourself. */
let saidWhoSees = false;

/** One thing to do with a post: its sign, and how many have done it once anybody has. */
function Act({ d, on = false, count = 0, filled = false, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { d: string; on?: boolean; count?: number; /** its sign fills up when it is on */ filled?: boolean }) {
  return (
    <button type="button" className={cn(PILL, on ? DARK : PALE, className)} {...props}>
      <Sign d={d} full={filled && on} />
      {count > 0 ? <span>{short.format(count)}</span> : null}
    </button>
  );
}

const Sign = ({ d, full = false }: { d: string; full?: boolean }) => (
  // A new key when it fills: it pops.
  <svg key={String(full)} className={cn("h-5 w-5 shrink-0", full && "job-in")} viewBox="0 0 24 24" fill={full ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

/** What can be done with a post: answer it, pass it on, like it, keep it, send it to somebody. */
export function ActionBar({ post, name, here = false }: { post: Post; name: string; /** this is the post's own page */ here?: boolean }) {
  const me = useSocialAccount()?.address;
  const sign = useSignReaction();
  const qc = useQueryClient();
  const [passing, setPassing] = useState(false);
  const [quoting, setQuoting] = useState<boolean | null>(null);
  /** what was pressed before it was known how the post stands */
  const [early, setEarly] = useState<Partial<Record<Kind, boolean>>>({});
  const row = useRef<HTMLDivElement>(null);

  const key = ["post-actions", post.id, me];
  const state = useQuery({ queryKey: key, queryFn: () => trpc.postActions.query({ postId: post.id, viewer: me }) });

  // Every press counts at once, on every card of the same post: what is still on its way is laid over
  // what the server last said, so one that fails leaves nothing behind to be put right.
  const about = ["press", post.id, me];
  const pressed = useMutationState({ filters: { mutationKey: about, status: "pending" }, select: (m) => m.state.variables as Press });
  const d = state.data && pressed.reduce(turned, state.data);
  const isOn = (kind: Kind) => (d ? d[HELD[kind][0]] : (early[kind] ?? false));

  const press = useMutation({
    mutationKey: about,
    // Sent one after another: the server keeps whichever arrives last.
    scope: { id: about.join(" ") },
    mutationFn: async ({ signed }: Press) => {
      const { ok } = await trpc.addReaction.mutate(await signed);
      if (ok) return;
      forgetReactionSession(me!);
      throw new Error("The feed didn't take that. Try again.");
    },
    onSuccess: async (_, was) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<Actions>(key, (known) => known && turned(known, was));
      qc.invalidateQueries({ queryKey: ["reacted"] });
      if (was.kind !== "bookmark" || !was.on || saidWhoSees) return;
      saidWhoSees = true;
      // Somebody without a handle has no page yet.
      toast(qc.getQueryData(["profile-by-addr", me]) === null ? "Kept. Once you pick a name it is on your page, where everybody can see it ✓" : "Kept on your page, where everybody can see it ✓");
    },
    onError: (e, was) => {
      setEarly((all) => ({ ...all, [was.kind]: !was.on }));
      toast(plainly(e, "That didn't go through. Try again."));
    },
    // Counted afresh after the last one, and not waited for.
    onSettled: () => {
      if (qc.isMutating({ mutationKey: about }) === 1) void qc.invalidateQueries({ queryKey: ["post-actions", post.id] });
    },
  });

  /** Turn one the other way than its button shows. Until it is known how the post stands they all show off, so a press then means on: what somebody liked before stays liked. */
  const act = (kind: Kind) => {
    if (!me) return toast("Open your wallet first: it is your account here too.");
    const on = !isOn(kind);
    if (!d) setEarly((all) => ({ ...all, [kind]: on }));
    // The first one on this browser asks for the passkey once, and so from the press itself; after that they are silent.
    const signed = sign({ kind, postId: post.id, reactor: me, timestamp: Date.now(), value: on ? 1 : 0 });
    signed.catch(() => {}); // heard where it is sent
    press.mutate({ kind, on, signed });
  };

  const share = async () => {
    const url = `${location.origin}/p/${post.id}`;
    try {
      if (navigator.share) return await navigator.share({ url, title: `A post by ${name} on ReeF` });
    } catch (e) {
      // Closed by the person: that is an answer. Anything else, and the link is copied instead.
      if ((e as Error)?.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied ✓");
    } catch {
      toast("This browser won't let ReeF copy the link. Open the post and copy its address.");
    }
  };

  // The row turns over to ask how to pass it on. Its first answer has the keyboard, and Escape turns it back.
  // The keyboard goes back to Repost with it, or once the quote's pop-up has closed.
  const away = passing || quoting === true;
  const wasAway = useRef(false);
  useEffect(() => {
    const to = passing ? "[data-pass]" : wasAway.current && !away ? "[data-repost]" : null;
    if (to) row.current?.querySelector<HTMLElement>(to)?.focus({ preventScroll: true });
    wasAway.current = away;
  }, [passing, away]);

  return (
    <div ref={row} className="mt-4 flex items-center gap-1.5">
      {passing ? (
        <div role="group" aria-label="Pass this post on" className="job-in flex w-full items-center gap-1.5" onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setPassing(false))}>
          <button
            type="button"
            data-pass=""
            onClick={() => {
              setPassing(false);
              act("repost");
            }}
            className={cn(PILL, DARK, "flex-1 whitespace-nowrap")}
          >
            <Sign d={GLYPH.repost} /> {isOn("repost") ? "Undo repost" : "Repost"}
          </button>
          <button
            type="button"
            onClick={() => {
              setPassing(false);
              setQuoting(true);
            }}
            className={cn(PILL, DARK, "flex-1 whitespace-nowrap")}
          >
            <Sign d={GLYPH.pen} /> Quote
          </button>
          <Act d={GLYPH.close} aria-label="Never mind" onClick={() => setPassing(false)} />
        </div>
      ) : (
        <>
          {here ? null : (
            <Link href={`/p/${post.id}`} aria-label={says("Replies", d?.replyCount, "reply", "replies")} className={cn(PILL, PALE)}>
              <Glyph d={GLYPH.reply} className="h-5 w-5 shrink-0" width={2.3} />
              {d?.replyCount ? <span>{short.format(d.replyCount)}</span> : null}
            </Link>
          )}
          <Act d={GLYPH.repost} data-repost="" on={isOn("repost")} count={d?.reposts} aria-expanded={false} aria-label={says(isOn("repost") ? "You reposted this. Repost or quote" : "Repost or quote", d?.reposts, "repost", "reposts")} onClick={() => (me ? setPassing(true) : act("repost"))} />
          <Act d={GLYPH.drop} filled on={isOn("like")} count={d?.likes} aria-pressed={isOn("like")} aria-label={says("Like", d?.likes, "like", "likes")} onClick={() => act("like")} />
          <Act d={GLYPH.save} filled on={isOn("bookmark")} count={d?.bookmarks} aria-pressed={isOn("bookmark")} aria-label={says("Bookmark", d?.bookmarks, "bookmark", "bookmarks")} onClick={() => act("bookmark")} />
          <Act d={GLYPH.share} aria-label="Share" onClick={share} className="ml-auto" />
        </>
      )}
      {quoting === null ? null : <QuoteSheet post={post} open={quoting} onClose={() => setQuoting(false)} />}
    </div>
  );
}
