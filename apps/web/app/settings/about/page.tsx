"use client";

import type { ReactNode } from "react";
import { Fact, GLYPH, Glyph, Job, JobPage, ToneLink } from "@/components/job";
import { ReefMark } from "@/components/reef-mark";
import { Sign } from "@/components/shopfront";
import { Bone } from "@/components/skeleton";
import { Button } from "@/components/ui";
import { appRelease } from "@/lib/app-release";
import { BUILD_ID, BUILD_TIME } from "@/lib/build";
import { TONE, type Tone } from "@/lib/tones";
import { useWebUpdate } from "@/lib/web-update";
import { walletConfig } from "@/lib/config";

const day = (iso: string) => {
  const d = new Date(iso);
  return iso && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
};

/** One thing to know, on its colour. */
function Panel({ tone, title, children, className = "" }: { tone: Tone; title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`on-tint relative overflow-hidden rounded-[28px] p-5 md:p-6 ${className}`} style={{ background: TONE[tone] }}>
      <h2 className="text-[29px] font-black leading-[0.98] tracking-[-0.035em] [text-wrap:balance] md:text-[34px]">{title}</h2>
      {children}
    </section>
  );
}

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
  const again = (
    <Button size="lg" variant="outline" className="mt-5 w-full" disabled={web.isFetching} onClick={() => void web.refetch()}>
      {web.isFetching ? "Checking…" : "Check again"}
    </Button>
  );

  return (
    <JobPage href="/settings">
      <Job
        tone="home"
        title="About"
        step="about"
        top={
          <>
            <ReefMark size={150} tone="current" className="-ml-1 h-auto w-[104px] @3xl:w-[190px]" />
            <div aria-hidden className="mt-4 @3xl:mt-6">
              <Sign text="ReeF" tall={48} max={300} />
            </div>
            <p className="mt-4 max-w-[520px] text-[19px] font-bold leading-[1.2] tracking-[-0.015em] md:text-[24px]">Your dollars on Sui: get paid, send, swap, earn and cash out to your bank.</p>
          </>
        }
      >
        {/* ---- is there a newer one? ---- */}
        {web.isLoading ? (
          <div role="status" aria-label="Checking for an update" className="rounded-[28px] bg-surface-muted p-5 md:p-6">
            <Bone className="h-8 w-4/5" />
            <Bone className="mt-3 h-4 w-3/5" />
            <Bone className="mt-6 h-14 w-full rounded-full" />
          </div>
        ) : web.isError ? (
          <Panel tone="plain" title="Couldn't check for an update.">
            <p className="mt-2 text-[16px] font-medium leading-snug">Check your connection and try again. The wallet keeps working.</p>
            {again}
          </Panel>
        ) : web.update ? (
          <Panel tone="shop" title="A new version is ready.">
            <p className="mt-2 text-[16px] font-medium leading-snug">This page was opened before it came out. Updating loads it; your wallet and money stay as they are.</p>
            <Button size="lg" className="mt-5 w-full" onClick={() => window.location.reload()}>
              Install update
            </Button>
          </Panel>
        ) : (
          <Panel
            tone="safe"
            title={
              <span className="flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#15151a] text-[#a5e6b2]">
                  <Glyph d={GLYPH.check} className="h-6 w-6" width={3.4} />
                </span>
                You have the latest version.
              </span>
            }
          >
            <p className="mt-3 text-[16px] font-medium leading-snug">The web wallet updates itself each time it is opened.</p>
            {again}
          </Panel>
        )}

        {/* ---- the phone app ---- */}
        {android ? (
          <Panel tone="receive" title="ReeF for Android" className="mt-2.5 @3xl:mt-3">
            <span aria-hidden className="absolute -bottom-24 right-6 h-[210px] w-[116px] rotate-6 rounded-[27px] bg-[#15151a] p-1.5">
              <span className="grid h-full place-items-start justify-center rounded-[21px] bg-[#74b8ff] pt-7">
                <ReefMark size={42} tone="current" />
              </span>
            </span>
            <p className="mt-2 max-w-[440px] text-[16px] font-medium leading-snug">The same wallet as an app: it opens with the same passkey, so your money is already there.</p>
            <a href={android.url} rel="noopener" className="relative z-10 mt-5 inline-flex h-14 items-center justify-center gap-2.5 rounded-full bg-ink px-7 text-base font-bold text-on-ink transition-transform active:scale-[0.97]">
              <Glyph d={GLYPH.down} className="h-5 w-5" width={2.6} />
              Download
            </a>
            <p className="relative z-10 mt-4 max-w-[calc(100%-150px)] text-[14px] font-medium leading-snug">
              Version {android.version}
              {day(android.released) ? `, ${day(android.released)}` : ""}. It isn&apos;t in the Play Store yet, so Android will ask you to allow the install. Already have the app? Its own About screen offers the
              update.
            </p>
          </Panel>
        ) : null}

        <dl className="mt-5 px-1">
          <Fact label="Version">
            <span className="font-mono text-[15px]">{version}</span>
          </Fact>
          {day(BUILD_TIME) ? <Fact label="Released">{day(BUILD_TIME)}</Fact> : null}
          <Fact label="Network">{walletConfig?.network === "testnet" ? "Sui testnet" : "Sui"}</Fact>
          <Fact label="Made by">Divinity Labs</Fact>
        </dl>
        <div className="mt-4">
          <ToneLink tone="home" icon="about" href="/docs" line="What is live today, what is coming, and how it is built">
            How ReeF works
          </ToneLink>
        </div>
      </Job>
    </JobPage>
  );
}
