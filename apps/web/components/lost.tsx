import type { ReactNode } from "react";
import { TONE, type Tone } from "@/lib/tones";
import { ReefMark } from "./reef-mark";

/** A whole page for when there is nothing else to show: very large words, a sentence, and the ways on. It uses no nav bar and reads nothing, so it still works when the rest of the page doesn't. */
export function Lost({ tone, words, children, actions }: { tone: Tone; /** a line each */ words: readonly string[]; children: ReactNode; actions: ReactNode }) {
  return (
    <main className="on-tint relative flex min-h-dvh flex-col justify-between gap-12 overflow-clip px-5 pb-10 pt-5 md:px-12 md:pb-14 md:pt-9" style={{ background: TONE[tone] }}>
      <a href="/" aria-label="ReeF home" className="flex w-fit items-center gap-2.5 text-[25px] font-black tracking-[-0.045em]">
        <ReefMark size={34} tone="current" /> ReeF
      </a>
      <div>
        <h1 className="pb-[0.1em] text-[clamp(76px,min(23vw,26dvh),320px)] font-black leading-[0.84] tracking-[-0.018em]">
          {words.map((w) => (
            <span key={w} className="block">
              {w}{" "}
            </span>
          ))}
        </h1>
        <p className="mt-4 max-w-[620px] text-[19px] font-bold leading-[1.25] tracking-[-0.015em] md:text-[25px]">{children}</p>
        <div className="mt-7 flex flex-wrap gap-2.5">{actions}</div>
      </div>
    </main>
  );
}

/** The two looks of a way on. Plain links and buttons, so they work whatever else has stopped. */
export const WAY = "inline-flex h-14 items-center rounded-full px-7 text-[17px] font-bold transition-transform active:scale-95 bg-ink text-on-ink";
export const WAY_QUIET = "inline-flex h-14 items-center rounded-full px-7 text-[17px] font-bold transition-transform active:scale-95 bg-surface-muted";
