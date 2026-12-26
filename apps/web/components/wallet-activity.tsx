"use client";

import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { cashout, wallet, type activity } from "@umbra/core";
import { useReceiptSheet } from "./receipt-sheet";
import { RowsSkeleton } from "./skeleton";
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

/** A claim link's lines say so, instead of "Sent to 0x…" for an address nobody recognises. */
const LINK_TITLE: Record<NonNullable<activity.ActivityItem["link"]>["role"], string> = { made: "Sent with a link", claimed: "Claimed from a link", returned: "Taken back from a link" };
const LINK_PATH = "M10 13.5a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.200 1.200M14 10.500a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.200-1.200";

const titleOf = (item: activity.ActivityItem) => (item.link ? LINK_TITLE[item.link.role] : TITLE[item.kind]);
const chipOf = (item: activity.ActivityItem) => (item.link ? "bg-mint text-[#04240f]" : CHIP[item.kind]);
const pathOf = (item: activity.ActivityItem) => (item.link ? LINK_PATH : PATH[item.kind]);

/** Who was on the other side, in a few words; "" when there is nobody to name. */
function whoOf(item: activity.ActivityItem): string {
  if (item.kind === "cashout") return "To your bank";
  // The address on the other side is the link's own, which nobody would recognise. Nor is the wallet a link names proof of who sent it.
  if (item.link) return "";
  return item.counterparty ? `${item.kind === "in" ? "From" : "To"} ${short(item.counterparty)}` : "";
}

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

/**
 * A line of history. A cash-out opens ReeF's own receipt; everything else opens
 * the transaction on the public explorer.
 */
function Line({ href, onOpen, label, className, children }: { href: string; onOpen?: () => void; label?: string; className: string; children: React.ReactNode }) {
  return onOpen ? (
    <button type="button" onClick={onOpen} aria-label={label} className={`w-full text-left ${className}`}>
      {children}
    </button>
  ) : (
    <a href={href} target="_blank" rel="noreferrer" aria-label={label} className={className}>
      {children}
    </a>
  );
}

const hide = (amount: string, hidden: boolean) => (hidden ? amount.replace(/[\d,.]+/, "••••") : amount);

/**
 * "Activity": what came in, what went out, what was swapped.
 * `preview` is how many lines the wallet home shows, with a link to the page that has all of it.
 */
export function WalletActivity({ address, config, hidden, preview }: { address: string; config: wallet.WalletConfig; hidden: boolean; preview?: number }) {
  const history = useActivity(address, config.network);
  // A transaction that only cost its fee moved no money worth a line.
  const all = (history.data?.pages ?? []).flatMap((p) => p.items).filter((i) => i.kind !== "fee");
  const items = preview ? all.slice(0, preview) : all;
  const receipts = useReceiptSheet(address, config.network);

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
        <RowsSkeleton rows={preview ?? 7} />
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
          const receipt = receipts.receiptFor(item);
          const paid = receipt ? cashout.receiptRow(receipt) : null;
          return (
            <div key={item.digest}>
              {newDay ? <p className="px-3 pb-1 pt-3 text-[13px] font-bold text-ink-soft">{day}</p> : null}
            <Line
              href={wallet.explorerTxUrl(config.network, item.digest)}
              onOpen={receipts.opens(item) ? () => receipts.show(item) : undefined}
              className="flex items-center gap-3 rounded-[20px] px-3 py-3 transition-colors hover:bg-[color:color-mix(in_srgb,var(--ink)_5%,transparent)]"
            >
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${chipOf(item)}`}>
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={pathOf(item)} />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] font-bold leading-tight">{paid ? paid.title : titleOf(item)}</span>
                <span className="block truncate text-xs text-ink-faint">
                  {paid ? `${paid.sub} · ` : whoOf(item) ? `${whoOf(item)} · ` : ""}
                  {day === "Today" ? when(item.at) : timeOf(item.at)}
                </span>
              </span>
              {paid ? (
                <span className="shrink-0 text-right">
                  <span className="block text-[15px] font-bold leading-tight tabular-nums">{hide(paid.naira, hidden)}</span>
                  <span className="block font-mono text-xs text-ink-faint">{hide(paid.dollars, hidden)}</span>
                </span>
              ) : (
                <span className="text-right">
                  {first ? <span className={`block text-[15px] font-bold leading-tight ${first.amount > 0n ? "text-[#16c784]" : ""}`}>{amountText(first, hidden)}</span> : null}
                  {second ? <span className="block font-mono text-xs text-ink-faint">{amountText(second, hidden)}</span> : null}
                </span>
              )}
            </Line>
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
      {receipts.sheet}
    </div>
  );
}

type Filter = "all" | "in" | "out" | "swap" | "cashout";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "in", label: "Received" },
  { id: "out", label: "Sent" },
  { id: "swap", label: "Swapped" },
  { id: "cashout", label: "Cashed out" },
];

/**
 * The Activity page: every payment, a card per day, with a choice of what to show.
 * On a wide screen the choice sits beside the list; on a phone it is a row of chips above it.
 */
export function ActivityHistory({ address, config, hidden }: { address: string; config: wallet.WalletConfig; hidden: boolean }) {
  const history = useActivity(address, config.network);
  const [filter, setFilter] = useState<Filter>("all");
  // A transaction that only cost its fee moved no money worth a line.
  const all = (history.data?.pages ?? []).flatMap((p) => p.items).filter((i) => i.kind !== "fee");
  const items = filter === "all" ? all : all.filter((i) => i.kind === filter);
  const count = (f: Filter) => (f === "all" ? all.length : all.filter((i) => i.kind === f).length);
  const receipts = useReceiptSheet(address, config.network);

  // payments grouped under the day they happened, in the order they came
  const days: { day: string; items: activity.ActivityItem[] }[] = [];
  for (const item of items) {
    const day = dayOf(item.at);
    const last = days[days.length - 1];
    if (last && last.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }

  const card = "wtile rounded-[28px] border border-[color:var(--glass-border)] bg-surface";

  return (
    <div className="lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:items-start lg:gap-5">
      <div role="radiogroup" aria-label="What to show" className={`-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1 lg:sticky lg:top-6 lg:mx-0 lg:mb-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:rounded-[28px] lg:border lg:border-[color:var(--glass-border)] lg:bg-surface lg:p-2`}>
        {FILTERS.map((f) => {
          const on = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setFilter(f.id)}
              className={`flex h-11 shrink-0 items-center gap-2.5 rounded-full px-4 text-[14.5px] font-bold transition-colors lg:rounded-[18px] lg:px-3 ${
                on ? "bg-ink text-on-ink" : "border border-[color:var(--glass-border)] bg-surface text-ink hover:bg-surface-muted lg:border-transparent lg:bg-transparent"
              }`}
            >
              {f.id === "all" ? null : (
                <span className={`hidden h-7 w-7 shrink-0 place-items-center rounded-full lg:grid ${CHIP[f.id]}`}>
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d={PATH[f.id]} />
                  </svg>
                </span>
              )}
              <span className="lg:flex-1 lg:text-left">{f.label}</span>
              {history.data ? <span className={`hidden text-[12.5px] tabular-nums lg:inline ${on ? "opacity-70" : "text-ink-faint"}`}>{count(f.id)}</span> : null}
            </button>
          );
        })}
      </div>

      <div className="space-y-4">
        {history.isLoading ? (
          <div className={`${card} p-2`}>
            <RowsSkeleton rows={7} />
          </div>
        ) : history.isError ? (
          <p className={`${card} p-5 text-sm text-ink-soft`}>
            Your history can&apos;t be read right now. Your money isn&apos;t affected.{" "}
            <button type="button" className="font-semibold underline" onClick={() => history.refetch()}>
              Try again
            </button>
          </p>
        ) : days.length === 0 ? (
          <p className={`${card} p-5 text-sm text-ink-soft`}>
            {all.length === 0
              ? "Nothing yet. Payments you get, send or swap will show up here."
              : history.hasNextPage
                ? "None of these in what is loaded so far. Show older to look further back."
                : "None of these yet."}
          </p>
        ) : (
          days.map((group) => (
            <section key={group.day} className={`${card} reef-rise p-2`}>
              <h2 className="flex items-baseline justify-between px-3 pb-1 pt-2.5">
                <span className="text-[15px] font-bold">{group.day}</span>
                <span className="text-xs text-ink-faint">
                  {group.items.length} {group.items.length === 1 ? "payment" : "payments"}
                </span>
              </h2>
              {group.items.map((item) => {
                const [first, second] = item.changes;
                const who = item.kind === "swap" ? "Inside your wallet" : whoOf(item);
                const time = group.day === "Today" ? when(item.at) : timeOf(item.at);
                const receipt = receipts.receiptFor(item);
                const paid = receipt ? cashout.receiptRow(receipt) : null;
                const title = paid ? paid.title : titleOf(item);
                const spoken = paid ? hide(paid.naira, hidden) : first ? amountText(first, hidden) : "";
                return (
                  <Line
                    key={item.digest}
                    href={wallet.explorerTxUrl(config.network, item.digest)}
                    onOpen={receipts.opens(item) ? () => receipts.show(item) : undefined}
                    label={`${title}${spoken ? " " + spoken : ""}. Open the receipt`}
                    className="group/row flex items-center gap-3 rounded-[20px] px-3 py-2.5 transition-colors hover:bg-[color:color-mix(in_srgb,var(--ink)_5%,transparent)]"
                  >
                    <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${chipOf(item)}`}>
                      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d={pathOf(item)} />
                      </svg>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-bold leading-tight">{title}</span>
                      <span className="block truncate text-xs text-ink-faint">
                        {paid ? paid.sub : who}
                        <span className="sm:hidden">{paid || who ? " · " : ""}{time}</span>
                      </span>
                    </span>
                    <span className="hidden w-24 shrink-0 text-right text-[13px] text-ink-faint sm:block">{time}</span>
                    {paid ? (
                      <span className="shrink-0 text-right sm:w-[8.5rem]">
                        <span className="block text-[15px] font-bold leading-tight tabular-nums">{hide(paid.naira, hidden)}</span>
                        <span className="block text-xs tabular-nums text-ink-faint">{hide(paid.dollars, hidden)}</span>
                      </span>
                    ) : (
                      <span className="shrink-0 text-right sm:w-[8.5rem]">
                        {first ? <span className={`block text-[15px] font-bold leading-tight tabular-nums ${first.amount > 0n ? "text-[#16c784]" : ""}`}>{amountText(first, hidden)}</span> : null}
                        {second ? <span className="block text-xs tabular-nums text-ink-faint">{amountText(second, hidden)}</span> : null}
                      </span>
                    )}
                    <svg className="hidden h-4 w-4 shrink-0 text-ink-faint opacity-0 transition-opacity group-hover/row:opacity-100 sm:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M7 17 17 7M8 7h9v9" />
                    </svg>
                  </Line>
                );
              })}
            </section>
          ))
        )}
        {all.length > 0 ? (
          history.hasNextPage ? (
            <button
              type="button"
              onClick={() => history.fetchNextPage()}
              disabled={history.isFetchingNextPage}
              className="mx-auto flex h-11 items-center gap-2 rounded-full border border-[color:var(--glass-border)] bg-surface px-6 text-sm font-bold disabled:opacity-60"
            >
              {history.isFetchingNextPage ? <Spinner /> : null}
              {history.isFetchingNextPage ? "Loading…" : "Show older"}
            </button>
          ) : (
            <p className="py-1 text-center text-xs text-ink-faint">That is everything.</p>
          )
        ) : null}
        {receipts.sheet}
      </div>
    </div>
  );
}
