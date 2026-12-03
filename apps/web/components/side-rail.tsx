"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { walrus } from "@umbra/core";
import { useSignedInAddress } from "@/lib/account";
import { FEED, SOCIAL_EXTRAS, umbraConfig } from "@/lib/config";
import { MSGS_SEEN_EVENT, readMsgsSeen } from "@/lib/msg-seen";
import { trpc } from "@/lib/trpc";
import { openWalletPanel } from "@/lib/wallet-nav";
import { ComposeModal } from "./compose-modal";
import { ReefMark } from "./reef-mark";
import { Avatar } from "./ui";

// ── icons ─────────────────────────────────────────────────────────────────────
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const cls = "h-[23px] w-[23px]";
export function HomeIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></svg>;
}
export function SearchIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>;
}
export function MarketsIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><path d="M3 3v18h18" /><path d="M7 14l3-4 3 3 4-6" /></svg>;
}
export function CrosshairIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><circle cx="12" cy="12" r="9" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /></svg>;
}
export function MessagesIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg>;
}
export function UserIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></svg>;
}
export function BellIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>;
}
export function GearIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>;
}
export function WalletIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><path d="M19 7V6a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7" /><path d="M16.5 14h.01" /></svg>;
}
export function FeedIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><rect x="3.5" y="4" width="17" height="16" rx="3.5" /><path d="M7.5 9h9M7.5 12.5h9M7.5 16h5" /></svg>;
}
export function AppsIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" {...stroke}><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></svg>;
}
export function PlusIcon({ className = cls }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>;
}

type Item = { href: string; label: string; active: boolean; icon: ReactNode; badge?: number };

/** Unread = notifications newer than the last time the user opened /notifications
 *  (persisted per-address in localStorage by the notifications page). */
export function useUnreadNotifs(address?: string): number {
  const q = useQuery({
    queryKey: ["notifications", address],
    queryFn: () => trpc.notifications.query({ address: address!, limit: 30 }),
    enabled: Boolean(address),
    refetchInterval: 30_000,
  });
  if (!address || !q.data) return 0;
  const seen = Number((typeof localStorage !== "undefined" && localStorage.getItem(`reef:notif-seen:${address}`)) || 0);
  return q.data.filter((n) => n.createdAtMs > seen).length;
}

/** Unread chats = indexer message-pings newer than the last time the user was
 *  on /messages (`reef:msgs-seen`, stamped by the messages page). Content-free:
 *  the ping only says "this chat has something new". */
export function useUnreadMessages(address?: string): number {
  const q = useQuery({
    queryKey: ["msg-pings", address],
    queryFn: () => trpc.messagesSince.query({ address: address! }),
    enabled: Boolean(address),
    refetchInterval: 30_000,
  });
  // Re-render when the messages page stamps the watermark in this tab.
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener(MSGS_SEEN_EVENT, bump);
    return () => window.removeEventListener(MSGS_SEEN_EVENT, bump);
  }, []);
  if (!address || !q.data) return 0;
  const seen = readMsgsSeen(address);
  return q.data.filter((p) => p.at > seen).length;
}

function useNav() {
  const address = useSignedInAddress();
  const account = address ? { address } : null;
  const pathname = usePathname();
  // The feed's places only exist when the feed is on, and only then is its server asked anything.
  const social = FEED;
  const profile = useQuery({
    queryKey: ["profile-by-addr", account?.address],
    queryFn: () => trpc.profileByAddress.query({ address: account!.address }),
    enabled: Boolean(account) && social,
  });
  const unread = useUnreadNotifs(social ? account?.address : undefined);
  const msgUnread = useUnreadMessages(SOCIAL_EXTRAS ? account?.address : undefined);
  const profileHref = profile.data ? `/u/${profile.data.handle}` : "/onboarding";
  const onFeed = pathname.startsWith("/feed") || pathname.startsWith("/p/") || pathname.startsWith("/u/") || pathname === "/onboarding";
  // The wallet is home; the feed sits beside it.
  const items: Item[] = [
    { href: "/wallet", label: "Home", active: pathname.startsWith("/wallet"), icon: <HomeIcon /> },
    ...(social
      ? [
          { href: "/feed", label: "Feed", active: onFeed, icon: <FeedIcon /> },
          { href: "/search", label: "Search", active: pathname.startsWith("/search"), icon: <SearchIcon /> },
          { href: "/notifications", label: "Notifications", active: pathname.startsWith("/notifications"), icon: <BellIcon />, badge: unread },
        ]
      : []),
    { href: "/apps", label: "Apps", active: pathname.startsWith("/apps"), icon: <AppsIcon /> },
    ...(SOCIAL_EXTRAS
      ? [
          { href: "/trade", label: "Trade", active: pathname === "/trade" || pathname.startsWith("/m/"), icon: <MarketsIcon /> },
          { href: "/messages", label: "Messages", active: pathname.startsWith("/messages"), icon: <MessagesIcon />, badge: msgUnread },
        ]
      : []),
    { href: "/settings", label: "Profile", active: pathname.startsWith("/settings"), icon: <UserIcon /> },
  ];
  return { account, profile, profileHref, items, social };
}

/** Static, in-flow desktop sidebar (matches the redesign: it lives in the layout
 *  and pushes content — it never overlaps). Hidden on mobile (see MobileNav). */
export function SideRail() {
  const { account, profile, profileHref, items, social } = useNav();
  const [composeOpen, setComposeOpen] = useState(false);
  if (!account) return null;
  const avatarUrl = profile.data?.avatarBlobId ? walrus.urlFor(umbraConfig, profile.data.avatarBlobId) : null;

  return (
    <>
      {/* in-flow rail: collapsed to icons (74px), expands on hover (238px) and
          pushes the row — it never overlaps the feed. */}
      <aside className="group hidden w-[74px] shrink-0 flex-col gap-1.5 self-stretch overflow-hidden rounded-[22px] border border-[color:var(--glass-border)] bg-surface-glass p-3 shadow-[var(--shadow-glass)] backdrop-blur-xl transition-[width] duration-[440ms] ease-[cubic-bezier(.22,1,.36,1)] hover:w-[238px] md:flex">
        {/* brand */}
        <Link href="/wallet" className="mb-1 flex items-center gap-3 rounded-2xl px-1.5 py-1.5">
          <ReefMark size={40} className="shrink-0" />
          <span className="reef-lbl text-[24px] font-black tracking-tight">ReeF</span>
        </Link>

        <nav className="flex flex-col gap-1">
          {items.map((it) => (
            <RailItem key={it.label} {...it} />
          ))}
        </nav>

        {social && profile.data ? (
          <>
        <button
          type="button"
          onClick={() => setComposeOpen(true)}
          className="lift mt-3 flex items-center gap-3.5 overflow-hidden rounded-2xl bg-accent px-3.5 py-3.5 font-bold text-on-accent shadow-[0_12px_26px_-12px_rgba(10,132,255,.8)]"
        >
          <PlusIcon className="h-[22px] w-[22px] shrink-0" />
          <span className="reef-lbl text-[16px]">Compose</span>
        </button>

        <Link href={profileHref} className="mt-auto flex items-center gap-3 overflow-hidden rounded-2xl border-t border-[color:var(--glass-border)] px-1.5 pb-1 pt-3 transition-colors hover:bg-surface-muted">
          <span className="shrink-0 overflow-hidden rounded-full ring-2 ring-[color:var(--border-strong)]">
            <Avatar name={profile.data?.handle ?? "you"} src={avatarUrl} size={36} />
          </span>
          <span className="reef-lbl flex min-w-0 flex-col leading-tight">
            <span className="truncate text-[14.5px] font-bold text-ink">{profile.data?.displayName || profile.data?.handle || "Set up profile"}</span>
            <span className="truncate font-mono text-[11.5px] text-ink-faint">@{profile.data?.handle ?? "you"}</span>
          </span>
        </Link>
          </>
        ) : null}
      </aside>
      {social && profile.data ? <ComposeModal open={composeOpen} onClose={() => setComposeOpen(false)} /> : null}
    </>
  );
}

function RailItem({ href, label, active, icon, badge }: Item) {
  return (
    <Link
      href={href}
      title={label}
      className={`flex items-center gap-4 overflow-hidden rounded-[14px] px-[13px] py-[11px] transition-colors ${
        active ? "bg-ink font-bold text-on-ink" : "font-medium text-ink-soft hover:bg-[color:color-mix(in_srgb,var(--ink)_6%,transparent)]"
      }`}
    >
      <span className="relative shrink-0">
        {icon}
        {badge ? (
          <span className="absolute -right-1.5 -top-1.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold leading-none text-on-accent ring-2 ring-[color:var(--surface)]">
            {badge > 9 ? "9+" : badge}
          </span>
        ) : null}
      </span>
      <span className="reef-lbl text-[16px]">{label}</span>
    </Link>
  );
}

/** Mobile bottom bar — the rail is hidden on small screens, so EVERY
 *  destination must be reachable here: Home/Search/Trade/Notifications/
 *  Messages as icon pills, compose in the middle, and the avatar opens a
 *  menu with Profile + Wallet (when configured) + Settings. */
export function MobileNav() {
  const { account, items, social } = useNav();
  const pathname = usePathname();
  const router = useRouter();
  if (!account) return null;
  const home = items.find((i) => i.label === "Home");
  const feed = items.find((i) => i.label === "Feed");
  const me = items.find((i) => i.label === "Profile");
  const apps = items.find((i) => i.label === "Apps");
  const tabClass = (active: boolean) =>
    `relative grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors [&>svg]:h-[21px] [&>svg]:w-[21px] ${
      active ? "bg-surface text-ink dark:bg-background" : "text-on-ink opacity-70 hover:opacity-100 dark:text-ink"
    }`;
  const tab = (it: Item) => (
    <Link href={it.href} aria-label={it.label} aria-current={it.active ? "page" : undefined} className={tabClass(it.active)}>
      {it.icon}
    </Link>
  );
  const onActivity = pathname.startsWith("/wallet/activity");
  // The feed's bell counts for the Feed tab on a phone, where Notifications has no tab of its own.
  const unread = items.find((i) => i.label === "Notifications")?.badge ?? 0;
  return (
    <nav className="fixed inset-x-3 bottom-4 z-30 mx-auto flex w-fit items-center gap-2 rounded-full bg-ink p-2 shadow-[var(--glass-shadow-lg)] dark:bg-surface-muted dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_18px_40px_-12px_rgba(0,0,0,0.9)] md:hidden">
      {home ? tab({ ...home, active: home.active && !onActivity }) : null}
      {social && feed ? (
        <Link href={feed.href} aria-label="Feed" aria-current={feed.active ? "page" : undefined} className={tabClass(feed.active)}>
          {feed.icon}
          {unread ? <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-[color:var(--ink)] dark:ring-[color:var(--surface-muted)]" /> : null}
        </Link>
      ) : (
        <Link href="/wallet/activity" aria-label="Activity" aria-current={onActivity ? "page" : undefined} className={tabClass(onActivity)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" />
            <path d="M9 8h6M9 12h6" />
          </svg>
        </Link>
      )}
      {apps ? tab(apps) : null}
      <button
        type="button"
        onClick={() => openWalletPanel("send", pathname, (href) => router.push(href))}
        className="lift inline-flex h-11 items-center gap-2 rounded-full bg-accent px-5 text-[15px] font-bold text-on-accent"
      >
        <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M21 3 10.5 13.5" />
          <path d="M21 3l-6.5 18-4-7.5L3 9.5 21 3z" />
        </svg>
        Send
      </button>
      {me ? tab(me) : null}
    </nav>
  );
}
