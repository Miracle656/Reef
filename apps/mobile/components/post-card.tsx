import { memo, useEffect, useMemo, useReducer } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import type { Post, Profile } from "@umbra/core";
import { TRACK, above, below } from "@umbra/ui/big-type";
import { hasLink, readPost } from "@umbra/ui/post-text";
import { toneOf } from "@umbra/ui/tones";
import { hasEmoji } from "@/lib/emoji";
import { nameOf, shortAddr, useProfile } from "@/lib/people";
import { OVER_A_QUOTE, posterSize, setting } from "@/lib/poster";
import { ActionBar } from "./action-bar";
import { Face } from "./face";
import { Bone, OnTone, T, Tap, useGround, useRoom } from "./kit";
import { Pictures } from "./post-pictures";
import { QuoteCard, timeAgo } from "./quote-card";
import { RichText } from "./rich-text";

function useReadPost(post: Post) {
  const author = useProfile(post.author);
  const read = useMemo(() => readPost(post.text), [post.text]);
  return { ...read, quotes: read.quotes === post.id ? null : read.quotes, author, name: nameOf(author.data, post.author) };
}

/** How long ago it was, kept true while it is on the screen. */
function Ago({ at }: { at: number }) {
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const timer = setInterval(again, 60_000);
    return () => clearInterval(timer);
  }, []);
  return timeAgo(at);
}

/** Who wrote it, and when. All of it opens their page. */
function PostHead({ post, author, loading, large = false }: { post: Post; author: Profile | null | undefined; loading: boolean; large?: boolean }) {
  const router = useRouter();
  const name = nameOf(author, post.author);
  return (
    <Tap disabled={!author} scale={0.98} accessibilityRole="link" accessibilityLabel={`${author ? `${name}, @${author.handle}` : "Someone"}, ${timeAgo(post.createdAtMs)}`} onPress={() => author && router.push(`/u/${author.handle}` as never)} style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 12, maxWidth: "100%" }}>
      <Face address={post.author} blob={author?.avatarBlobId} size={large ? 56 : 44} />
      <View style={{ flexShrink: 1 }}>
        {loading ? (
          <Bone width={112} height={16} radius={8} style={{ marginBottom: 6 }} />
        ) : (
          <T w="black" size={large ? 22 : 17} lh={1.15} track={-0.022} numberOfLines={1}>
            {author ? name : "Someone"}
          </T>
        )}
        {/* a long handle gives way to the time */}
        <View style={{ flexDirection: "row" }}>
          {loading ? null : (
            <T size={14.5} color="soft" numberOfLines={1} style={{ flexShrink: 1 }}>
              {author ? `@${author.handle}` : shortAddr(post.author)}
            </T>
          )}
          <T size={14.5} color="soft">
            {loading ? "" : " · "}
            <Ago at={post.createdAtMs} />
          </T>
        </View>
      </View>
    </Tap>
  );
}

type Type = { w: "black" | "bold" | "medium"; size: number; lh: number; track: number };

/** Somebody's words, set as large as they go. An accent on a capital stands above its line and the tail of a "g" hangs under it: there is room for both, so neither is cut nor lands on what is next to it. */
function Words({ text, type, top, selectable = false }: { text: string; type: Type; /** what stays free over them */ top: number; selectable?: boolean }) {
  const large = type.size >= 22;
  // The phone's own emoji stand higher than the letters: set solid, those of one line would touch the next.
  const lh = Math.max(type.lh, large && hasEmoji(text) ? 1.15 : 1);
  return (
    <View style={{ marginTop: top, paddingBottom: large ? Math.ceil(below(text, lh) * type.size) : 0 }}>
      <T {...type} lh={lh} selectable={selectable} selectionColor="rgba(21,21,26,0.25)" textBreakStrategy="simple" style={large ? { paddingTop: Math.ceil(above(text, lh) * type.size) } : undefined}>
        <RichText text={text} size={type.size} />
      </T>
    </View>
  );
}

/**
 * One post. A few words on their own are a poster, in their author's colour,
 * as large as they go; more words, a picture or somebody else's post sit on a
 * quiet panel. On the post's own page (`PostAlone`) it has the colour to
 * itself whatever it holds. All of it opens that page.
 */
export const PostCard = memo(function PostCard({ post, thread = false }: { post: Post; /** what it answers is shown above it already */ thread?: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const g = useGround();
  const room = useRoom(32);
  const { text, quotes, name, author } = useReadPost(post);
  const pictures = post.media.length > 0;
  const { kind, type } = useMemo(() => setting(text, room, { company: pictures || hasLink(text), ...(quotes ? OVER_A_QUOTE : {}) }), [text, room, pictures, quotes]);
  const poster = kind === "poster" && text !== "";
  const tone = toneOf(post.author);
  const open = () => {
    // It is there at once, and asked for again on its page.
    qc.setQueryData(["post", post.id], (known: Post | null | undefined) => known ?? post);
    router.push(`/p/${post.id}` as never);
  };
  const card = (
    // What is in it is read out and pressed piece by piece.
    <Tap accessible={false} accessibilityLabel={`Post by ${name}: ${text || (pictures ? "a picture" : "a quote")}`} scale={0.985} onPress={open} style={{ borderRadius: 28, overflow: "hidden", padding: 16, backgroundColor: poster ? tone : g.field }}>
      <PostHead post={post} author={author.data} loading={author.isPending} />
      {post.replyTo && !thread ? (
        <Tap accessibilityRole="link" hitSlop={8} scale={0.98} onPress={() => router.push(`/p/${post.replyTo}` as never)} style={{ alignSelf: "flex-start", marginTop: 10, paddingVertical: 4 }}>
          <T w="bold" size={14.5} style={{ textDecorationLine: "underline" }}>
            An answer to another post
          </T>
        </Tap>
      ) : null}
      {text ? <Words text={text} type={type} top={14} /> : null}
      {pictures ? (
        <View style={{ marginHorizontal: -16, marginTop: 14 }}>
          <Pictures blobs={post.media} by={name} room={room + 32} />
        </View>
      ) : null}
      {quotes ? <QuoteCard id={quotes} on={poster ? tone : undefined} /> : null}
      <ActionBar post={post} name={name} />
    </Tap>
  );
  return poster ? <OnTone tone={tone}>{card}</OnTone> : card;
});

/** How a post's words are set on its own page, where they have the colour to themselves: `company` is a picture or a quote that has to be seen too. */
function alone(text: string, room: number, company: boolean): Type {
  const fits = posterSize(text, company ? 62 : 118, 5.2);
  if (!fits) return { w: "bold", size: 20, lh: 1.3, track: -0.012 };
  const size = Math.floor(Math.min(190, (fits.size / 100) * room));
  return fits.size >= 8 ? { w: "black", size, lh: fits.height, track: TRACK } : { w: "bold", size, lh: Math.max(1.12, fits.height), track: -0.022 };
}

/** The same on its own page, straight on the colour. */
export function PostAlone({ post }: { post: Post }) {
  const room = useRoom();
  const { text, quotes, name, author } = useReadPost(post);
  const company = post.media.length > 0 || Boolean(quotes);
  const type = useMemo(() => alone(text, room, company), [text, room, company]);
  return (
    <View>
      <PostHead post={post} author={author.data} loading={author.isPending} large />
      {text ? <Words text={text} type={type} top={20} selectable /> : null}
      {post.media.length > 0 ? (
        <View style={{ marginTop: 20, borderRadius: 24, overflow: "hidden" }}>
          <Pictures blobs={post.media} by={name} room={room} whole />
        </View>
      ) : null}
      {quotes ? <QuoteCard id={quotes} on={toneOf(post.author)} room={room - 32} /> : null}
      <T size={14.5} color="soft" style={{ marginTop: 20 }}>
        {new Date(post.createdAtMs).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" })}
      </T>
      <ActionBar post={post} name={name} here />
    </View>
  );
}
