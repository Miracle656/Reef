"use client";

import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, fetchWithin } from "@umbra/core";
import { isConfigured, SOCIAL_API_URL } from "@/lib/config";
import { Notice } from "./job";

/**
 * Whether the feed's server can pay for a post. Without a sponsor nobody can
 * post, follow or make a profile. Only its own word counts: one request that
 * got lost, or an answer from something in between, must not take away the box
 * somebody is writing in.
 */
export function useFeedReady() {
  return useQuery({
    queryKey: ["feed-health"],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetchWithin(ANSWER_MS, `${SOCIAL_API_URL}/health`);
      if (res.status === 503) return { up: false, canPost: false };
      if (!res.ok) throw new Error(`The feed's server answered ${res.status}`);
      const body = (await res.json()) as { sponsor?: string | null };
      return { up: true, canPost: Boolean(body.sponsor) };
    },
  });
}

/** Under the title of every page and pop-up of the feed, but for the feed itself and the pages for somebody signed out: those say it in a full sentence. */
export const PREVIEW = "Preview · Sui testnet";

/**
 * Said in full where the feed begins: it runs on Sui's test network, beside a wallet
 * that (in production) holds real money. People must be able to tell the two
 * apart at a glance, and know that what they post here may not last.
 */
export const FeedPreviewNote = ({ className = "" }: { className?: string }) => (
  <p className={`text-[15px] font-medium leading-snug ${className}`}>
    <b className="font-black">The feed is a preview.</b> It runs on Sui&apos;s test network, so posts and profiles here may be reset. It never touches your money: your wallet is separate.
  </p>
);

/** What the feed can't do today, if anything. */
export function FeedState() {
  const ready = useFeedReady();
  if (!isConfigured || ready.data?.up === false) return <Notice tone="cashout">The feed isn&apos;t set up on this deployment yet.</Notice>;
  return ready.data?.canPost === false ? (
    <Notice tone="shop">
      Reading only for now. <span className="font-medium">Posting, following and new profiles are switched on once the feed is fully set up.</span>
    </Notice>
  ) : null;
}
