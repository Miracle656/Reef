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

/** A form still loading inside its card: coin choices, an amount, a field and the button. */
export function FormSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="rounded-[26px] border border-[color:var(--glass-border)] bg-surface p-5">
      <Bone className="h-6 w-28" />
      <div className="mt-5 flex gap-2">
        <Bone className="h-9 w-[70px] rounded-full" />
        <Bone className="h-9 w-[84px] rounded-full" />
        <Bone className="h-9 w-14 rounded-full" />
      </div>
      <Bone className="mt-6 h-2.5 w-20" />
      <Bone className="mt-2 h-12 w-full rounded-2xl" />
      <Bone className="mt-5 h-2.5 w-10" />
      <Bone className="mt-2 h-12 w-full rounded-2xl" />
      <Bone className="mt-6 h-12 w-full rounded-full" />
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

/** A price chart still loading. */
export function ChartSkeleton({ className }: { className?: string }) {
  return (
    <div role="status" aria-label="Loading the chart" className={cn("flex h-[218px] flex-col justify-end gap-3 py-3", className)}>
      <div className="flex flex-1 items-end gap-1.5">
        {[38, 52, 44, 60, 48, 70, 58, 76, 64, 82, 72, 90].map((h, i) => (
          <span key={i} aria-hidden className="block flex-1 animate-pulse rounded-md bg-ink/10" style={{ height: `${h}%` }} />
        ))}
      </div>
      <Bone className="h-2.5 w-full" />
    </div>
  );
}
