import type { Metadata } from "next";
import { about } from "@/lib/cards";
import { quoted, straight } from "@/lib/post-text";
import { personCalled } from "@/lib/server/feed-read";

/** What a shared link to somebody's page says: their name, and what they say about themselves. Its picture is opengraph-image.tsx. */
export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const person = await personCalled((await params).handle);
  if (!person) return about("feed", { partly: true });
  const name = straight(person.displayName ?? "").trim();
  const title = name ? `${name} (@${person.handle}) on ReeF` : `@${person.handle} on ReeF`;
  const bio = straight(person.bio ?? "").replace(/\s+/g, " ").trim();
  const description = bio ? quoted(bio) : `See what @${person.handle} posts on ReeF.`;
  return {
    title,
    description,
    openGraph: { title, description, siteName: "ReeF", type: "profile", url: `/u/${person.handle}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
