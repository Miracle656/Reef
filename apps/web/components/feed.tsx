"use client";

import { useQuery } from "@tanstack/react-query";
import { useSocialAccount } from "@/lib/account";
import { trpc } from "@/lib/trpc";
import { PostCard } from "./post-card";
import { RowsSkeleton } from "./skeleton";

export function Feed({ scope = "all" }: { scope?: "all" | "following" }) {
  const account = useSocialAccount();
  const feed = useQuery({
    queryKey: ["feed", scope, account?.address],
    queryFn: () => trpc.feed.query({ address: account!.address, scope }),
    enabled: Boolean(account),
    refetchInterval: 20000,
  });

  if (!account) return null;
  if (feed.isLoading) return <RowsSkeleton rows={5} />;
  if (feed.isError)
    return (
      <p className="py-8 text-center text-sm text-ink-soft">
        The feed can&apos;t be loaded right now.{" "}
        <button type="button" className="font-semibold underline" onClick={() => feed.refetch()}>
          Try again
        </button>
      </p>
    );

  const posts = feed.data ?? [];
  if (posts.length === 0)
    return (
      <p className="py-12 text-center text-sm text-ink-soft">
        {scope === "following" ? "Your feed is quiet. Follow people to fill it up." : "Nothing on the reef yet — be the first to post."}
      </p>
    );

  return (
    <div>
      {posts.map((p) => (
        <PostCard key={p.id} post={p} />
      ))}
    </div>
  );
}
