"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { walrus } from "@umbra/core";
import { useSocialAccount } from "@/lib/account";
import { isConfigured, SOCIAL_API_URL, umbraConfig } from "@/lib/config";
import { trpc } from "@/lib/trpc";
import { AppShell } from "./app-shell";
import { ComposeForm } from "./compose-box";
import { Feed } from "./feed";
import { PasskeySignIn } from "./passkey-sign-in";
import { RightSidebar } from "./right-sidebar";
import { BellIcon, SearchIcon } from "./side-rail";
import { RowsSkeleton } from "./skeleton";
import { Avatar, Button, Card } from "./ui";

/**
 * Said wherever the feed is: it runs on Sui's test network, beside a wallet
 * that (in production) holds real money. People must be able to tell the two
 * apart at a glance, and know that what they post here may not last.
 */
export function FeedPreviewNote() {
  return (
    <p className="rounded-2xl border border-[color:var(--glass-border)] bg-surface-muted px-4 py-3 text-[13px] leading-relaxed text-ink-soft">
      <span className="font-bold text-ink">The feed is a preview.</span> It runs on Sui&apos;s test network, so posts and profiles here may be reset. It never
      touches your money: your wallet is separate.
    </p>
  );
}

/** Whether the feed's server can pay for a post. Without a sponsor nobody can post, follow or make a profile. */
export function useFeedReady() {
  return useQuery({
    queryKey: ["feed-health"],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`${SOCIAL_API_URL}/health`);
      if (!res.ok) return { up: false, canPost: false };
      const body = (await res.json()) as { sponsor?: string | null };
      return { up: true, canPost: Boolean(body.sponsor) };
    },
  });
}

/** The feed's home: what people are posting, and a box to post in. */
export function FeedHome() {
  const account = useSocialAccount();
  const [tab, setTab] = useState<"all" | "following">("all");
  const profile = useQuery({
    queryKey: ["profile-by-addr", account?.address],
    queryFn: () => trpc.profileByAddress.query({ address: account!.address }),
    enabled: Boolean(account),
  });
  const ready = useFeedReady();

  if (!account) {
    return (
      <AppShell title="Feed">
        <div className="mx-auto max-w-xl space-y-4">
          <FeedPreviewNote />
          <Card className="p-6">
            <h2 className="text-lg font-bold">Open your wallet to see the feed</h2>
            <p className="mb-4 mt-1 text-sm text-ink-soft">Your wallet is your account here too: the same passkey, nothing else to set up.</p>
            <PasskeySignIn />
          </Card>
        </div>
      </AppShell>
    );
  }

  const iconLink = "grid h-9 w-9 place-items-center rounded-full text-ink-soft hover:bg-surface-muted hover:text-ink [&>svg]:h-[19px] [&>svg]:w-[19px]";
  return (
    <AppShell
      flush
      title="Feed"
      subtitle="Preview · Sui testnet"
      header={
        <div className="flex items-center gap-8 px-6">
          {(
            [
              ["all", "For you"],
              ["following", "Following"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={
                tab === key
                  ? "border-b-[2.5px] border-accent pb-3 text-[15px] font-bold text-ink"
                  : "border-b-[2.5px] border-transparent pb-3 text-[15px] font-medium text-ink-faint transition-colors hover:text-ink-soft"
              }
            >
              {label}
            </button>
          ))}
          {/* On a phone the bar at the bottom is the wallet's, so the feed's other two places are here. */}
          <span className="ml-auto flex items-center gap-1 pb-2 md:hidden">
            <Link href="/search" aria-label="Search" className={iconLink}>
              <SearchIcon />
            </Link>
            <Link href="/notifications" aria-label="Notifications" className={iconLink}>
              <BellIcon />
            </Link>
          </span>
        </div>
      }
      right={profile.data ? <RightSidebar /> : undefined}
    >
      <div className="space-y-3 px-5 pt-4">
        <FeedPreviewNote />
        {!isConfigured || ready.data?.up === false ? (
          <Card className="border-danger p-3 text-sm text-ink-soft">The feed isn&apos;t set up on this deployment yet.</Card>
        ) : ready.data && !ready.data.canPost ? (
          <Card className="p-3 text-sm text-ink-soft">
            <span className="font-bold text-ink">Reading only for now.</span> Posting, following and new profiles are switched on once the feed&apos;s gas sponsor is
            set up.
          </Card>
        ) : null}
      </div>
      {profile.isLoading ? (
        <div className="p-2">
          <RowsSkeleton rows={5} />
        </div>
      ) : !profile.data ? (
        <>
          <div className="p-5">
            <Card className="p-6">
              <h2 className="text-xl font-bold">Pick a name to join in</h2>
              <p className="mt-1 text-sm text-ink-soft">Claim a handle and set up your profile to post, follow and like. It costs nothing.</p>
              <Link href="/onboarding" className="mt-4 inline-block">
                <Button>Set up profile</Button>
              </Link>
            </Card>
          </div>
          <Feed scope="all" />
        </>
      ) : (
        <>
          <div className="flex gap-3 border-b-[8px] border-[color:color-mix(in_srgb,var(--ink)_5%,transparent)] px-5 py-4">
            <div className="shrink-0">
              <Avatar name={profile.data.handle} src={profile.data.avatarBlobId ? walrus.urlFor(umbraConfig, profile.data.avatarBlobId) : null} size={46} />
            </div>
            <div className="min-w-0 flex-1">
              <ComposeForm placeholder="What is happening on the reef?" />
            </div>
          </div>
          <Feed scope={tab} />
        </>
      )}
    </AppShell>
  );
}
