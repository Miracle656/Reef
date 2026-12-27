import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { readPost } from "@umbra/ui/post-text";
import { toneOf } from "@umbra/ui/tones";
import { nameOf, useProfile } from "@/lib/people";
import { setting } from "@/lib/poster";
import { trpc } from "@/lib/trpc";
import { Face } from "./face";
import { Bone, OnTone, T, Tap, useGround, useRoom } from "./kit";
import { Picture } from "./post-pictures";
import { RichText } from "./rich-text";

/** What a post's address looks like. A chat app can cut one short, or take the sentence's bracket into it: nothing is there then. */
const ADDRESS = /^0x[0-9a-f]{1,64}$/i;

/** One post, and whether it is there to be read: one that was deleted isn't. */
export function usePost(id: string) {
  const real = ADDRESS.test(id);
  const post = useQuery({ queryKey: ["post", id], queryFn: () => trpc.post.query({ id }), enabled: real });
  return { post: post.data && !post.data.deleted ? post.data : null, loading: real && post.isPending, failed: post.isError && !post.data, again: post.refetch };
}

/** How long ago, in as few letters as say it; after a week, the date. */
export function timeAgo(at: number): string {
  const s = Math.floor((Date.now() - at) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)}d`;
  const d = new Date(at);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
}

const INK = [21, 21, 26];
/** A colour a little deeper, to stand out from the same one around it. */
const deeper = (paint: string) => `#${INK.map((ink, i) => Math.round(parseInt(paint.slice(1 + i * 2, 3 + i * 2), 16) * 0.88 + ink * 0.12).toString(16).padStart(2, "0")).join("")}`;

function Gone({ children }: { children: string }) {
  const g = useGround();
  return (
    <View style={{ marginTop: 12, borderRadius: 22, padding: 16, backgroundColor: `${g.ink}1a` }}>
      <T size={15} color="soft">
        {children}
      </T>
    </View>
  );
}

/**
 * The post that a post is about, as a smaller poster inside it, in its own
 * author's colour. All of it is one button, and it never shows a quote of its
 * own, so a quote of a quote doesn't go on for ever.
 */
export function QuoteCard({ id, on, still = false, room }: { id: string; /** the colour it stands on */ on?: string; /** only shown: in the composer there is nowhere to go */ still?: boolean; /** how wide its words can be, if that is more than inside a post in a list */ room?: number }) {
  const router = useRouter();
  const inAPost = useRoom(64);
  const { post, loading, failed } = usePost(id);
  const author = useProfile(post?.author);
  if (loading) return <Bone width="100%" height={116} radius={22} style={{ marginTop: 12 }} />;
  if (failed) return <Gone>The post this is about can&apos;t be loaded right now.</Gone>;
  if (!post) return <Gone>The post this is about is gone.</Gone>;

  const { text } = readPost(post.text);
  const wide = room ?? inAPost;
  const { kind, type } = setting(text, wide, { company: post.media.length > 0, tall: 34, most: 15 });
  const tone = toneOf(post.author);
  const paint = tone === on ? deeper(tone) : tone;
  const name = nameOf(author.data, post.author);
  return (
    <OnTone tone={paint}>
      <Tap disabled={still} scale={0.98} accessibilityLabel={`The post by ${name} that this is about: ${text || "a picture"}`} onPress={() => router.push(`/p/${post.id}` as never)} style={{ marginTop: 12, borderRadius: 22, overflow: "hidden", padding: 16, backgroundColor: paint }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Face address={post.author} blob={author.data?.avatarBlobId} size={28} />
          <T w="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </T>
          {/* a name can be anything, and the handle is only theirs: the name gives way */}
          <T size={14.5} color="soft" numberOfLines={1} style={{ maxWidth: "64%" }}>
            {author.data ? `@${author.data.handle} · ` : ""}
            {timeAgo(post.createdAtMs)}
          </T>
        </View>
        {text ? (
          <T {...type} numberOfLines={kind === "poster" ? undefined : 5} textBreakStrategy="simple" style={{ marginTop: 10 }}>
            <RichText text={text} size={type.size} still />
          </T>
        ) : null}
        {post.media[0] ? (
          <View style={{ marginHorizontal: -16, marginBottom: -16, marginTop: 12 }}>
            <Picture blob={post.media[0]} alt={`Picture posted by ${name}`} width="100%" height={Math.min(240, Math.round(wide * 0.62))} />
          </View>
        ) : null}
      </Tap>
    </OnTone>
  );
}
