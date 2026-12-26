"use client";

import { useEffect, useState } from "react";
import { GLYPH, Glyph } from "@/components/glyph";

const slides = () => Array.from(document.querySelectorAll<HTMLElement>("[data-slide]"));
/** The slide in the middle of the screen, from 0. */
const current = () => {
  const mid = window.innerHeight / 2;
  const i = slides().findIndex((s) => {
    const r = s.getBoundingClientRect();
    return r.top <= mid && r.bottom > mid;
  });
  return i < 0 ? 0 : i;
};
/** Moves `step` slides on; false when there is none there. */
const go = (step: number) => {
  const next = slides()[current() + step];
  next?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  return Boolean(next);
};

/** Arrow keys, space, Page Up and Page Down move one slide, and so do the two buttons beside the count. */
export function DeckKeys({ total }: { total: number }) {
  const [at, setAt] = useState(1);
  useEffect(() => {
    const onScroll = () => setAt(current() + 1);
    const onKey = (e: KeyboardEvent) => {
      // Space presses what has the focus, and a held Ctrl or Command is the browser's own shortcut.
      if (e.ctrlKey || e.metaKey || e.altKey || (e.key === " " && (e.target as Element).closest("a,button"))) return;
      const step = ["ArrowDown", "ArrowRight", "PageDown", " "].includes(e.key) ? 1 : ["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key) ? -1 : 0;
      if (step && go(step)) e.preventDefault();
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  const button = "grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-white/15 disabled:opacity-30";
  return (
    <div className="fixed bottom-[max(16px,env(safe-area-inset-bottom))] right-4 z-30 flex items-center rounded-full bg-[#15151a] p-1.5 text-[16px] font-bold text-[#f6f5f1] shadow-[0_0_0_3px_#f6f5f1] lg:right-6">
      <button type="button" aria-label="Slide before" disabled={at === 1} onClick={() => go(-1)} className={button}>
        <Glyph d={GLYPH.up} />
      </button>
      <span className="min-w-[64px] text-center" aria-live="polite">
        <span className="sr-only">Slide </span>
        {at} of {total}
      </span>
      <button type="button" aria-label="Next slide" disabled={at === total} onClick={() => go(1)} className={button}>
        <Glyph d={GLYPH.down} />
      </button>
    </div>
  );
}
