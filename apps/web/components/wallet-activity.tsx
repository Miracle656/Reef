"use client";

import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { cashout, wallet, type activity } from "@umbra/core";
import { TONE } from "@/lib/tones";
import { Job, Pill } from "./job";
import { useReceiptSheet } from "./receipt-sheet";
import { RowsSkeleton } from "./skeleton";
import { Button, Spinner } from "./ui";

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
/** Each in the colour of its job, the same as its tile and its page. */
const CHIP: Record<activity.ActivityKind, string> = { in: TONE.receive, out: TONE.send, swap: TONE.swap, fee: TONE.plain, cashout: TONE.cashout };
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
const LINK_PATH = "M10 13.5a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10.5a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2";

const titleOf = (item: activity.ActivityItem) => (item.link ? LINK_TITLE[item.link.role] : TITLE[item.kind]);
const chipOf = (item: activity.ActivityItem) => (item.link ? TONE.link : CHIP[item.kind]);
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
    <button type="button" onClick={onOpen} aria-label={label} className={`w-[calc(100%+0.5rem)] text-left ${className}`}>
      {children}
    </button>
  ) : (
    <a href={href} target="_blank" rel="noreferrer" aria-label={label} className={className}>
      {children}
    </a>
  );
}

const hide = (amount: string, hidden: boolean) => (hidden ? amount.replace(/[\d,.]+/, "••••") : amount);

/** A payment: what it was, who with, when, and how much, in the colour of its job. */
function Payment({ item, time, hidden, network, receipts, who = whoOf(item) }: { item: activity.ActivityItem; time: string; hidden: boolean; network: wallet.WalletNetwork; receipts: ReturnType<typeof useReceiptSheet>; who?: string }) {
  const [first, second] = item.changes;
  const receipt = receipts.receiptFor(item);
  const paid = receipt ? cashout.receiptRow(receipt) : null;
  const title = paid ? paid.title : titleOf(item);
  const spoken = paid ? hide(paid.naira, hidden) : first ? amountText(first, hidden) : "";
  const under = [paid ? paid.sub : who, time].filter(Boolean).join(" · ");
  const amount = "block text-[17px] font-black leading-tight tracking-[-0.025em]";
  return (
    <Line
      href={wallet.explorerTxUrl(network, item.digest)}
      onOpen={receipts.opens(item) ? () => receipts.show(item) : undefined}
      label={`${title}${spoken ? " " + spoken : ""}${under ? `, ${under}` : ""}. Open the receipt`}
      className="-mx-1 flex items-center gap-3.5 rounded-[24px] px-2 py-2.5 transition-colors hover:bg-surface-muted"
    >
      <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full text-[#15151a]" style={{ background: chipOf(item) }}>
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d={pathOf(item)} />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-black leading-tight tracking-[-0.02em]">{title}</span>
        <span className="block truncate text-[14px] text-ink-soft">{under}</span>
      </span>
      {paid ? (
        <span className="shrink-0 text-right">
          <span className={amount}>{hide(paid.naira, hidden)}</span>
          <span className="block text-[14px] text-ink-soft">{hide(paid.dollars, hidden)}</span>
        </span>
      ) : (
        <span className="shrink-0 text-right">
          {first ? <span className={`${amount} ${first.amount > 0n ? "text-[#0b7a45] dark:text-[#2bd48f]" : ""}`}>{amountText(first, hidden)}</span> : null}
          {second ? <span className="block text-[14px] text-ink-soft">{amountText(second, hidden)}</span> : null}
        </span>
      )}
    </Line>
  );
}

/** Payments grouped under the day they happened, in the order they came. */
function byDay(items: activity.ActivityItem[]): { day: string; items: activity.ActivityItem[] }[] {
  const days: { day: string; items: activity.ActivityItem[] }[] = [];
  for (const item of items) {
    const day = dayOf(item.at);
    const last = days[days.length - 1];
    if (last && last.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return days;
}

const Unread = ({ onRetry }: { onRetry: () => void }) => (
  <div className="mt-3">
    <p className="text-[16px] leading-snug text-ink-soft">Your history can&apos;t be read right now. Your money isn&apos;t affected.</p>
    <Button variant="outline" className="mt-3" onClick={onRetry}>
      Try again
    </Button>
  </div>
);

/** "Activity" on the wallet home: the last few payments, with a link to the page that has all of them. */
export function WalletActivity({ address, config, hidden, preview }: { address: string; config: wallet.WalletConfig; hidden: boolean; preview: number }) {
  const history = useActivity(address, config.network);
  // A transaction that only cost its fee moved no money worth a line.
  const all = (history.data?.pages ?? []).flatMap((p) => p.items).filter((i) => i.kind !== "fee");
  const receipts = useReceiptSheet(address, config.network);

  return (
    <section id="activity">
      <div className="flex min-h-11 items-center justify-between gap-3 px-1">
        <h2 className="text-[28px] font-black leading-none tracking-[-0.045em]">Activity</h2>
        {all.length > 0 ? (
          <Link href="/wallet/activity" className="inline-flex h-11 items-center rounded-full bg-surface-muted px-5 text-[15px] font-bold transition-transform active:scale-95">
            See all
          </Link>
        ) : null}
      </div>
      {history.isLoading ? (
        <RowsSkeleton rows={preview} />
      ) : history.isError ? (
        <Unread onRetry={() => void history.refetch()} />
      ) : all.length === 0 ? (
        <p className="mt-3 px-1 text-[16px] leading-snug text-ink-soft">Nothing yet. Payments you get, send or swap will show up here.</p>
      ) : (
        byDay(all.slice(0, preview)).map((group) => (
          <div key={group.day}>
            <h3 className="px-1 pb-0.5 pt-3 text-[15px] font-bold text-ink-soft">{group.day}</h3>
            {group.items.map((item) => (
              <Payment key={item.digest} item={item} time={group.day === "Today" ? when(item.at) : timeOf(item.at)} hidden={hidden} network={config.network} receipts={receipts} />
            ))}
          </div>
        ))
      )}
      {receipts.sheet}
    </section>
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
 * The Activity page: every payment under its day, with a choice of what to show.
 * The choice sits on the colour: above the list on a phone, beside it on a wide screen.
 */
export function ActivityHistory({ address, config, hidden }: { address: string; config: wallet.WalletConfig; hidden: boolean }) {
  const history = useActivity(address, config.network);
  const [filter, setFilter] = useState<Filter>("all");
  // A transaction that only cost its fee moved no money worth a line.
  const all = (history.data?.pages ?? []).flatMap((p) => p.items).filter((i) => i.kind !== "fee");
  const items = filter === "all" ? all : all.filter((i) => i.kind === filter);
  const count = (f: Filter) => (f === "all" ? all.length : all.filter((i) => i.kind === f).length);
  const receipts = useReceiptSheet(address, config.network);
  const days = byDay(items);

  return (
    <Job
      tone="activity"
      title="Activity"
      list
      top={
        <div role="radiogroup" aria-label="What to show" className="flex flex-wrap gap-2 @3xl:flex-col @3xl:gap-1">
          {FILTERS.map((f) => {
            const on = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setFilter(f.id)}
                className={`flex h-11 items-center gap-3 rounded-full px-4 text-[15px] font-bold transition-[background-color,color,transform] active:scale-95 @3xl:h-auto @3xl:rounded-[24px] @3xl:px-5 @3xl:py-3 @3xl:text-[30px] @3xl:font-black @3xl:leading-none @3xl:tracking-[-0.045em] ${
                  on ? "bg-ink text-on-ink" : "bg-black/10 @3xl:bg-transparent @3xl:hover:bg-black/10"
                }`}
              >
                {f.label}
                {history.data ? <span className="hidden font-bold tracking-normal opacity-70 @3xl:ml-auto @3xl:inline @3xl:text-[16px]">{count(f.id)}</span> : null}
              </button>
            );
          })}
        </div>
      }
    >
      {history.isLoading ? (
        <RowsSkeleton rows={8} />
      ) : history.isError ? (
        <Unread onRetry={() => void history.refetch()} />
      ) : days.length === 0 ? (
        <p className="text-[18px] font-bold leading-snug">
          {all.length === 0 ? "Nothing yet. Payments you get, send or swap will show up here." : history.hasNextPage ? "None of these in what is loaded so far. Show older to look further back." : "None of these yet."}
        </p>
      ) : (
        <div className="space-y-7">
          {days.map((group) => (
            <section key={group.day}>
              <h2 className="flex items-baseline justify-between gap-3 px-1 pb-1.5">
                <span className="text-[24px] font-black leading-none tracking-[-0.04em]">{group.day}</span>
                <span className="text-[14px] text-ink-soft">
                  {group.items.length} {group.items.length === 1 ? "payment" : "payments"}
                </span>
              </h2>
              {group.items.map((item) => (
                <Payment
                  key={item.digest}
                  item={item}
                  who={item.kind === "swap" ? "Inside your wallet" : undefined}
                  time={group.day === "Today" ? when(item.at) : timeOf(item.at)}
                  hidden={hidden}
                  network={config.network}
                  receipts={receipts}
                />
              ))}
            </section>
          ))}
        </div>
      )}
      {all.length > 0 ? (
        history.hasNextPage ? (
          <Pill onClick={() => history.fetchNextPage()} disabled={history.isFetchingNextPage} className="mt-7 self-start px-6">
            {history.isFetchingNextPage ? <Spinner /> : null}
            {history.isFetchingNextPage ? "Loading…" : "Show older"}
          </Pill>
        ) : (
          <p className="mt-6 px-1 text-[14px] text-ink-soft">That is everything.</p>
        )
      ) : null}
      {receipts.sheet}
    </Job>
  );
}
