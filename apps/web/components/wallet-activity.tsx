"use client";

import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { wallet, type activity } from "@umbra/core";
import { Spinner } from "./ui";

type Wire = Omit<activity.ActivityItem, "changes"> & { changes: { symbol: string; decimals: number; amount: string }[] };

/** The wallet's history from /api/activity, a page at a time (newest first). */
function useActivity(address: string, network: string) {
  return useInfiniteQuery({
    queryKey: ["wallet-activity", network, address],
    staleTime: 15_000,
    refetchInterval: 45_000,
    initialPageParam: null as string | null,
    getNextPageParam: (last: { older: string | null }) => last.older,
    queryFn: async ({ pageParam }): Promise<{ items: activity.ActivityItem[]; older: string | null }> => {
      const res = await fetch(`/api/activity?owner=${address}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ""}`);
      if (!res.ok) throw new Error("History can't be read right now.");
      const body = (await res.json()) as { items: Wire[]; older?: string | null };
      return { items: body.items.map((i) => ({ ...i, changes: i.changes.map((c) => ({ ...c, amount: BigInt(c.amount) })) })), older: body.older ?? null };
    },
  });
}

const TITLE: Record<activity.ActivityKind, string> = { in: "Received", out: "Sent", swap: "Swapped", fee: "Network fee", cashout: "Cashed out" };
const CHIP: Record<activity.ActivityKind, string> = {
  in: "bg-[#16c784] text-[#04240f]",
  out: "bg-coral text-[#15151a]",
  swap: "bg-aqua text-[#15151a]",
  fee: "bg-surface-muted text-ink-soft",
  cashout: "bg-sun text-[#15151a]",
};
const PATH: Record<activity.ActivityKind, string> = {
  in: "M12 5v14M6 13l6 6 6-6",
  out: "M12 19V5M6 11l6-6 6 6",
  swap: "M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7",
  fee: "M5 12h14",
  cashout: "M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18",
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The day a payment belongs under: Today, Yesterday, or its date. */
function dayOf(at: number | null): string {
  if (at === null) return "Earlier";
  const d = new Date(at);
  const now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

/** The time of day, for the line under a payment (its day is the heading above it). */
const timeOf = (at: number | null) => (at === null ? "" : new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));

function when(at: number | null): string {
  if (at === null) return "";
  const mins = Math.floor((Date.now() - at) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} hr ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

const amountText = (c: activity.ActivityChange, hidden: boolean) => {
  const size = c.amount < 0n ? -c.amount : c.amount;
  // small SUI amounts (fees) need more places than dollars do
  const places = c.symbol === "SUI" ? 4 : 2;
  return `${c.amount < 0n ? "−" : "+"}${hidden ? "••••" : wallet.formatAmount(size, c.decimals, places)} ${c.symbol}`;
};

/** "Activity": what came in, what went out, what was swapped. Each line opens its receipt on the public explorer. */
/**
 * `preview` is how many lines the wallet home shows, with a link to the page that has all of it.
 */
export function WalletActivity({ address, config, hidden, preview }: { address: string; config: wallet.WalletConfig; hidden: boolean; preview?: number }) {
  const history = useActivity(address, config.network);
  // A transaction that only cost its fee moved no money worth a line.
  const all = (history.data?.pages ?? []).flatMap((p) => p.items).filter((i) => i.kind !== "fee");
  const items = preview ? all.slice(0, preview) : all;

  return (
    <div id="activity" className="wtile rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-2">
      <div className="flex items-center justify-between px-3 pb-1 pt-3">
        <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">{preview ? "Activity" : "All activity"}</p>
        {preview && all.length > 0 ? (
          <Link href="/wallet/activity" className="text-[13px] font-bold text-accent hover:underline">
            See all
          </Link>
        ) : null}
      </div>
      {history.isLoading ? (
        <div className="flex items-center gap-2 p-4 text-sm text-ink-faint">
          <Spinner /> Loading your history…
        </div>
      ) : history.isError ? (
        <p className="p-4 text-sm text-ink-soft">
          Your history can&apos;t be read right now. Your money isn&apos;t affected.{" "}
          <button type="button" className="font-semibold underline" onClick={() => history.refetch()}>
            Try again
          </button>
        </p>
      ) : items.length === 0 ? (
        <p className="p-4 text-sm text-ink-soft">Nothing yet. Payments you get, send or swap will show up here.</p>
      ) : (
        items.map((item, index) => {
          const [first, second] = item.changes;
          const day = dayOf(item.at);
          const newDay = index === 0 || dayOf(items[index - 1]!.at) !== day;
          return (
            <div key={item.digest}>
              {newDay ? <p className="px-3 pb-1 pt-3 text-[13px] font-bold text-ink-soft">{day}</p> : null}
            <a
              href={wallet.explorerTxUrl(config.network, item.digest)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3 rounded-[20px] px-3 py-3 transition-colors hover:bg-[color:color-mix(in_srgb,var(--ink)_5%,transparent)]"
            >
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${CHIP[item.kind]}`}>
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={PATH[item.kind]} />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-bold leading-tight">{TITLE[item.kind]}</span>
                <span className="block truncate text-xs text-ink-faint">
                  {item.kind === "cashout" ? "To your bank · " : item.counterparty ? `${item.kind === "in" ? "From" : "To"} ${short(item.counterparty)} · ` : ""}
                  {day === "Today" ? when(item.at) : timeOf(item.at)}
                </span>
              </span>
              <span className="text-right">
                {first ? <span className={`block text-[15px] font-bold leading-tight ${first.amount > 0n ? "text-[#16c784]" : ""}`}>{amountText(first, hidden)}</span> : null}
                {second ? <span className="block font-mono text-xs text-ink-faint">{amountText(second, hidden)}</span> : null}
              </span>
            </a>
            </div>
          );
        })
      )}
      {!preview && items.length > 0 ? (
        history.hasNextPage ? (
          <button
            type="button"
            onClick={() => history.fetchNextPage()}
            disabled={history.isFetchingNextPage}
            className="mx-auto my-2 flex h-11 items-center gap-2 rounded-full bg-surface-muted px-6 text-sm font-bold disabled:opacity-60"
          >
            {history.isFetchingNextPage ? <Spinner /> : null}
            {history.isFetchingNextPage ? "Loading…" : "Show older"}
          </button>
        ) : (
          <p className="px-3 py-3 text-center text-xs text-ink-faint">That is everything.</p>
        )
      ) : null}
    </div>
  );
}
