"use client";

import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { ReefMark } from "@/components/reef-mark";
import { Bone } from "@/components/skeleton";
import { appRelease } from "@/lib/app-release";
import { BUILD_ID, BUILD_TIME } from "@/lib/build";
import { useWebUpdate } from "@/lib/web-update";
import { walletConfig } from "@/lib/config";

const day = (iso: string) => {
  const d = new Date(iso);
  return iso && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
};

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[color:var(--glass-border)] py-3 text-sm last:border-b-0">
      <span className="text-ink-soft">{label}</span>
      <span className="text-right font-bold">{children}</span>
    </div>
  );
}

const card = "wtile rounded-[26px] border border-[color:var(--glass-border)] bg-surface p-5";
const eyebrow = "font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint";

/**
 * "About": which ReeF this is and whether a newer one is out. A web page
 * updates itself whenever it is loaded, so "an update" here means this tab was
 * opened before the newest version went out: one tap loads it. The Android app
 * is offered from here too.
 */
export default function AboutPage() {
  const web = useWebUpdate();
  const android = appRelease.android;
  const version = BUILD_ID === "dev" ? "Development" : BUILD_ID.slice(0, 7);

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-4 pb-4">
        <div className="relative flex h-11 items-center justify-center">
          <Link href="/settings" aria-label="Back to profile" className="absolute left-0 grid h-11 w-11 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
          </Link>
          <h1 className="text-[17px] font-bold">About</h1>
        </div>

        <div className={`reef-rise ${card}`}>
          <div className="flex items-center gap-3">
            <ReefMark size={36} />
            <p className="text-[22px] font-black leading-none tracking-tight">ReeF</p>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">Your dollars on Sui: get paid, send, swap, earn and cash out to your bank.</p>
          <div className="mt-3">
            <Fact label="Version">
              <span className="font-mono">{version}</span>
            </Fact>
            {day(BUILD_TIME) ? <Fact label="Released">{day(BUILD_TIME)}</Fact> : null}
            <Fact label="Network">{walletConfig?.network === "testnet" ? "Sui testnet" : "Sui"}</Fact>
            <Fact label="Made by">Divinity Labs</Fact>
          </div>
        </div>

        {/* ---- is there a newer one? ---- */}
        <div className={`reef-rise ${card}`}>
          <p className={eyebrow}>Updates</p>
          {web.isLoading ? (
            <div role="status" aria-label="Checking for an update" className="mt-3 space-y-3">
              <Bone className="h-5 w-3/5" />
              <Bone className="h-3 w-4/5" />
              <Bone className="h-12 w-full rounded-full" />
            </div>
          ) : web.isError ? (
            <>
              <p className="mt-3 text-[20px] font-black leading-tight">Couldn&apos;t check for an update</p>
              <p className="mt-1 text-sm text-ink-soft">Check your connection and try again. The wallet keeps working.</p>
              <button type="button" disabled={web.isFetching} onClick={() => void web.refetch()} className="mt-4 h-12 w-full rounded-full border border-[color:var(--glass-border)] text-[15px] font-bold disabled:opacity-50">
                {web.isFetching ? "Checking…" : "Check again"}
              </button>
            </>
          ) : web.update ? (
            <>
              <p className="mt-3 flex items-center gap-2.5 text-[20px] font-black leading-tight">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#16c784]" /> A new version is ready
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">This page was opened before it came out. Updating loads it; your wallet and money stay as they are.</p>
              <button type="button" onClick={() => window.location.reload()} className="mt-4 h-12 w-full rounded-full bg-accent text-[15px] font-black text-on-accent">
                Install update
              </button>
            </>
          ) : (
            <>
              <p className="mt-3 flex items-center gap-2.5 text-[20px] font-black leading-tight">
                <svg className="h-5 w-5 shrink-0 text-[#16c784]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                You have the latest version
              </p>
              <p className="mt-1 text-sm text-ink-soft">The web wallet updates itself each time it is opened.</p>
              <button type="button" disabled={web.isFetching} onClick={() => void web.refetch()} className="mt-4 h-12 w-full rounded-full border border-[color:var(--glass-border)] text-[15px] font-bold disabled:opacity-50">
                {web.isFetching ? "Checking…" : "Check again"}
              </button>
            </>
          )}
        </div>

        {/* ---- the phone app ---- */}
        {android ? (
          <div className={`reef-rise ${card}`}>
            <p className={eyebrow}>ReeF for Android</p>
            <p className="mt-3 text-[20px] font-black leading-tight">Version {android.version}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              The same wallet as an app: it opens with the same passkey, so your money is already there.
              {day(android.released) ? ` Released ${day(android.released)}.` : ""}
            </p>
            <a href={android.url} rel="noopener" className="mt-4 grid h-12 w-full place-items-center rounded-full bg-ink text-[15px] font-black text-on-ink">
              Download the app
            </a>
            <p className="mt-3 text-[12.5px] leading-relaxed text-ink-faint">
              It isn&apos;t in the Play Store yet, so Android will ask you to allow the install. Already have the app? Its own About screen offers the update.
            </p>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
