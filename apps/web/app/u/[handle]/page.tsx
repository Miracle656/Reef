"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { Profile } from "@umbra/core";
import { useSocialAccount } from "@/lib/account";
import { SOCIAL_EXTRAS } from "@/lib/config";
import { nameOf, useProfileCalled } from "@/lib/people";
import { toneOf } from "@/lib/tones";
import { trpc } from "@/lib/trpc";
import { Big } from "@/components/big";
import { EditProfile } from "@/components/edit-profile";
import { Loading, LongWall, MOST, Nothing } from "@/components/feed";
import { PREVIEW } from "@/components/feed-ready";
import { GLYPH, Glyph, GoLink, Job, JobPage, JobSkeleton, JobStuck, Tabs } from "@/components/job";
import { CoinIcon } from "@/components/market-select";
import { Face, FollowButton } from "@/components/people";
import { RichText } from "@/components/rich-text";
import { Sign } from "@/components/shopfront";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui";

const count = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** Somebody's page: their name on their own colour, and what they posted, passed on and kept beside it. */
export default function ProfilePage() {
  // A handle is written in small letters, whatever the link has.
  const handle = decodeURIComponent(useParams<{ handle: string }>().handle).toLowerCase().replace(/^@/, "");
  const profile = useProfileCalled(handle);
  return (
    <JobPage href="/feed">
      {profile.data ? (
        <Person p={profile.data} />
      ) : profile.isPending ? (
        <JobSkeleton tone="plain" title="Profile" note={PREVIEW} />
      ) : profile.isError ? (
        <JobStuck tone="plain" title="Profile" note={PREVIEW} onRetry={() => void profile.refetch()}>
          This profile can&apos;t be loaded right now.
        </JobStuck>
      ) : (
        <JobStuck tone="plain" title="Profile" note={PREVIEW} body="A profile that was just made takes a few seconds to appear here." action={<GoLink href="/search">Find people</GoLink>}>
          Nobody is called @{handle}.
        </JobStuck>
      )}
    </JobPage>
  );
}

type Side = "posts" | "repost" | "bookmark";

function Person({ p }: { p: Profile }) {
  const mine = useSocialAccount()?.address === p.owner;
  const [side, setSide] = useState<Side>("posts");
  const name = nameOf(p, p.owner);
  return (
    <Job
      tone={toneOf(p.owner)}
      title="Profile"
      note={PREVIEW}
      list
      right={<ShareProfile p={p} name={name} />}
      top={
        <>
          <Face address={p.owner} blob={p.avatarBlobId} className="h-28 w-28 @3xl:h-36 @3xl:w-36" />
          <h2 className="mt-4 [overflow-wrap:anywhere]">
            <Sign text={name} tall={62} max={150} />
          </h2>
          <p className="mt-2 text-[20px] font-bold tracking-[-0.02em]">@{p.handle}</p>
          {p.bio ? (
            <p dir="auto" className="mt-3 max-w-[560px] whitespace-pre-wrap text-[18px] font-medium leading-snug [overflow-wrap:anywhere]">
              <RichText text={p.bio} />
            </p>
          ) : null}
          <dl className="mt-5 grid max-w-[420px] grid-cols-2 gap-5">
            <Count n={p.followersCount} label={p.followersCount === 1 ? "Follower" : "Followers"} />
            <Count n={p.followingCount} label="Following" />
          </dl>
          <div className="mt-6">
            {mine ? <EditProfile profile={p} /> : <FollowButton target={p.owner} name={name} size="lg" className="w-full md:w-auto md:min-w-[220px]" />}
          </div>
          <Coins owner={p.owner} />
        </>
      }
    >
      <Tabs<Side>
        label={`What ${name} did`}
        value={side}
        onChange={setSide}
        options={[
          { value: "posts", show: "Posts" },
          { value: "repost", show: "Reposts" },
          { value: "bookmark", show: "Bookmarks" },
        ]}
      />
      <div className="mt-3" key={side}>
        <Did p={p} side={side} name={name} mine={mine} />
      </div>
    </Job>
  );
}

const Count = ({ n, label }: { n: number; label: string }) => (
  <div className="flex flex-col-reverse">
    <dt className="text-[15px] font-bold">{label}</dt>
    <dd>
      <Big text={count.format(n)} max={76} />
    </dd>
  </div>
);

/** What stands under each side when there is nothing: for them, and for you. */
const EMPTY: Record<Side, (name: string) => { yours: [string, string]; theirs: string }> = {
  posts: (name) => ({ yours: ["No posts yet.", "What you post stands here too. Your replies stay under the posts they answer."], theirs: `${name} hasn't posted yet.` }),
  repost: (name) => ({ yours: ["No reposts yet.", "Pass on somebody's post and it shows up here."], theirs: `${name} hasn't passed anything on yet.` }),
  bookmark: (name) => ({ yours: ["No bookmarks yet.", "Keep a post to find it again here. Everybody can see what you keep."], theirs: `${name} hasn't kept anything yet.` }),
};

function Did({ p, side, name, mine }: { p: Profile; side: Side; name: string; mine: boolean }) {
  const posts = useQuery({
    queryKey: side === "posts" ? ["posts-by-author", p.owner] : ["reacted", side, p.owner],
    queryFn: () => (side === "posts" ? trpc.postsByAuthor.query({ address: p.owner, limit: MOST }) : trpc.reactedPosts.query({ address: p.owner, kind: side, limit: MOST })),
  });
  if (!posts.data)
    return posts.isError ? (
      <Nothing title="These can't be loaded right now.">
        <Button size="lg" className="mt-2" onClick={() => posts.refetch()}>
          Try again
        </Button>
      </Nothing>
    ) : (
      <Loading />
    );
  if (posts.data.length === 0) {
    const { yours, theirs } = EMPTY[side](name);
    return mine ? <Nothing title={yours[0]}>{yours[1]}</Nothing> : <Nothing title={theirs} />;
  }
  return (
    <>
      {mine && side === "bookmark" ? <p className="mb-3 px-1 text-[15px] font-medium text-ink-soft">Everybody can see what you keep here.</p> : null}
      <LongWall posts={posts.data} first={30} cut={`Only the newest ${MOST} are shown.`} />
    </>
  );
}

/** The phone's own way to share, or the link copied. The link's picture is their name on their colour (opengraph-image.tsx). */
function ShareProfile({ p, name }: { p: Profile; name: string }) {
  const share = async () => {
    const url = `${location.origin}/u/${p.handle}`;
    try {
      if (navigator.share) return await navigator.share({ title: `${name} on ReeF`, url });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Profile link copied ✓");
    } catch {
      toast("This browser won't let ReeF copy the link. Copy the page's address instead.");
    }
  };
  return (
    <button type="button" onClick={share} aria-label="Share this profile" className="grid h-11 w-11 place-items-center rounded-full bg-black/10 transition-transform active:scale-90">
      <Glyph d={GLYPH.share} />
    </button>
  );
}

/** Coins somebody made. They are traded on Trade, which is closed for now (lib/mode.ts: SOCIAL_EXTRAS). */
function Coins({ owner }: { owner: string }) {
  const coins = useQuery({ queryKey: ["creator-coins", owner], queryFn: () => trpc.creatorCoins.query({ owner }), enabled: SOCIAL_EXTRAS });
  return coins.data?.map((c) => (
    <Link key={c.coinType} href="/trade" className="mt-3 flex items-center gap-3 rounded-[22px] bg-black/10 p-3 text-[16px] font-bold">
      <CoinIcon symbol={c.symbol} size={36} />
      <span className="min-w-0 flex-1 truncate">
        ${c.symbol} <span className="font-medium">{c.name}</span>
      </span>
      Trade
    </Link>
  ));
}
