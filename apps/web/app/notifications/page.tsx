"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSocialAccount } from "@/lib/account";
import { isNew, markSeen, readSeen } from "@/lib/notif-seen";
import { nameOf } from "@/lib/people";
import { previewOf } from "@/lib/post-text";
import { toneOf } from "@/lib/tones";
import { trpc } from "@/lib/trpc";
import { cn, timeAgo } from "@/lib/utils";
import { Nothing } from "@/components/feed";
import { PREVIEW } from "@/components/feed-ready";
import { Big, GLYPH, Glyph, Job, JobPage, JobSkeleton, JobStuck } from "@/components/job";
import { Face, FollowButton } from "@/components/people";
import { Sign } from "@/components/shopfront";
import { SignedOut } from "@/components/signed-out";

type Notif = Awaited<ReturnType<typeof trpc.notifications.query>>[number];

const SIGN = { follow: GLYPH.follow, like: GLYPH.drop, repost: GLYPH.repost, reply: GLYPH.reply, mention: GLYPH.at } as const satisfies Record<Notif["type"], string>;

function did(n: Notif): string {
  const what = n.targetIsReply ? "reply" : "post";
  return { follow: "followed you", like: `liked your ${what}`, repost: `reposted your ${what}`, reply: `replied to your ${what}`, mention: "mentioned you" }[n.type];
}

/** What people did about you: what is new since you last looked, large and in their colours, then the rest. */
export default function NotificationsPage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const address = useSocialAccount()?.address;
  if (mounted && !address)
    return (
      <SignedOut tone="activity" words={["What’s", "new"]} title="Notifications" note="The feed is a preview on Sui's test network. It never touches your money.">
        Open your wallet to see who followed you, liked your posts and answered them.
      </SignedOut>
    );
  return <JobPage href="/feed">{mounted && address ? <Open key={address} address={address} /> : <JobSkeleton tone="activity" title="Notifications" note={PREVIEW} />}</JobPage>;
}

function Open({ address }: { address: string }) {
  // As it was when the page was opened: looking at them doesn't move them down while they are being read.
  const [since] = useState(() => readSeen(address));
  const list = useQuery({ queryKey: ["notifications", address, 40], queryFn: () => trpc.notifications.query({ address, limit: 40 }), refetchInterval: 30_000 });
  useEffect(() => {
    if (list.data) markSeen(address, list.data);
  }, [address, list.data]);

  if (!list.data)
    return list.isError ? (
      <JobStuck tone="activity" title="Notifications" note={PREVIEW} onRetry={() => void list.refetch()}>
        Your notifications can&apos;t be loaded right now.
      </JobStuck>
    ) : (
      <JobSkeleton tone="activity" title="Notifications" note={PREVIEW} />
    );

  const fresh = list.data.filter((n) => isNew(n, since));
  const rest = list.data.filter((n) => !isNew(n, since));
  return (
    <Job
      tone="activity"
      title="Notifications"
      note={PREVIEW}
      list
      top={
        <>
          {fresh.length > 0 ? <Big text={String(fresh.length)} small=" new" max={300} /> : <Sign text={list.data.length > 0 ? "All caught up" : "Nothing yet"} tall={60} max={150} />}
          <p className="mt-3 max-w-[420px] text-[17px] font-medium leading-snug">Follows, likes, reposts, replies and mentions, as they come.</p>
        </>
      }
    >
      {list.data.length === 0 ? <Nothing title="No notifications yet.">When someone follows, likes or replies to you, it shows up here.</Nothing> : null}
      {fresh.length > 0 ? (
        <Part title="New">
          {fresh.map((n, i) => (
            <Row key={of(n)} n={n} fresh at={i} />
          ))}
        </Part>
      ) : null}
      {rest.length > 0 ? (
        <Part title={fresh.length > 0 ? "Earlier" : "What you've seen"}>
          {rest.map((n, i) => (
            <Row key={of(n)} n={n} at={i} />
          ))}
        </Part>
      ) : null}
    </Job>
  );
}

const of = (n: Notif) => `${n.type} ${n.actor.address} ${n.postId ?? ""}`;

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mb-7 last:mb-0">
    <h2 className="mb-3 text-[26px] font-black leading-none tracking-[-0.03em]">{title}</h2>
    <ul className="space-y-2">{children}</ul>
  </section>
);

/** One of them. All of it leads to the post it is about, or to the person. */
function Row({ n, fresh = false, at }: { n: Notif; fresh?: boolean; at: number }) {
  const name = nameOf({ displayName: n.actor.displayName ?? "", handle: n.actor.handle ?? "" }, n.actor.address);
  const href = n.postId ? `/p/${n.postId}` : n.actor.handle ? `/u/${n.actor.handle}` : null;
  const words = previewOf(n.preview);
  const says = (
    <>
      <b className="font-black">
        <bdi>{name}</bdi>
      </b>{" "}
      {did(n)}
    </>
  );
  return (
    <li
      className={cn("job-in relative flex items-center gap-3.5 rounded-[26px] py-3.5 pl-3.5 pr-4 transition-transform has-[>div>a:active]:scale-[0.985]", fresh ? "on-tint" : "bg-[color:var(--field)]")}
      style={{ animationDelay: `${Math.min(at, 7) * 40}ms`, ...(fresh ? { background: toneOf(n.actor.address) } : {}) }}
    >
      <span className="relative shrink-0 self-start">
        <Face address={n.actor.address} blob={n.actor.avatarBlobId} className="h-[52px] w-[52px]" />
        <span className="absolute -bottom-1 -right-1.5 grid h-7 w-7 place-items-center rounded-full bg-ink text-on-ink">
          <Glyph d={SIGN[n.type]} className="h-[15px] w-[15px]" width={2.6} />
        </span>
      </span>
      <div className="min-w-0 flex-1 text-[17px] leading-snug">
        {href ? (
          <Link href={href} className="[overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-[26px]">
            {says}
          </Link>
        ) : (
          <span className="[overflow-wrap:anywhere]">{says}</span>
        )}{" "}
        <span className="whitespace-nowrap text-[14.5px] font-medium text-ink-soft">{timeAgo(n.createdAtMs)}</span>
        {words ? <p dir="auto" className="mt-0.5 line-clamp-2 text-[15px] font-medium text-ink-soft [overflow-wrap:anywhere]">{words}</p> : null}
      </div>
      {n.type === "follow" && n.actor.handle ? (
        <span className="relative">
          <FollowButton target={n.actor.address} name={name} />
        </span>
      ) : null}
    </li>
  );
}
