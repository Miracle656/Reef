import type { Metadata } from "next";
import { straight } from "@/lib/post-text";
import { personCalled } from "@/lib/server/feed-read";

/** What a shared link to somebody's page says: their name, and what they say about themselves. Its picture is opengraph-image.tsx. */
export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const person = await personCalled((await params).handle);
  if (!person) return { title: "ReeF" };
  const title = `${straight(person.displayName ?? "") || person.handle} (@${person.handle}) on ReeF`;
  const description = straight(person.bio ?? "").replace(/\s+/g, " ").trim() || `See what @${person.handle} posts on ReeF.`;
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
