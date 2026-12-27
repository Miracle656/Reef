"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { nameOf, useProfile } from "@/lib/people";
import { readPost } from "@/lib/post-text";
import { setting } from "@/lib/poster";
import { toneOf } from "@/lib/tones";
import { trpc } from "@/lib/trpc";
import { cn, timeAgo } from "@/lib/utils";
import { Face } from "./people";
import { Picture } from "./post-pictures";
import { RichText } from "./rich-text";
import { Bone } from "./skeleton";

/** What a post's address looks like. A chat app can cut one short, or take the sentence's bracket into it: nothing is there then. */
const ADDRESS = /^0x[0-9a-f]{1,64}$/i;

/** One post, and whether it is there to be read: one that was deleted isn't. */
export function usePost(id: string) {
  const real = ADDRESS.test(id);
  const post = useQuery({ queryKey: ["post", id], queryFn: () => trpc.post.query({ id }), enabled: real });
  return { post: post.data && !post.data.deleted ? post.data : null, loading: real && post.isPending, failed: post.isError && !post.data, again: post.refetch };
}

const Quiet = ({ children }: { children: string }) => <p className="mt-3 rounded-[22px] bg-ink/10 p-4 text-[15px] font-medium text-ink-soft">{children}</p>;

/** The words somebody puts over a quote leave it room. */
export const OVER_A_QUOTE = { tall: 44 } as const;

/**
 * The post that a post is about, as a smaller poster inside it, in its own
 * author's colour. All of it is one link, and it never shows a quote of its
 * own, so a quote of a quote doesn't go on for ever.
 */
export function QuoteCard({ id, on, still = false }: { id: string; /** the colour it stands on */ on?: string; /** only shown: in the composer there is nowhere to go */ still?: boolean }) {
  const { post, loading, failed } = usePost(id);
  const author = useProfile(post?.author);
  if (loading) return <Bone className="mt-3 h-[116px] w-full rounded-[22px]" />;
  if (failed) return <Quiet>The post this is about can&apos;t be loaded right now.</Quiet>;
  if (!post) return <Quiet>The post this is about is gone.</Quiet>;

  const { text } = readPost(post.text);
  const set = setting(text, { company: post.media.length > 0, tall: 34, most: 15 });
  const tone = toneOf(post.author);
  const name = nameOf(author.data, post.author);
  return (
    <div className={cn("on-tint relative mt-3 overflow-clip rounded-[22px] p-4", !still && "transition-transform active:scale-[0.985]")} style={{ background: tone === on ? `color-mix(in srgb, ${tone} 88%, #15151a)` : tone }}>
      {still ? null : (
        // its outline is drawn inwards: this box cuts off what goes past its edge
        <Link href={`/p/${post.id}`} aria-label={`The post by ${name} that this is about`} className="absolute inset-0 z-10 rounded-[22px] focus-visible:outline-[3px] focus-visible:-outline-offset-[5px] focus-visible:outline-ink" />
      )}
      <div className="flex items-center gap-2 text-[15px] leading-tight">
        <Face address={post.author} blob={author.data?.avatarBlobId} className="h-7 w-7" />
        <bdi className="truncate pb-px font-bold">{name}</bdi>
        {/* a name can be anything, and the handle is only theirs: the name gives way */}
        <span className="flex max-w-[64%] shrink-0 font-medium text-ink-soft">
          {author.data ? <span className="truncate">@{author.data.handle}</span> : null}
          <span className="shrink-0 whitespace-pre">
            {author.data ? " · " : ""}
            {timeAgo(post.createdAtMs)}
          </span>
        </span>
      </div>
      {text ? (
        <div className="mt-2.5 @container">
          <p dir="auto" className={cn(set.className, set.kind === "poster" ? "pb-[0.08em]" : "line-clamp-5")} style={set.style}>
            <RichText text={text} still />
          </p>
        </div>
      ) : null}
      {post.media[0] ? (
        <div className="-mx-4 -mb-4 mt-3">
          <Picture blob={post.media[0]} alt={`Picture posted by ${name}`} className="max-h-60 min-h-32 w-full object-cover" still />
        </div>
      ) : null}
    </div>
  );
}
