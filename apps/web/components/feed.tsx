"use client";

import { useRef, useState, type ReactNode } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { Post } from "@umbra/core";
import { useSocialAccount } from "@/lib/account";
import { trpc } from "@/lib/trpc";
import { useFeedReady } from "./feed-ready";
import { Wrong } from "./job";
import { PostCard } from "./post-card";
import { Bone } from "./skeleton";
import { Button, Spinner } from "./ui";

/** How many the feed's server sends at a time. */
const PAGE = 30;

/** The posts: everybody's, or those of the people you follow and your own. On a phone `between` is put in after the third. */
export function Feed({ scope = "all", between }: { scope?: "all" | "following"; between?: ReactNode }) {
  const me = useSocialAccount()?.address;
  const canPost = useFeedReady().data?.canPost !== false;
  const feed = useInfiniteQuery({
    queryKey: ["feed", scope, me],
    queryFn: ({ pageParam }) => trpc.feed.query({ address: me!, scope, limit: PAGE, ...(pageParam ? { beforeMs: pageParam } : {}) }),
    initialPageParam: 0,
    getNextPageParam: (page) => (page.length === PAGE ? page[page.length - 1]!.createdAtMs : undefined),
    enabled: Boolean(me),
    refetchInterval: 20_000,
  });
  const [older, setOlder] = useState(false);

  if (!me) return null;
  if (!feed.data)
    return feed.isError ? (
      <Nothing title="The feed can't be loaded right now.">
        <Button size="lg" className="mt-2" onClick={() => feed.refetch()}>
          Try again
        </Button>
      </Nothing>
    ) : (
      <Loading />
    );
  // Two pages can both hold a post when one is written in between.
  const posts = [...new Map(feed.data.pages.flat().map((p) => [p.id, p])).values()];
  return (
    <>
      {posts.length > 0 ? null : scope === "following" ? <Nothing title="Your feed is quiet.">Follow people to fill it up.</Nothing> : <Nothing title="Nothing on the reef yet.">{canPost ? "Be the first to post." : null}</Nothing>}
      {posts.length > 0 || between ? <Wall posts={posts} between={between} /> : null}
      {feed.hasNextPage ? (
        <>
          {feed.isFetchNextPageError || (older && feed.isPaused) ? <Wrong>Older posts can&apos;t be loaded right now. Check your connection and try again.</Wrong> : null}
          <Button
            size="lg"
            variant="outline"
            className="w-full"
            disabled={feed.isFetchingNextPage}
            onClick={() => {
              setOlder(true);
              void feed.fetchNextPage();
            }}
          >
            {feed.isFetchingNextPage ? <Spinner /> : null}
            Older posts
          </Button>
        </>
      ) : null}
    </>
  );
}

/** Posts, one under another. The first few come in one after the other. */
export function Wall({ posts, thread = false, between }: { posts: Post[]; thread?: boolean; between?: ReactNode }) {
  const items = posts.map((p, i) => (
    <li key={p.id} className="job-in" style={{ animationDelay: `${Math.min(i, 5) * 50}ms` }}>
      <PostCard post={p} thread={thread} />
    </li>
  ));
  // An item of its own: inside a post's it would be made anew whenever a post comes in above it, and a follow on its way from it would be lost.
  if (between)
    items.splice(
      3,
      0,
      <li key="between" className="job-in @3xl:hidden" style={{ animationDelay: "100ms" }}>
        {between}
      </li>,
    );
  return <ul className="space-y-3">{items}</ul>;
}

/** The most posts the feed's server sends for one list. */
export const MOST = 100;

/** A list that isn't asked for in pages: the first of it, and the rest when somebody wants it. `cut` says so when there is more than the server sends. */
export function LongWall({ posts, first, cut, thread }: { posts: Post[]; first: number; cut: ReactNode; thread?: boolean }) {
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const more = posts.length > first && !all;
  return (
    <div ref={box} className="space-y-3">
      <Wall posts={more ? posts.slice(0, first) : posts} thread={thread} />
      {more ? (
        <Button
          size="lg"
          variant="outline"
          className="w-full"
          onClick={() => {
            setAll(true);
            // The button goes, so the keyboard moves on to the first of the ones that came: to the name on it, because the face beside that isn't read out.
            setTimeout(() => box.current?.querySelector<HTMLElement>(`ul > li:nth-child(${first + 1}) a:not([aria-hidden])`)?.focus({ preventScroll: true }));
          }}
        >
          Show {posts.length - first} more
        </Button>
      ) : posts.length >= MOST ? (
        <p className="px-1 text-[15px] font-medium text-ink-soft">{cut}</p>
      ) : null}
    </div>
  );
}

/** A list with nothing in it: what it is waiting for, large. */
export const Nothing = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="rounded-[28px] bg-[color:var(--field)] px-5 py-7">
    <p className="text-[30px] font-black leading-[1.05] tracking-[-0.03em] [overflow-wrap:anywhere] [text-wrap:balance]">{title}</p>
    {children ? <div className="mt-2.5 text-[17px] font-medium leading-snug text-ink-soft">{children}</div> : null}
  </div>
);

/** Posts on their way. */
export const Loading = ({ rows = 3 }: { rows?: number }) => (
  <div role="status" aria-label="Loading" className="space-y-3">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="rounded-[28px] bg-[color:var(--field)] p-4 md:p-5">
        <div className="flex items-center gap-3">
          <Bone className="h-11 w-11 rounded-full" />
          <div>
            <Bone className="h-4 w-28 rounded-full" />
            <Bone className="mt-2 h-3 w-20 rounded-full" />
          </div>
        </div>
        <Bone className="mt-5 h-9 w-[88%] rounded-full" />
        <Bone className="mt-2.5 h-9 w-[56%] rounded-full" />
        <div className="mt-6 flex gap-1.5">
          <Bone className="h-11 w-14 rounded-full" />
          <Bone className="h-11 w-14 rounded-full" />
          <Bone className="h-11 w-14 rounded-full" />
        </div>
      </div>
    ))}
  </div>
);
