import { FeedHome } from "@/components/feed-home";
import { about } from "@/lib/cards";

export const metadata = about("feed");

/** The feed. The wallet is the app's home; this is the tab beside it. */
export default function FeedPage() {
  return <FeedHome />;
}
