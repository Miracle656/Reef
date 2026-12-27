import { useState } from "react";
import { Platform, Share, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Post, Profile } from "@umbra/core";
import { toneOf } from "@umbra/ui/tones";
import { useAuth } from "@/lib/auth";
import { SOCIAL_EXTRAS, WALLET_API_URL } from "@/lib/config";
import { nameOf, useProfileCalled } from "@/lib/people";
import { trpc } from "@/lib/trpc";
import { EditProfile } from "@/components/edit-profile";
import { Face } from "@/components/face";
import { PREVIEW } from "@/components/feed-ready";
import { Big, Bone, CoinIcon, Job, JobStuck, Main, Quiet, Round, StepIn, T, Tabs, Tap, useGround, useRoom } from "@/components/kit";
import { Nothing, PostsComing } from "@/components/nothing";
import { FollowButton } from "@/components/people";
import { PostCard } from "@/components/post-card";
import { RichText } from "@/components/rich-text";
import { Sign } from "@/components/shopfront";
import { WalletNav } from "@/components/wallet-nav";

/** As many as the feed's server gives in one go. */
const MOST = 100;
/** Drawn at first, and with every "more". */
const AT_A_TIME = 15;

/** Somebody's page: their name on their own colour, and what they posted, passed on and kept under it. */
export default function PersonPage() {
  const router = useRouter();
  // A handle is written in small letters, whatever the link has.
  const handle = String(useLocalSearchParams<{ handle: string }>().handle ?? "").toLowerCase().replace(/^@/, "");
  const profile = useProfileCalled(handle);
  if (profile.data) return <Person p={profile.data} reload={profile.refetch} />;
  if (profile.isPending) return <Coming />;
  if (profile.isError)
    return (
      <JobStuck tone="plain" title="Profile" note={PREVIEW} onRetry={() => void profile.refetch()}>
        This profile can&apos;t be loaded right now.
      </JobStuck>
    );
  return (
    <JobStuck tone="plain" title="Profile" note={PREVIEW} body="A profile that was just made takes a few seconds to appear here." action={<Main label="Find people" onPress={() => router.replace("/search" as never)} />}>
      {`Nobody is called @${handle}.`}
    </JobStuck>
  );
}

const Coming = () => (
  <Job
    tone="plain"
    title="Profile"
    note={PREVIEW}
    step="loading"
    nav={<WalletNav />}
    top={
      <View accessibilityLabel="Loading">
        <Bone width={112} height={112} radius={56} />
        <Bone width="78%" height={84} radius={28} style={{ marginTop: 20 }} />
        <Bone width={120} height={20} radius={10} style={{ marginTop: 16 }} />
        <View style={{ flexDirection: "row", gap: 28, marginTop: 26 }}>
          <Bone width={96} height={70} radius={22} />
          <Bone width={96} height={70} radius={22} />
        </View>
        <Bone width="100%" height={54} radius={27} style={{ marginTop: 26 }} />
      </View>
    }
  >
    <Bone width="100%" height={52} radius={26} style={{ marginBottom: 14 }} />
    <PostsComing />
  </Job>
);

type Side = "posts" | "repost" | "bookmark";

function Person({ p, reload }: { p: Profile; reload: () => Promise<unknown> }) {
  const qc = useQueryClient();
  const mine = useAuth().address === p.owner;
  const [side, setSide] = useState<Side>("posts");
  const [pulled, setPulled] = useState(false);
  const name = nameOf(p, p.owner);
  // The link's picture is their name on their colour (the web's app/u/[handle]/opengraph-image.tsx).
  const url = `${WALLET_API_URL}/u/${p.handle}`;
  return (
    <Job
      tone={toneOf(p.owner)}
      title="Profile"
      note={PREVIEW}
      nav={<WalletNav />}
      right={<Round icon="share" label="Share this profile" onPress={() => void Share.share(Platform.OS === "ios" ? { url } : { message: url, title: `${name} on ReeF` }).catch(() => undefined)} />}
      refreshing={pulled}
      onRefresh={() => {
        setPulled(true);
        void Promise.all([reload(), qc.invalidateQueries({ queryKey: keyOf(side, p.owner) })]).finally(() => setPulled(false));
      }}
      top={
        <>
          <Face address={p.owner} blob={p.avatarBlobId} size={112} />
          <View style={{ marginTop: 16 }}>
            <Sign text={name} tall={62} max={150} />
          </View>
          <T w="bold" size={20} track={-0.02} style={{ marginTop: 8 }}>
            @{p.handle}
          </T>
          {p.bio ? (
            <T size={18} lh={1.35} style={{ marginTop: 12 }}>
              <RichText text={p.bio} size={18} />
            </T>
          ) : null}
          <View style={{ flexDirection: "row", gap: 20, marginTop: 20, marginBottom: 24 }}>
            <Count n={p.followersCount} label={p.followersCount === 1 ? "Follower" : "Followers"} />
            <Count n={p.followingCount} label="Following" />
          </View>
          {mine ? <EditProfile profile={p} /> : <FollowButton target={p.owner} name={name} large wide />}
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
      <StepIn id={side} style={{ marginTop: 14 }}>
        <Did p={p} side={side} name={name} mine={mine} />
      </StepIn>
    </Job>
  );
}

/** 12,345 as "12.3K". */
const short = (n: number) => (n < 1000 ? String(n) : n < 1_000_000 ? `${Math.floor(n / 100) / 10}K` : `${Math.floor(n / 100_000) / 10}M`);

function Count({ n, label }: { n: number; label: string }) {
  const each = (useRoom() - 20) / 2;
  return (
    <View accessible accessibilityLabel={`${n} ${label}`} style={{ width: each }}>
      <Big text={short(n)} max={76} room={each} />
      <T w="bold" size={15}>
        {label}
      </T>
    </View>
  );
}

/** What stands under each side when there is nothing: for them, and for you. */
const EMPTY: Record<Side, (name: string) => { yours: [string, string]; theirs: string }> = {
  posts: (name) => ({ yours: ["No posts yet.", "What you post stands here too. Your replies stay under the posts they answer."], theirs: `${name} hasn't posted yet.` }),
  repost: (name) => ({ yours: ["No reposts yet.", "Pass on somebody's post and it shows up here."], theirs: `${name} hasn't passed anything on yet.` }),
  bookmark: (name) => ({ yours: ["No bookmarks yet.", "Keep a post to find it again here. Everybody can see what you keep."], theirs: `${name} hasn't kept anything yet.` }),
};

const keyOf = (side: Side, owner: string) => (side === "posts" ? ["posts-by-author", owner] : ["reacted", side, owner]);

function Did({ p, side, name, mine }: { p: Profile; side: Side; name: string; mine: boolean }) {
  const router = useRouter();
  const posts = useQuery({
    queryKey: keyOf(side, p.owner),
    queryFn: () => (side === "posts" ? trpc.postsByAuthor.query({ address: p.owner, limit: MOST }) : trpc.reactedPosts.query({ address: p.owner, kind: side, limit: MOST })),
  });
  if (!posts.data)
    return posts.isError ? <Nothing title="These can't be loaded right now." action={<Main label={posts.isFetching ? "Trying…" : "Try again"} busy={posts.isFetching} onPress={() => void posts.refetch()} />} /> : <PostsComing />;
  if (posts.data.length === 0) {
    const { yours, theirs } = EMPTY[side](name);
    if (!mine) return <Nothing title={theirs} />;
    return (
      <Nothing title={yours[0]} action={side === "posts" ? <Main label="Say something" onPress={() => router.push("/compose" as never)} /> : <Main label="See the feed" onPress={() => router.dismissTo("/feed" as never)} />}>
        {yours[1]}
      </Nothing>
    );
  }
  return (
    <>
      {mine && side === "bookmark" ? (
        <T size={15} color="soft" style={{ marginBottom: 12 }}>
          Everybody can see what you keep here.
        </T>
      ) : null}
      <Wall posts={posts.data} />
    </>
  );
}

/** A long list of posts, a part of it at a time: a phone draws all hundred of them slowly. */
function Wall({ posts }: { posts: Post[] }) {
  const [shown, setShown] = useState(AT_A_TIME);
  const more = Math.min(AT_A_TIME, posts.length - shown);
  return (
    <View style={{ gap: 12 }}>
      {posts.slice(0, shown).map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
      {more > 0 ? <Quiet label={`Show ${more} more`} onPress={() => setShown((n) => n + AT_A_TIME)} /> : null}
      {more <= 0 && posts.length >= MOST ? (
        <T size={15} color="soft" center>
          Only the newest {MOST} are shown.
        </T>
      ) : null}
    </View>
  );
}

/** Coins somebody made. They are traded on Trade, which the wallet build doesn't have (lib/config.ts: SOCIAL_EXTRAS). */
function Coins({ owner }: { owner: string }) {
  const g = useGround();
  const coins = useQuery({ queryKey: ["creator-coins", owner], queryFn: () => trpc.creatorCoins.query({ owner }), enabled: SOCIAL_EXTRAS });
  const router = useRouter();
  return coins.data?.map((c) => (
    <Tap key={c.coinType} scale={0.985} onPress={() => router.push("/trade" as never)} style={{ marginTop: 12, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 22, padding: 12, backgroundColor: g.muted }}>
      <CoinIcon symbol={c.symbol} size={36} />
      <T w="bold" size={16} numberOfLines={1} style={{ flex: 1 }}>
        ${c.symbol} {c.name}
      </T>
      <T w="bold" size={16}>
        Trade
      </T>
    </Tap>
  ));
}
