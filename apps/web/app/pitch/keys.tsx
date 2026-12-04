"use client";

import { useEffect, useState } from "react";

/** Arrow keys, space and Page Up/Down move one slide; the counter says where you are. */
export function DeckKeys({ total }: { total: number }) {
  const [at, setAt] = useState(1);
  useEffect(() => {
    const slides = () => Array.from(document.querySelectorAll<HTMLElement>("[data-slide]"));
    const current = () => {
      const mid = window.innerHeight / 2;
      const i = slides().findIndex((s) => {
        const r = s.getBoundingClientRect();
        return r.top <= mid && r.bottom > mid;
      });
      return i < 0 ? 0 : i;
    };
    const onScroll = () => setAt(current() + 1);
    const onKey = (e: KeyboardEvent) => {
      const step = ["ArrowDown", "ArrowRight", "PageDown", " "].includes(e.key) ? 1 : ["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key) ? -1 : 0;
      if (!step) return;
      const next = slides()[current() + step];
      if (!next) return;
      e.preventDefault();
      next.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <div className="pd-count" aria-hidden>
      {String(at).padStart(2, "0")} / {String(total).padStart(2, "0")}
    </div>
  );
}
