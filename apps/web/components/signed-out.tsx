"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { apart, below, ems } from "@/lib/big-type";
import { CARDS } from "@/lib/cards";
import type { Tone } from "@/lib/tones";
import type { DocsPictureOf } from "./docs-pictures";
import { Job, JobPage } from "./job";
import { PasskeySignIn } from "./passkey-sign-in";
import { ReefMark } from "./reef-mark";

const DocsPicture = dynamic(() => import("./docs-pictures").then((m) => m.DocsPicture).catch(() => () => null), { ssr: false });

/** What the page is about, drawn, beside the words where there is room. A phone never fetches it. */
function Beside({ of }: { of: DocsPictureOf }) {
  const [room, setRoom] = useState(false);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1100px)");
    const look = () => setRoom(wide.matches);
    look();
    wide.addEventListener("change", look);
    return () => wide.removeEventListener("change", look);
  }, []);
  return <div className="hidden min-[1100px]:block">{room ? <DocsPicture of={of} /> : null}</div>;
}

/** A few words as large as the page has room for, a line each. */
export function DoorWords({ words }: { words: readonly string[] }) {
  const height = apart([...words]);
  // Their size is worked out in globals.css (.door-words) from how wide the longest line is, and how many lines there are.
  const size = { "--wide": (98 / Math.max(...words.map(ems))).toFixed(2), "--lines": (words.length * height).toFixed(3) } as CSSProperties;
  return (
    <p aria-hidden className="door-words font-black tracking-[-0.018em]" style={{ ...size, lineHeight: height.toFixed(3), paddingBottom: `${below(words.at(-1) ?? "", height).toFixed(3)}em` }}>
      {words.map((w) => (
        <span key={w} className="block">
          {w}
        </span>
      ))}
    </p>
  );
}

/** A page that is about your own wallet, for someone who hasn't opened one here: what it is, very large, and the way in. */
export function SignedOut({ tone, words, title, children, note, picture }: { tone: Tone; /** what it is, a line each */ words: readonly string[]; title: string; children: ReactNode; note?: ReactNode; picture?: DocsPictureOf }) {
  return (
    <JobPage href="">
      <Job
        tone={tone}
        title={title}
        quiet
        full
        top={
          <>
            <p className="flex items-center gap-2.5 text-[24px] font-black tracking-[-0.03em]">
              <ReefMark size={34} tone="current" /> ReeF
            </p>
            <div className={picture ? "mt-auto grid items-end gap-x-12 pt-10 min-[1100px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" : "mt-auto pt-10"}>
              <div className="@container">
                <DoorWords words={words} />
                <p className="mt-5 max-w-[560px] text-[19px] font-bold leading-snug">{children}</p>
                {note ? <p className="mt-1 max-w-[560px] text-[15px] font-medium">{note}</p> : null}
                <div className="mt-5 max-w-[560px]">
                  <PasskeySignIn size="lg" look="open" />
                </div>
              </div>
              {picture ? <Beside of={picture} /> : null}
            </div>
          </>
        }
      />
    </JobPage>
  );
}

/** The wallet's pages that are worth opening before there is a wallet, and what each one's drawing is. */
const DOORS = { add: "add", cashout: "cashout", earn: "earn", invite: "invite", link: "links", receive: "receive", send: "people", shop: "shops", swap: "swap" } as const satisfies Partial<Record<keyof typeof CARDS, DocsPictureOf>>;

/**
 * One of the wallet's pages, for someone with no wallet open here. It says what
 * the link to it said, and the address stays, so the page itself opens as soon
 * as they have one.
 */
export function Door({ to }: { to: keyof typeof DOORS }) {
  const { tone, name, says, text } = CARDS[to];
  return (
    <SignedOut tone={tone} title={name} words={says} picture={DOORS[to]}>
      {text}
    </SignedOut>
  );
}
