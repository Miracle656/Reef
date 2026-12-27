"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CSSProperties } from "react";
import type { Post, Profile } from "@umbra/core";
import { SOCIAL_EXTRAS } from "@/lib/config";
import { nameOf, useProfile } from "@/lib/people";
import { hasLink, readPost } from "@/lib/post-text";
import { alone, setting } from "@/lib/poster";
import { toneOf } from "@/lib/tones";
import { cn, shortAddr, timeAgo } from "@/lib/utils";
import { ActionBar } from "./action-bar";
import { Face } from "./people";
import { detectPair, detectPredictMarket, PredictEmbed, TradeEmbed } from "./post-extras";
import { Pictures } from "./post-pictures";
import { OVER_A_QUOTE, QuoteCard } from "./quote-card";
import { RichText } from "./rich-text";
import { Bone } from "./skeleton";

/** Who wrote it, and when. The time is the way to the post itself, for a keyboard too. */
function PostHead({ post, author, loading = false, large = false }: { post: Post; author: Profile | null | undefined; loading?: boolean; large?: boolean }) {
  const name = nameOf(author, post.author);
  const face = <Face address={post.author} blob={author?.avatarBlobId} className={large ? "h-14 w-14" : "h-11 w-11"} />;
  const says = cn("block truncate pb-px font-black leading-[1.15] tracking-[-0.022em]", large ? "text-[22px]" : "text-[17px]");
  const at = new Date(post.createdAtMs);
  return (
    <header className="flex min-w-0 items-center gap-3">
      {author ? (
        <Link href={`/u/${author.handle}`} tabIndex={-1} aria-hidden className="shrink-0">
          {face}
        </Link>
      ) : (
        face
      )}
      <div className="min-w-0">
        {loading ? (
          <Bone className="mb-1.5 h-4 w-28 rounded-full" />
        ) : author ? (
          <Link href={`/u/${author.handle}`} className={cn(says, "hover:underline")}>
            <bdi>{name}</bdi>
          </Link>
        ) : (
          <p className={says}>Someone</p>
        )}
        {/* a long handle gives way to the time, which is the way to the post */}
        <p className="flex text-[14.5px] font-medium text-ink-soft">
          {loading ? null : <span className="truncate">{author ? `@${author.handle}` : shortAddr(post.author)}</span>}
          <span className="shrink-0 whitespace-pre">
            {loading ? "" : " · "}
            <Link href={`/p/${post.id}`} aria-label={`Open the post, from ${at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`} className="hover:underline">
              {timeAgo(post.createdAtMs)}
            </Link>
          </span>
        </p>
      </div>
    </header>
  );
}

/**
 * One post. A few words on their own are a poster, in their author's colour,
 * as large as they go; more words, a picture or somebody else's post sit on a
 * quiet panel. On the post's own page (`PostAlone`) it has the colour to
 * itself whatever it holds.
 */
export function PostCard({ post, thread = false }: { post: Post; /** what it answers is shown above it already */ thread?: boolean }) {
  const { text, quotes, name, author } = useReadPost(post);
  const set = setting(text, { company: post.media.length > 0 || hasLink(text), ...(quotes ? OVER_A_QUOTE : {}) });
  const poster = set.kind === "poster" && text !== "";
  const open = useOpenPost(post.id);
  return (
    <article aria-label={`Post by ${name}`} className={cn("relative overflow-clip rounded-[28px] p-4 md:p-5", poster ? "on-tint" : "bg-[color:var(--field)]")} style={poster ? { background: toneOf(post.author) } : undefined}>
      <PostHead post={post} author={author.data} loading={author.isPending} />
      {post.replyTo && !thread ? (
        <Link href={`/p/${post.replyTo}`} className="mt-3 inline-block text-[14.5px] font-bold underline decoration-2 underline-offset-[3px]">
          An answer to another post
        </Link>
      ) : null}
      {text ? (
        <div onClick={open} className="mt-3.5 cursor-pointer @container">
          <p dir="auto" className={cn(set.className, poster && "pb-[0.08em]")} style={set.style}>
            <RichText text={text} />
          </p>
        </div>
      ) : null}
      {post.media.length > 0 ? (
        <div onClick={open} className="-mx-4 mt-3.5 cursor-pointer md:-mx-5">
          <Pictures blobs={post.media} by={name} />
        </div>
      ) : null}
      {quotes ? <QuoteCard id={quotes} on={poster ? toneOf(post.author) : undefined} /> : null}
      <Extras text={post.text} />
      <ActionBar post={post} name={name} />
    </article>
  );
}

/** The same on its own page, straight on the colour. */
export function PostAlone({ post }: { post: Post }) {
  const { text, quotes, name, author } = useReadPost(post);
  const company = post.media.length > 0 || Boolean(quotes);
  const set = alone(text, company);
  return (
    <article aria-label={`Post by ${name}`} style={company ? ({ "--beside": "330px", "--least": "34px" } as CSSProperties) : undefined}>
      <PostHead post={post} author={author.data} loading={author.isPending} large />
      {text ? (
        <div className="mt-5 @container">
          <p dir="auto" className={cn(set.className, "pb-[0.08em]")} style={set.style}>
            <RichText text={text} />
          </p>
        </div>
      ) : null}
      {post.media.length > 0 ? (
        <div className="mt-5 overflow-clip rounded-[24px]">
          <Pictures blobs={post.media} by={name} whole />
        </div>
      ) : null}
      {quotes ? <QuoteCard id={quotes} on={toneOf(post.author)} /> : null}
      <Extras text={post.text} />
      <p className="mt-5 text-[14.5px] font-medium text-ink-soft">{new Date(post.createdAtMs).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" })}</p>
      <ActionBar post={post} name={name} here />
    </article>
  );
}

function useReadPost(post: Post) {
  const author = useProfile(post.author);
  const read = readPost(post.text);
  return { ...read, quotes: read.quotes === post.id ? null : read.quotes, author, name: nameOf(author.data, post.author) };
}

/** A tap on the words opens the post. Marking some of them to copy doesn't. */
function useOpenPost(id: string) {
  const router = useRouter();
  return () => {
    if (!window.getSelection()?.toString()) router.push(`/p/${id}`);
  };
}

function Extras({ text }: { text: string }) {
  if (!SOCIAL_EXTRAS || !text) return null;
  const pair = detectPair(text);
  const market = detectPredictMarket(text);
  return (
    <>
      {pair ? <TradeEmbed pair={pair} /> : null}
      {market ? <PredictEmbed id={market.id} strike={market.strike} /> : null}
    </>
  );
}
