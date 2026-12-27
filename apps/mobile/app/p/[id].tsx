import { useState } from "react";
import { View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Post } from "@umbra/core";
import { readPost } from "@umbra/ui/post-text";
import { toneOf } from "@umbra/ui/tones";
import { useAuth } from "@/lib/auth";
import { FEED, WALLET_ONLY } from "@/lib/config";
import { useFeedReady } from "@/lib/gasless";
import { nameOf, useProfile } from "@/lib/people";
import { trpc } from "@/lib/trpc";
import { Face } from "@/components/face";
import { PREVIEW } from "@/components/feed-ready";
import { Bone, JobSkeleton, JobStuck, Main, Pill, T, Tap, useGround, useHome } from "@/components/kit";
import { Nothing, PostsComing } from "@/components/nothing";
import { PostAlone } from "@/components/post-card";
import { FeedState, PostList, WriteHere } from "@/components/post-list";
import { usePost } from "@/components/quote-card";
import { RichText } from "@/components/rich-text";
import { toast } from "@/components/toaster";
import { WalletNav } from "@/components/wallet-nav";

/** One post on its author's colour, what it answers above it, and the answers to it under it. */
export default function PostPage() {
  const router = useRouter();
  const id = String(useLocalSearchParams<{ id: string }>().id ?? "");
  const { post, loading, failed, again } = usePost(id);
  if (WALLET_ONLY && !FEED) return <Redirect href="/" />;
  if (loading)
    return (
      <>
        <JobSkeleton tone="plain" title="Post" note={PREVIEW}>
          <PostsComing rows={1} />
        </JobSkeleton>
        {FEED ? <WalletNav /> : null}
      </>
    );
  if (failed)
    return (
      <JobStuck tone="plain" title="Post" note={PREVIEW} onRetry={() => void again()}>
        This post can&apos;t be loaded right now.
      </JobStuck>
    );
  if (!post)
    return (
      <JobStuck tone="plain" title="Post" note={PREVIEW} body="It was deleted, or part of its address is missing. The feed is a preview, so posts can also be reset." action={<Main label="See the feed" onPress={() => router.dismissTo((FEED ? "/feed" : "/") as never)} />}>
        This post isn&apos;t here.
      </JobStuck>
    );
  return <Thread key={post.id} post={post} again={again} />;
}

/** The most answers the feed's server sends. */
const MOST = 100;

function Thread({ post, again }: { post: Post; again: () => Promise<{ isError: boolean }> }) {
  const qc = useQueryClient();
  const canPost = useFeedReady().data?.canPost !== false;
  const [pulled, setPulled] = useState(false);
  const replies = useQuery({ queryKey: ["replies", post.id], queryFn: () => trpc.repliesForPost.query({ postId: post.id, limit: MOST }) });
  const sent = replies.data?.length ?? 0;
  const n = sent === MOST ? Math.max(sent, post.replyCount) : sent;

  const refresh = async () => {
    setPulled(true);
    for (const about of ["feed-health", "post-actions", "thread-ancestors", "profile-by-addr"]) void qc.invalidateQueries({ queryKey: [about] });
    const [a, b] = await Promise.all([again(), replies.refetch()]);
    setPulled(false);
    // What was there stays.
    if (a.isError || (b.isError && b.data)) toast("This post can't be loaded right now. Try again in a moment.");
  };

  return (
    <PostList
      tone={toneOf(post.author)}
      title={post.replyTo ? "Thread" : "Post"}
      note={PREVIEW}
      rows={replies.data ?? NONE}
      thread
      refreshing={pulled}
      onRefresh={() => void refresh()}
      top={
        <>
          {post.replyTo ? <Above id={post.replyTo} /> : null}
          <PostAlone post={post} />
        </>
      }
      head={
        <>
          <Answer to={post} />
          {!replies.data ? (
            replies.isError ? (
              <Nothing title="The replies can't be loaded right now." action={<Main label="Try again" busy={replies.isFetching} onPress={() => void replies.refetch()} />} />
            ) : (
              <PostsComing rows={2} />
            )
          ) : n === 0 ? (
            <Nothing title="No replies yet.">{canPost ? "Be the first." : undefined}</Nothing>
          ) : (
            <T w="black" size={26} lh={1.1} track={-0.03} accessibilityRole="header" style={{ marginTop: 10 }}>
              {n === 1 ? "1 reply" : `${n} replies`}
            </T>
          )}
        </>
      }
      foot={
        sent >= MOST ? (
          <T size={15} color="soft" center>
            Only the first {MOST} are shown.
          </T>
        ) : null
      }
    />
  );
}

const NONE: Post[] = [];

/** Where an answer is written, or what has to happen first. */
function Answer({ to }: { to: Post }) {
  const router = useRouter();
  const home = useHome();
  const { address: me } = useAuth();
  const mine = useProfile(me);
  const ready = useFeedReady();
  if (!me)
    return (
      <Nothing
        title="Join in."
        action={<Main label="Open your wallet" onPress={home} />}
      >
        Open your wallet to reply, like and follow. It is your account here too, and it costs nothing.
      </Nothing>
    );
  if (ready.data?.canPost === false) return <FeedState />;
  if (mine.data === null)
    return (
      <Nothing title="Pick a name first" action={<Main label="Pick a name" onPress={() => router.push("/onboarding" as never)} />}>
        So people know who is talking. It costs nothing.
      </Nothing>
    );
  return <WriteHere me={me} replyTo={to.id} empty="Post your reply" />;
}

/** The furthest a thread is followed up. */
const MOST_ABOVE = 8;

/** What this answers, from the first post down: a line each, and each one leads to its own page. */
function Above({ id }: { id: string }) {
  const g = useGround();
  const [all, setAll] = useState(false);
  const above = useQuery({
    queryKey: ["thread-ancestors", id],
    queryFn: async () => {
      const chain: Post[] = [];
      let next: string | null = id;
      while (next && chain.length < MOST_ABOVE) {
        const p: Post | null = await trpc.post.query({ id: next });
        if (!p || p.deleted) break;
        chain.unshift(p);
        next = p.replyTo;
      }
      return chain;
    },
  });
  if (above.isPending) return <Bone width="100%" height={56} radius={22} style={{ marginBottom: 24 }} />;
  const posts = above.data ?? [];
  const shown = all || posts.length <= 3 ? posts : posts.slice(-2);
  return (
    <View style={{ marginBottom: 24, gap: 6 }}>
      {posts.length === 0 ? (
        <View style={{ borderRadius: 22, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: g.muted }}>
          <T size={15}>{above.isError ? "The post this answers can't be loaded right now." : "The post this answers is gone."}</T>
        </View>
      ) : null}
      {shown.length < posts.length ? <Pill label={`${posts.length - shown.length} posts before these`} onPress={() => setAll(true)} style={{ alignSelf: "flex-start" }} /> : null}
      {shown.map((p) => (
        <Before key={p.id} post={p} />
      ))}
    </View>
  );
}

function Before({ post }: { post: Post }) {
  const g = useGround();
  const router = useRouter();
  const author = useProfile(post.author);
  const { text, quotes } = readPost(post.text);
  return (
    <Tap scale={0.985} onPress={() => router.push(`/p/${post.id}` as never)} style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 22, padding: 10, paddingRight: 16, backgroundColor: g.muted }}>
      <Face address={post.author} blob={author.data?.avatarBlobId} size={36} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <T w="black" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>
            {nameOf(author.data, post.author)}
          </T>
          {/* a name can be anything, and the handle is only theirs: the name gives way */}
          {author.data ? (
            <T size={15} numberOfLines={1} style={{ maxWidth: "64%" }}>
              @{author.data.handle}
            </T>
          ) : null}
        </View>
        <T size={15} lh={1.35} numberOfLines={2}>
          {text ? <RichText text={text} size={15} still /> : post.media.length > 0 ? "A picture" : quotes ? "A quote" : ""}
        </T>
      </View>
    </Tap>
  );
}
