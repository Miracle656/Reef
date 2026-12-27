import type { Metadata } from "next";
import { about } from "@/lib/cards";
import { quoted, readable, readPost, straight } from "@/lib/post-text";
import { personAt, sharedPost } from "@/lib/server/feed-read";

const cut = (text: string, most: number) => ([...text].length > most ? `${[...text].slice(0, most - 1).join("").trimEnd()}…` : text);

/** What a shared link to a post says: who, and their words. Its picture is opengraph-image.tsx. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const post = await sharedPost(id);
  if (!post) return about("feed", { partly: true });
  const author = await personAt(post.author);
  const name = straight(author?.displayName ?? "") || author?.handle || "Someone";
  const words = readable(readPost(post.text).text).replace(/\s+/g, " ");
  const title = words ? `${name} on ReeF: ${quoted(cut(words, 70))}` : post.media.length ? `${name} posted a picture on ReeF` : `${name} on ReeF`;
  const description = words ? quoted(cut(words, 200)) : "See the whole post on ReeF.";
  return {
    title,
    description,
    openGraph: { title, description, siteName: "ReeF", type: "article", url: `/p/${post.id}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function PostLayout({ children }: { children: React.ReactNode }) {
  return children;
}
