"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSocialAccount } from "@/lib/account";
import { useYourApps } from "@/lib/miniapp-panel";
import { useProfile } from "@/lib/people";
import { TONE } from "@/lib/tones";
import { cn, scrollerOf } from "@/lib/utils";
import { ComposerBlock } from "./compose-box";
import { Feed } from "./feed";
import { FeedPreviewNote, FeedState, useFeedReady } from "./feed-ready";
import { Big, GLYPH, Glyph, GoLink, Job, JobPage, Tabs } from "./job";
import { MiniAppGrid } from "./miniapp-grid";
import { PersonRow, useNewPeople } from "./people";
import { useUnreadNotifs } from "./side-rail";
import { SignedOut } from "./signed-out";
import { Bone } from "./skeleton";

/** The feed's home: what people are posting, and a box to post in. */
export function FeedHome() {
  // The account lives in the browser: until this has been drawn there, nobody is told to sign in.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const account = useSocialAccount();
  if (mounted && !account)
    return (
      <SignedOut tone="feed" words={["The", "feed"]} title="The feed" picture="feed" note="A preview on Sui's test network: posts and profiles may be reset. It never touches your money.">
        Open your wallet to see it. Your wallet is your account here too: pick a name and you&apos;re in.
      </SignedOut>
    );
  return <Open address={mounted ? account?.address : undefined} />;
}

type Side = "all" | "following";

function Open({ address }: { address: string | undefined }) {
  const [side, setSide] = useState<Side>("all");
  const mine = useProfile(address);
  const ready = useFeedReady();
  const nobody = mine.data === null;
  const people = useNewPeople(3);
  const canPost = ready.data?.canPost !== false;
  const steer = (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        {nobody ? (
          <p className="text-[17px] font-bold">Everyone&apos;s posts</p>
        ) : (
          <Tabs<Side>
            label="Whose posts"
            value={side}
            onChange={setSide}
            options={[
              { value: "all", show: "Everyone" },
              { value: "following", show: "Following" },
            ]}
          />
        )}
      </div>
      {/* On a phone the bar at the bottom is the wallet's, so the feed's other two places are here. */}
      <Link href="/search" aria-label="Search" className={ROUND}>
        <Glyph d={GLYPH.search} className="h-[22px] w-[22px]" />
      </Link>
      <Bell address={address} />
    </div>
  );

  return (
    <JobPage href="">
      <ComesBack about={side}>{steer}</ComesBack>
      <Job
        tone="feed"
        title="The feed"
        quiet
        list
        bar={steer}
        top={
          <>
            <div aria-hidden>
              <Big text="The feed" max={220} />
            </div>
            <FeedPreviewNote className="mt-2 max-w-[560px]" />
            <div className="hidden @3xl:block">
              {people.length > 0 ? (
                <section className="mt-7">
                  <h2 className="mb-2.5 text-[18px] font-black tracking-[-0.02em]">Who to follow</h2>
                  <ul className="space-y-2">
                    {people.map((p) => (
                      <PersonRow key={p.id} person={p} />
                    ))}
                  </ul>
                </section>
              ) : null}
              <YourApps />
            </div>
          </>
        }
      >
        <div className="space-y-3">
          <FeedState />
          {!address || mine.isPending ? (
            <Bone className="h-[104px] w-full rounded-[28px]" />
          ) : !canPost ? null : nobody ? (
            <Join />
          ) : (
            <ComposerBlock lean />
          )}
          <Feed scope={nobody ? "all" : side} between={people.length > 0 ? <NewHere people={people} /> : null} />
        </div>
      </Job>
    </JobPage>
  );
}

/** Past this the bar at the top is out of sight. */
const GONE = 140;

/**
 * On a phone, what the feed is steered with comes back as soon as somebody
 * scrolls up, from however far down they are. What it chose is read from the
 * top.
 */
function ComesBack({ about, children }: { /** what is chosen in it */ about: string; children: ReactNode }) {
  const here = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const box = scrollerOf(here.current);
    if (!box) return;
    let was = box.scrollTop;
    const moved = () => {
      // Pulled past its ends, a page springs back by itself.
      const at = Math.max(0, Math.min(box.scrollTop, box.scrollHeight - box.clientHeight));
      if (at > GONE && Math.abs(at - was) < 10) return;
      setOn(at > GONE && at < was);
      was = at;
    };
    box.addEventListener("scroll", moved, { passive: true });
    return () => box.removeEventListener("scroll", moved);
  }, []);
  const first = useRef(about);
  useEffect(() => {
    if (first.current === about) return;
    first.current = about;
    scrollerOf(here.current)?.scrollTo({ top: 0 });
  }, [about]);
  return (
    <div ref={here} className="sticky top-0 z-20 h-0 md:hidden">
      <div aria-hidden={!on} className={cn("on-tint rounded-b-[26px] px-4 pb-3 pt-3 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.55)] transition-[transform,visibility] duration-300 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none", !on && "invisible -translate-y-[calc(100%+12px)]")} style={{ background: TONE.feed }}>
        {children}
      </div>
    </div>
  );
}

const ROUND = "relative grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-black/10 transition-transform active:scale-90 md:hidden";

function Bell({ address }: { address: string | undefined }) {
  const unread = useUnreadNotifs(address);
  return (
    <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} className={ROUND}>
      <Glyph d={GLYPH.bell} className="h-[22px] w-[22px]" />
      {unread ? <span className="absolute -right-0.5 -top-0.5 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-ink px-1 text-[12px] font-black leading-none text-on-ink">{unread > 9 ? "9+" : unread}</span> : null}
    </Link>
  );
}

/** Somebody with a wallet and no name here yet. They can read; to do more, they pick one. */
const Join = () => (
  <section className="on-tint overflow-clip rounded-[28px] bg-[#ffd166] p-5 pb-6">
    <h2 className="text-[clamp(38px,11.5vw,60px)] font-black leading-[0.92] tracking-[-0.03em] @3xl:text-[52px]">Pick a name to join in</h2>
    <p className="mt-3 text-[17px] font-medium leading-snug">Claim a handle and set up your profile to post and follow. It costs nothing.</p>
    <GoLink href="/onboarding" className="mt-5">
      Set up profile
    </GoLink>
  </section>
);

/** Who to follow, on a phone: among the posts. Where there is room they are on the left. */
const NewHere = ({ people }: { people: ReturnType<typeof useNewPeople> }) => (
  <section className="py-3">
    <h2 className="mb-2.5 text-[22px] font-black tracking-[-0.025em]">Who to follow</h2>
    <ul className="space-y-2">
      {people.map((p) => (
        <PersonRow key={p.id} person={p} />
      ))}
    </ul>
  </section>
);

/** The mini apps opened before, then the listed ones. */
function YourApps() {
  const origins = useYourApps();
  if (origins.length === 0) return null;
  return (
    <section className="mt-7">
      <h2 className="mb-3 flex items-baseline justify-between gap-3 text-[18px] font-black tracking-[-0.02em]">
        Your apps
        <Link href="/apps" className="text-[15px] font-bold underline decoration-2 underline-offset-4">
          All apps
        </Link>
      </h2>
      <MiniAppGrid origins={origins.slice(0, 4)} />
    </section>
  );
}
