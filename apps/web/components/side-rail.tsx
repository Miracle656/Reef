"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { walrus } from "@umbra/core";
import { useSignedInAddress } from "@/lib/account";
import { umbraConfig, WALLET_NETWORK, WALLET_ONLY } from "@/lib/config";
import { MSGS_SEEN_EVENT, readMsgsSeen } from "@/lib/msg-seen";
import { trpc } from "@/lib/trpc";
import { openWalletPanel } from "@/lib/wallet-nav";
import { ComposeModal } from "./compose-modal";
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
  // The passkey wallet on the wallet-only app, the Google account on the full app.
  const address = useSignedInAddress();
  const account = address ? { address } : null;
  const pathname = usePathname();
  // The wallet-only app (mainnet) has no profile and no feed, and nothing
  // here may call the (testnet) indexer.
  const social = !WALLET_ONLY;
  const profile = useQuery({
    queryKey: ["profile-by-addr", account?.address],
    queryFn: () => trpc.profileByAddress.query({ address: account!.address }),
    enabled: Boolean(account) && social,
  });
  const unread = useUnreadNotifs(social ? account?.address : undefined);
  const msgUnread = useUnreadMessages(social ? account?.address : undefined);
  const profileHref = profile.data ? `/u/${profile.data.handle}` : "/onboarding";
  const walletOnlyItems: Item[] = [
    { href: "/wallet", label: "Home", active: pathname.startsWith("/wallet") && !pathname.startsWith("/wallet/activity"), icon: <HomeIcon /> },
    { href: "/settings", label: "Profile", active: pathname.startsWith("/settings"), icon: <UserIcon /> },
  ];
  if (!social) return { account, profile, profileHref, items: walletOnlyItems, social };
  const items: Item[] = [
    { href: "/", label: "Home", active: pathname === "/", icon: <HomeIcon /> },
    { href: "/search", label: "Search", active: pathname.startsWith("/search"), icon: <SearchIcon /> },
    { href: "/trade", label: "Trade", active: pathname === "/trade" || pathname.startsWith("/m/"), icon: <MarketsIcon /> },
    // Only when a wallet network is configured (NEXT_PUBLIC_WALLET_NETWORK).
    ...(WALLET_NETWORK ? [{ href: "/wallet", label: "Wallet", active: pathname.startsWith("/wallet"), icon: <WalletIcon /> }] : []),
    { href: "/notifications", label: "Notifications", active: pathname.startsWith("/notifications"), icon: <BellIcon />, badge: unread },
    { href: "/messages", label: "Messages", active: pathname.startsWith("/messages"), icon: <MessagesIcon />, badge: msgUnread },
    { href: profileHref, label: "Profile", active: pathname.startsWith("/u/") || pathname === "/onboarding", icon: <UserIcon /> },
    { href: "/settings", label: "Settings", active: pathname.startsWith("/settings"), icon: <GearIcon /> },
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
        <Link href={social ? "/" : "/wallet"} className="mb-1 flex items-center gap-3 rounded-2xl px-1.5 py-1.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink text-[18px] font-black text-on-ink">R</span>
          <span className="reef-lbl text-[24px] font-black tracking-tight">ReeF</span>
        </Link>

        <nav className="flex flex-col gap-1">
          {items.map((it) => (
            <RailItem key={it.label} {...it} />
          ))}
        </nav>

        {social ? (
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
      {social ? <ComposeModal open={composeOpen} onClose={() => setComposeOpen(false)} /> : null}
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
  const { account, profile, profileHref, items, social } = useNav();
  const [composeOpen, setComposeOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  if (!account) return null;
  if (!social) {
    // Mainnet: the wallet's two places, with the thing people come to do in the middle.
    const [home, me] = items;
    const tab = (it: Item) => (
      <Link
        href={it.href}
        aria-label={it.label}
        aria-current={it.active ? "page" : undefined}
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors [&>svg]:h-[21px] [&>svg]:w-[21px] ${
          it.active ? "bg-surface text-ink dark:bg-background" : "text-on-ink opacity-70 hover:opacity-100 dark:text-ink"
        }`}
      >
        {it.icon}
      </Link>
    );
    return (
      <nav className="fixed inset-x-3 bottom-4 z-30 mx-auto flex w-fit items-center gap-3 rounded-full bg-ink p-2 shadow-[var(--glass-shadow-lg)] dark:bg-surface-muted dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_18px_40px_-12px_rgba(0,0,0,0.9)] md:hidden">
        {home ? tab(home) : null}
        <Link
          href="/wallet/activity"
          aria-label="Activity"
          aria-current={pathname.startsWith("/wallet/activity") ? "page" : undefined}
          className={`grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors ${
            pathname.startsWith("/wallet/activity") ? "bg-surface text-ink dark:bg-background" : "text-on-ink opacity-70 hover:opacity-100 dark:text-ink"
          }`}
        >
          <svg className="h-[21px] w-[21px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" />
            <path d="M9 8h6M9 12h6" />
          </svg>
        </Link>
        <button
          type="button"
          onClick={() => openWalletPanel("send", pathname, (href) => router.push(href))}
          className="lift inline-flex h-11 items-center gap-2 rounded-full bg-accent px-6 text-[15px] font-bold text-on-accent"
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
  const pill = ["Home", "Search", "Trade", "Notifications", "Messages"]
    .map((l) => items.find((i) => i.label === l))
    .filter(Boolean) as Item[];
  const avatarUrl = profile.data?.avatarBlobId ? walrus.urlFor(umbraConfig, profile.data.avatarBlobId) : null;
  const walletItem = items.find((i) => i.label === "Wallet");
  const meActive = items.find((i) => i.label === "Profile")?.active || walletItem?.active || items.find((i) => i.label === "Settings")?.active;

  return (
    <>
      {menuOpen ? <div className="fixed inset-0 z-30 md:hidden" onClick={() => setMenuOpen(false)} /> : null}
      <nav className="fixed inset-x-3 bottom-4 z-30 mx-auto flex max-w-md items-center justify-between rounded-full border border-[color:var(--glass-border)] bg-surface-glass px-3 py-2 shadow-[var(--shadow-glass-lg)] backdrop-blur-xl md:hidden">
        {pill.slice(0, 3).map((it) => (
          <MobilePill key={it.label} {...it} />
        ))}
        <button
          type="button"
          aria-label="New post"
          onClick={() => setComposeOpen(true)}
          className="lift grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent shadow-[var(--shadow-glass)]"
        >
          <PlusIcon className="h-5 w-5" />
        </button>
        {pill.slice(3).map((it) => (
          <MobilePill key={it.label} {...it} />
        ))}
        {/* me: profile + settings */}
        <div className="relative">
          <button
            type="button"
            aria-label="Profile and settings"
            onClick={() => setMenuOpen((v) => !v)}
            className={`grid h-10 w-10 place-items-center rounded-full transition-colors ${meActive ? "bg-ink" : ""}`}
          >
            <span className="overflow-hidden rounded-full ring-2 ring-[color:var(--border-strong)]">
              <Avatar name={profile.data?.handle ?? "you"} src={avatarUrl} size={28} />
            </span>
          </button>
          {menuOpen ? (
            <div className="absolute bottom-full right-0 z-40 mb-3 w-44 rounded-2xl border border-[color:var(--glass-border)] bg-surface p-1 shadow-[var(--shadow-glass-lg)]">
              <Link href={profileHref} onClick={() => setMenuOpen(false)} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-surface-muted">
                <UserIcon className="h-[18px] w-[18px]" /> Profile
              </Link>
              {walletItem ? (
                <Link href={walletItem.href} onClick={() => setMenuOpen(false)} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-surface-muted">
                  <WalletIcon className="h-[18px] w-[18px]" /> Wallet
                </Link>
              ) : null}
              <Link href="/settings" onClick={() => setMenuOpen(false)} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-surface-muted">
                <GearIcon className="h-[18px] w-[18px]" /> Settings
              </Link>
            </div>
          ) : null}
        </div>
      </nav>
      <ComposeModal open={composeOpen} onClose={() => setComposeOpen(false)} />
    </>
  );
}

function MobilePill({ href, label, active, icon, badge }: Item) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors ${
        active ? "bg-ink text-on-ink" : "text-ink-soft hover:text-ink"
      }`}
    >
      <span className="relative [&>svg]:h-[21px] [&>svg]:w-[21px]">
        {icon}
        {badge ? <span className="absolute -right-1.5 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-accent px-1 text-[9px] font-bold leading-none text-on-accent">{badge > 9 ? "9+" : badge}</span> : null}
      </span>
    </Link>
  );
}
