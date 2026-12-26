"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";

/**
 * The pieces that give the wallet home its own face: water that moves under
 * the balance, a number that counts up to it, a line for today's SUI price,
 * and the sheet every action opens in.
 */

const WAVE = "M0 60 C150 20 450 100 600 60 C750 20 1050 100 1200 60 V140 H0Z";

/** Three layers of slow water along the bottom of the hero. Decoration only. */
export function Waves() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-32 overflow-hidden">
      {[
        { cls: "reef-tide reef-wave-a", h: "h-28", dur: "19s" },
        { cls: "reef-tide reef-wave-b", h: "h-24", dur: "13s" },
        { cls: "reef-tide reef-wave-c", h: "h-16", dur: "9s" },
      ].map((w) => (
        <svg key={w.cls} className={`absolute bottom-0 left-0 w-[200%] ${w.h} ${w.cls}`} style={{ animationDuration: w.dur }} viewBox="0 0 2400 140" preserveAspectRatio="none">
          <path d={WAVE} fill="currentColor" />
          <path d={WAVE} fill="currentColor" transform="translate(1200 0)" />
        </svg>
      ))}
    </div>
  );
}

/**
 * Count up to `target` once, the first time there is a number to show. Later
 * changes (a refreshed balance) just show: money shouldn't keep spinning.
 */
export function useCountUp(target: bigint | null): bigint | null {
  const [shown, setShown] = useState<bigint | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (target === null) return;
    if (done.current || target === 0n || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      done.current = true;
      setShown(target);
      return;
    }
    done.current = true;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min((now - start) / 800, 1);
      const eased = 1 - (1 - t) ** 3;
      setShown(t >= 1 ? target : (target * BigInt(Math.round(eased * 1000))) / 1000n);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

/** SUI's price over the last day, from /api/chart (shared with the coin page's chart). */
export function useSuiDay(on: boolean) {
  return useQuery({
    queryKey: ["sui-chart", "1d"],
    enabled: on,
    staleTime: 60_000,
    queryFn: async (): Promise<[number, number][]> => {
      const res = await fetch("/api/chart?range=1d");
      if (!res.ok) throw new Error("no chart");
      return ((await res.json()) as { points: [number, number][] }).points;
    },
  });
}

/** A small price line with nothing around it; `area` shades what is under it. */
export function Spark({ points, className = "", area = false }: { points: [number, number][]; className?: string; area?: boolean }) {
  if (points.length < 2) return null;
  const prices = points.map((p) => p[1]);
  const lo = Math.min(...prices);
  const span = Math.max(...prices) - lo || 1;
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"}${((i / (points.length - 1)) * 100).toFixed(1)} ${(3 + (1 - (p[1] - lo) / span) * 30).toFixed(1)}`).join(" ");
  return (
    <svg aria-hidden viewBox="0 0 100 36" preserveAspectRatio="none" className={className}>
      {area ? <path d={`${d} V36 H0 Z`} fill="currentColor" opacity="0.13" /> : null}
      <path d={d} fill="none" stroke="currentColor" strokeWidth={area ? 3.5 : 2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * Where an action happens: a sheet that rises from the bottom of a phone, or
 * sits in the middle of a wider screen. Closes on the backdrop, the handle's
 * button, or Escape.
 */
export function Sheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // The page behind stays where it is while the sheet is up.
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = was;
    };
  }, [open, onClose]);
  if (!open) return null;
  // On the page itself, not where it is written: a card with a frosted or moving
  // ancestor would otherwise trap it, and it would open inside that card.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-label={label}>
      <button type="button" aria-label="Close" onClick={onClose} className="reef-fade absolute inset-0 cursor-default bg-black/45 backdrop-blur-md" />
      <div className="reef-sheet relative max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-[32px] bg-background px-3 pb-8 pt-2 shadow-[0_-20px_60px_rgba(0,0,0,0.35)] md:rounded-[32px] md:pb-3">
        <div className="sticky top-0 z-10 -mx-3 mb-1 flex items-center justify-center bg-[color:color-mix(in_srgb,var(--background)_88%,transparent)] px-3 pb-2 pt-1 backdrop-blur-md">
          <span aria-hidden className="h-1.5 w-11 rounded-full bg-[color:color-mix(in_srgb,var(--ink)_22%,transparent)]" />
          <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 grid h-9 w-9 place-items-center rounded-full bg-surface-muted text-ink">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
