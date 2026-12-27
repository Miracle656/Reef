"use client";

import { use, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { Post } from "@umbra/core";
import { useSocialAccount } from "@/lib/account";
import { nameOf, useProfile } from "@/lib/people";
import { readPost } from "@/lib/post-text";
import { toneOf } from "@/lib/tones";
import { trpc } from "@/lib/trpc";
import { ComposerBlock } from "@/components/compose-box";
import { NameFirst } from "@/components/compose-modal";
import { Loading, LongWall, MOST, Nothing } from "@/components/feed";
import { FeedState, PREVIEW, useFeedReady } from "@/components/feed-ready";
import { GoLink, Job, JobPage, JobSkeleton, JobStuck } from "@/components/job";
import { Face } from "@/components/people";
import { PostAlone } from "@/components/post-card";
import { usePost } from "@/components/quote-card";
import { RichText } from "@/components/rich-text";
import { Bone } from "@/components/skeleton";
import { Button } from "@/components/ui";

/** One post on its author's colour, what it answers above it, and the answers to it beside it. */
export default function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { post, loading, failed, again } = usePost(id);
  return (
    <JobPage href="/feed">
      {loading ? (
        <JobSkeleton tone="plain" title="Post" note={PREVIEW} />
      ) : failed ? (
        <JobStuck tone="plain" title="Post" note={PREVIEW} onRetry={() => void again()}>
          This post can&apos;t be loaded right now.
        </JobStuck>
      ) : post ? (
        <Thread post={post} />
      ) : (
        <JobStuck tone="plain" title="Post" note={PREVIEW} body="It was deleted, or part of its address is missing. The feed is a preview, so posts can also be reset." action={<GoLink href="/feed">See the feed</GoLink>}>
          This post isn&apos;t here.
        </JobStuck>
      )}
    </JobPage>
  );
}

function Thread({ post }: { post: Post }) {
  const replies = useQuery({ queryKey: ["replies", post.id], queryFn: () => trpc.repliesForPost.query({ postId: post.id, limit: MOST }) });
  const sent = replies.data?.length ?? 0;
  const n = sent === MOST ? Math.max(sent, post.replyCount) : sent;
  const canPost = useFeedReady().data?.canPost !== false;
  return (
    <Job
      tone={toneOf(post.author)}
      title={post.replyTo ? "Thread" : "Post"}
      note={PREVIEW}
      top={
        // what it answers stands above it, and takes some of its height
        <div style={post.replyTo ? ({ "--over": "570px" } as CSSProperties) : undefined}>
          {post.replyTo ? <Above id={post.replyTo} /> : null}
          <PostAlone post={post} />
        </div>
      }
    >
      <section aria-label="Replies" className="space-y-3">
        <Answer to={post} />
        {replies.data ? (
          n > 0 ? (
            <>
              <h2 className="pt-3 text-[26px] font-black leading-none tracking-[-0.03em]">{n === 1 ? "1 reply" : `${n} replies`}</h2>
              <LongWall posts={replies.data} first={50} cut={`Only the first ${MOST} are shown.`} thread />
            </>
          ) : (
            <Nothing title="No replies yet.">{canPost ? "Be the first." : null}</Nothing>
          )
        ) : replies.isError ? (
          <Nothing title="The replies can't be loaded right now.">
            <Button size="lg" className="mt-2" onClick={() => replies.refetch()}>
              Try again
            </Button>
          </Nothing>
        ) : (
          <Loading rows={2} />
        )}
      </section>
    </Job>
  );
}

/** Where an answer is written, or what has to happen first. */
function Answer({ to }: { to: Post }) {
  const me = useSocialAccount()?.address;
  const mine = useProfile(me);
  const ready = useFeedReady();
  if (!me)
    return (
      <Nothing title="Join in.">
        <p>Open your wallet to reply, like and follow. It is your account here too, and it costs nothing.</p>
        <GoLink href="/feed" className="mt-4">
          Open your wallet
        </GoLink>
      </Nothing>
    );
  if (ready.data?.canPost === false) return <FeedState />;
  if (mine.data === null)
    return (
      <div className="rounded-[28px] bg-[color:var(--field)] p-5">
        <NameFirst />
      </div>
    );
  return mine.isPending ? <Bone className="h-[84px] w-full rounded-[28px]" /> : <ComposerBlock replyTo={to.id} empty="Post your reply" label="Your reply" lean />;
}

/** The furthest a thread is followed up. */
const MOST_ABOVE = 8;

/** What this answers, from the first post down: a line each, and each one leads to its own page. */
function Above({ id }: { id: string }) {
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);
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
  if (above.isPending) return <Bone className="mb-5 h-14 w-full rounded-[20px]" />;
  const posts = above.data ?? [];
  const shown = all || posts.length <= 3 ? posts : posts.slice(-2);
  return (
    <div ref={box} className="mb-6 space-y-1.5">
      {posts.length === 0 ? <p className="rounded-[20px] bg-black/10 px-4 py-3.5 text-[15px] font-medium">{above.isError ? "The post this answers can't be loaded right now." : "The post this answers is gone."}</p> : null}
      {shown.length < posts.length ? (
        <button
          type="button"
          onClick={() => {
            setAll(true);
            // The button goes, so the keyboard moves on to the first of them.
            setTimeout(() => box.current?.querySelector("a")?.focus({ preventScroll: true }));
          }}
          className="h-11 rounded-full bg-black/10 px-4 text-[15px] font-bold transition-transform active:scale-95"
        >
          {posts.length - shown.length} posts before these
        </button>
      ) : null}
      {shown.map((p) => (
        <Before key={p.id} post={p} />
      ))}
    </div>
  );
}

function Before({ post }: { post: Post }) {
  const author = useProfile(post.author);
  const { text, quotes } = readPost(post.text);
  return (
    <Link href={`/p/${post.id}`} className="flex items-center gap-3 rounded-[22px] bg-black/10 p-2.5 pr-4 transition-transform active:scale-[0.985]">
      <Face address={post.author} blob={author.data?.avatarBlobId} className="h-9 w-9" />
      <span className="min-w-0 flex-1 text-[15px] leading-snug">
        <span className="flex gap-1.5">
          <b className="truncate font-black">
            <bdi>{nameOf(author.data, post.author)}</bdi>
          </b>
          {author.data ? <span className="max-w-[64%] shrink-0 truncate font-medium">@{author.data.handle}</span> : null}
        </span>
        <span dir="auto" className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{text ? <RichText text={text} still /> : post.media.length > 0 ? "A picture" : quotes ? "A quote" : ""}</span>
      </span>
    </Link>
  );
}
