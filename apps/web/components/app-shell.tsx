"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useSignedInAddress } from "@/lib/account";
import { SideRail, MobileNav } from "./side-rail";

function Sparkle() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="#0A84FF" aria-hidden>
      <path d="M12 2l1.9 5.2L19 9l-5.1 1.8L12 16l-1.9-5.2L5 9l5.1-1.8z" />
    </svg>
  );
}
function ArrowLeft() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 12H5M11 18l-6-6 6-6" />
    </svg>
  );
}

/**
 * App layout shell. The sidebar is in-flow (collapses to icons, expands on
 * hover) so it shares the row and never overlaps. The center is a glass card
 * with a sticky top bar; it scrolls internally. Right sidebar is optional.
 */
export function AppShell({
  children,
  right,
  title,
  subtitle,
  back,
  header,
  flush = false,
  bare = false,
}: {
  children: ReactNode;
  right?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  /** href for the back arrow. */
  back?: string;
  /** extra sticky header row under the title (e.g. tabs). */
  header?: ReactNode;
  /** drop the default content padding (content manages its own). */
  flush?: boolean;
  /** on a phone, no frame and no outer margin: the content is the screen (the wallet). */
  bare?: boolean;
}) {
  // Someone signed out has no nav bar to leave room for.
  const foot = useSignedInAddress() ? "foot foot-nav" : "foot";
  return (
    <div className={`mx-auto flex h-dvh max-w-[1320px] gap-6 md:px-6 md:py-4 ${bare ? "" : "px-3 py-4"}`}>
      <SideRail />
      <section
        className={`flex min-w-0 flex-1 flex-col overflow-hidden md:rounded-[22px] md:border md:border-[color:var(--glass-border)] md:bg-surface-glass md:backdrop-blur-md ${
          // On the frame's own light ground, fields and panels are a shade darker than it.
          bare
            ? "md:[--field:#e8e5dc] dark:md:[--field:#1c1c20]"
            : "rounded-[22px] border border-[color:var(--glass-border)] bg-surface-glass backdrop-blur-md [--field:#e8e5dc] dark:[--field:#1c1c20]"
        }`}
      >
        {title !== undefined ? (
          <div className="sticky top-0 z-10 border-b border-[color:var(--glass-border)] bg-[color:color-mix(in_srgb,var(--surface)_82%,transparent)] backdrop-blur-xl">
            <div className={`flex items-center gap-3.5 py-3.5 ${bare ? "px-4 md:px-6" : "px-6"}`}>
              {back ? (
                <Link href={back} className="text-ink transition-opacity hover:opacity-60">
                  <ArrowLeft />
                </Link>
              ) : null}
              <div className="min-w-0 flex-1">
                <h1 className="text-[21px] font-black leading-tight tracking-tight">{title}</h1>
                {subtitle ? <div className="font-mono text-[11.5px] text-ink-faint">{subtitle}</div> : null}
              </div>
              <Sparkle />
            </div>
            {header}
          </div>
        ) : null}
        <div className={`min-h-0 flex-1 overflow-y-auto ${foot} ${flush ? "" : bare ? "px-4 py-4 md:px-6 md:py-5" : "px-6 py-5"}`}>{children}</div>
      </section>
      {right ? <aside className="hidden w-[348px] shrink-0 overflow-y-auto pb-2 lg:block">{right}</aside> : null}
      <MobileNav />
    </div>
  );
}
