import { cn } from "@/lib/utils";

/**
 * What shows while something is being read: grey shapes where the real thing
 * will be, so the page keeps its layout and nothing jumps when the numbers
 * arrive. For anything that is loading; a button busy with what was just
 * clicked keeps its own spinner.
 */

/** One grey shape. Size it with classes (`h-4 w-24`). */
export function Bone({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block animate-pulse rounded-lg bg-ink/10", className)} />;
}

/** Rows of a list still loading: a round icon, two lines, and an amount on the right. Fits the coin list and the history. */
export function RowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-3">
          <Bone className="h-11 w-11 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Bone className={cn("h-3.5", i % 2 ? "w-1/2" : "w-3/5")} />
            <Bone className="h-2.5 w-1/3" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <Bone className="h-3.5 w-16" />
            <Bone className="h-2.5 w-11" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A whole wallet page still loading: a heading, a tall card, then a list. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="mx-auto max-w-xl space-y-4">
      <div className="flex h-11 items-center justify-between">
        <Bone className="h-11 w-11 rounded-full" />
        <Bone className="h-4 w-24" />
        <span className="w-11" />
      </div>
      <Bone className="h-40 w-full rounded-[28px]" />
      <div className="rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-2">
        <RowsSkeleton rows={4} />
      </div>
    </div>
  );
}

/** A price chart still loading, in the place the line will take. */
export function ChartSkeleton({ className }: { className?: string }) {
  return (
    <div role="status" aria-label="Loading the chart" className={cn("flex items-end gap-1", className)}>
      {[38, 46, 42, 54, 48, 60, 52, 66, 58, 70, 62, 76].map((h, i) => (
        <span key={i} aria-hidden className="block flex-1 animate-pulse rounded-t-lg bg-ink/10" style={{ height: `${h}%` }} />
      ))}
    </div>
  );
}
