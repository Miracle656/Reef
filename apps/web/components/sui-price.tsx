"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, fetchWithin } from "@umbra/core";
import { cn } from "@/lib/utils";

/**
 * SUI's price over time, small on the wallet's Swap tile and large on the
 * coin's own page. Both read the same answer from /api/chart. Display only:
 * nothing that moves money is worked out from it.
 */
export type Points = [ms: number, price: number][];
export type Range = "1h" | "1d" | "1w" | "1m";

export function useSuiPrices(range: Range, on = true) {
  return useQuery({
    queryKey: ["sui-chart", range],
    enabled: on,
    staleTime: 60_000,
    // The line for the last choice stays, faded, until the next one is here.
    placeholderData: (before: Points | undefined) => before,
    queryFn: async (): Promise<Points> => {
      const res = await fetchWithin(ANSWER_MS, `/api/chart?range=${range}`);
      if (!res.ok) throw new Error("The chart can't be loaded right now.");
      return ((await res.json()) as { points: Points }).points;
    },
  });
}

/** A small price line with nothing around it; `area` shades what is under it. */
export function Spark({ points, className = "", area = false }: { points: Points; className?: string; area?: boolean }) {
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

// ---- the large one ---------------------------------------------------------------

/** Room over the line for the highest price, and under it for the lowest. */
const TOP = 38;
const FOOT = 44;

/** The line from edge to edge, with what is under it a shade darker down to the bottom. */
function Drawing({ d }: { d: string }) {
  return (
    <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-x-0 w-full overflow-visible" style={{ top: TOP, height: `calc(100% - ${TOP + FOOT}px)` }}>
      <path d={`${d} V2000 H0 Z`} fill="currentColor" opacity="0.13" />
      <path d={d} fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * The price drawn as large as its place. A finger along it, the mouse over it
 * or the arrow keys pick a moment (`at`), and the page says what the price was.
 */
export function PriceChart({
  points,
  at,
  onAt,
  label,
  say,
  money,
  className = "",
}: {
  points: Points;
  at: number | null;
  onAt: (at: number | null) => void;
  /** what the chart shows, for someone who can't see it */
  label: string;
  /** one moment in words */
  say: (at: number) => string;
  money: (price: number) => string;
  className?: string;
}) {
  const held = useRef(false);
  const last = points.length - 1;
  const prices = points.map((p) => p[1]);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const x = (i: number) => (i / last) * 100;
  const y = (price: number) => (hi === lo ? 50 : (1 - (price - lo) / (hi - lo)) * 100);

  const look = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    onAt(Math.round(Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1) * last));
  };
  const step = (e: KeyboardEvent) => {
    // With one of these it is the browser's own: back, or forward.
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const from = at ?? last;
    const to = { ArrowLeft: from - 1, ArrowDown: from - 1, ArrowRight: from + 1, ArrowUp: from + 1, PageDown: from - 10, PageUp: from + 10, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onAt(Math.min(Math.max(to, 0), last));
  };
  /** Over or under the point it names, and never cut by the edge. */
  const mark = (i: number) => ({ left: `clamp(48px, ${x(i).toFixed(2)}%, calc(100% - 48px))` });
  const price = at === null ? null : (points[at]?.[1] ?? null);

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={at ?? last}
      aria-valuetext={say(at ?? last)}
      onKeyDown={step}
      onBlur={() => onAt(null)}
      onPointerDown={(e) => {
        held.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        look(e);
      }}
      onPointerMove={(e) => {
        if (held.current || e.pointerType === "mouse") look(e);
      }}
      onPointerUp={(e) => {
        held.current = false;
        if (e.pointerType !== "mouse") onAt(null);
      }}
      onPointerCancel={() => {
        held.current = false;
        onAt(null);
      }}
      onPointerLeave={() => {
        if (!held.current) onAt(null);
      }}
      // pan-y: a finger moving down the page still scrolls it.
      className={cn("relative cursor-crosshair touch-pan-y select-none overflow-hidden focus-visible:outline-[3px] focus-visible:-outline-offset-[6px] focus-visible:outline-current", className)}
    >
      <Drawing d={points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(2)} ${y(p[1]).toFixed(2)}`).join(" ")} />
      <span className="absolute top-2 -translate-x-1/2 whitespace-nowrap text-[15px] font-bold" style={mark(prices.indexOf(hi))}>
        {money(hi)}
      </span>
      {hi > lo ? (
        <span className="absolute bottom-2.5 -translate-x-1/2 whitespace-nowrap text-[15px] font-bold" style={mark(prices.indexOf(lo))}>
          {money(lo)}
        </span>
      ) : null}
      {at !== null && price !== null ? (
        <span aria-hidden className="absolute inset-y-0 w-0" style={{ left: `clamp(11px, ${x(at).toFixed(2)}%, calc(100% - 11px))` }}>
          <span className="absolute inset-y-0 -left-px w-0.5 bg-current opacity-35" />
          <span className="absolute -left-[11px] h-[22px] w-[22px] -translate-y-1/2 rounded-full border-[6px] border-[#15151a] bg-[#f6f5f1]" style={{ top: `calc(${TOP}px + (100% - ${TOP + FOOT}px) * ${(y(price) / 100).toFixed(4)})` }} />
        </span>
      ) : null}
    </div>
  );
}

/** A price that doesn't move: a dollar coin's. */
export const FlatLine = ({ className = "" }: { className?: string }) => (
  <div aria-hidden className={cn("relative overflow-hidden", className)}>
    <Drawing d="M0 0 L100 0" />
  </div>
);
