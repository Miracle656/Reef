"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { wallet } from "@umbra/core";
import { AppShell } from "@/components/app-shell";
import { CoinIcon } from "@/components/coin-icon";
import { Spinner } from "@/components/ui";
import { walletConfig } from "@/lib/config";
import { useUsdPrices, useWalletBalances, useWalletOwner } from "@/lib/wallet";
import type { WalletPanel } from "@/lib/wallet-nav";

const RANGES = ["1h", "1d", "1w", "1m"] as const;
type Range = (typeof RANGES)[number];
const RANGE_WORDS: Record<Range, string> = { "1h": "in the last hour", "1d": "today", "1w": "this week", "1m": "this month" };

function useChart(range: Range, on: boolean) {
  return useQuery({
    queryKey: ["sui-chart", range],
    enabled: on,
    staleTime: 60_000,
    queryFn: async (): Promise<[number, number][]> => {
      const res = await fetch(`/api/chart?range=${range}`);
      if (!res.ok) throw new Error("The chart can't be loaded right now.");
      return ((await res.json()) as { points: [number, number][] }).points;
    },
  });
}

const dollars = (n: number) => `$${n.toFixed(n < 10 ? 3 : 2)}`;

/** A price line with a soft fill under it, and its high and low marked. */
function Chart({ points }: { points: [number, number][] }) {
  const W = 320;
  const H = 150;
  const prices = points.map((p) => p[1]);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const span = hi - lo || 1;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => 8 + (1 - (v - lo) / span) * (H - 16);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(" ");
  const hiAt = prices.indexOf(hi);
  const loAt = prices.indexOf(lo);
  // keep the labels inside the picture
  const left = (i: number) => `${Math.min(Math.max((i / (points.length - 1)) * 100, 8), 92)}%`;
  return (
    <div className="relative pb-6 pt-6">
      <span className="absolute top-0 -translate-x-1/2 font-mono text-xs text-ink-faint" style={{ left: left(hiAt) }}>
        {dollars(hi)}
      </span>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[170px] w-full text-accent" role="img" aria-label={`Price between ${dollars(lo)} and ${dollars(hi)}`}>
        <defs>
          <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${W} ${H} L0 ${H} Z`} fill="url(#chart-fill)" />
        <path d={line} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute bottom-0 -translate-x-1/2 font-mono text-xs text-ink-faint" style={{ left: left(loAt) }}>
        {dollars(lo)}
      </span>
    </div>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ACTION_ICON: Record<WalletPanel, string> = {
  send: "M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3z",
  receive: "M12 5v14M6 13l6 6 6-6",
  swap: "M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7",
  cashout: "M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18",
};

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <span className="shrink-0 text-sm text-ink-soft">{label}</span>
      <span className="min-w-0 text-right text-sm font-semibold">{children}</span>
    </div>
  );
}

/** One coin: what it is worth, how its price has moved, what you hold and what you can do with it. */
export default function CoinPage() {
  const params = useParams<{ symbol: string }>();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [range, setRange] = useState<Range>("1d");

  const { address } = useWalletOwner();
  const balances = useWalletBalances(address);
  const prices = useUsdPrices();
  const coin = walletConfig?.coins.find((c) => c.symbol.toLowerCase() === String(params.symbol ?? "").toLowerCase());
  const chart = useChart(range, Boolean(coin) && coin?.symbol === "SUI");

  // No such coin, or nobody signed in: the wallet home deals with both.
  useEffect(() => {
    if (mounted && (!walletConfig || !coin || !address)) router.replace("/wallet");
  }, [mounted, coin, address, router]);

  if (!mounted || !walletConfig || !coin || !address) {
    return (
      <AppShell bare>
        <div className="flex items-center gap-2 text-sm text-ink-faint">
          <Spinner /> Loading…
        </div>
      </AppShell>
    );
  }

  const held = balances.data?.find((b) => b.coin.symbol === coin.symbol)?.total;
  const isSui = coin.symbol === "SUI";
  const price = coin.stable ? 1_000_000n : isSui ? prices.data?.SUI : undefined;
  const worth = held !== undefined && price !== undefined ? (held * price) / 10n ** BigInt(coin.decimals) : undefined;
  const points = chart.data;
  const first = points?.[0]?.[1];
  const last = points?.[points.length - 1]?.[1];
  const change = first && last ? ((last - first) / first) * 100 : null;

  const actions: WalletPanel[] = ["send", "receive", ...(isSui && walletConfig.network === wallet.SWAP_NETWORK ? (["swap"] as const) : []), ...(coin.stable ? (["cashout"] as const) : [])];
  const LABEL: Record<WalletPanel, string> = { send: "Send", receive: "Receive", swap: "Swap", cashout: "Cash out" };

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-4 pb-4">
        <div className="relative flex h-11 items-center justify-center">
          <Link href="/wallet" aria-label="Back to wallet" className="absolute left-0 grid h-11 w-11 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" {...stroke}>
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
          </Link>
          <h1 className="text-[17px] font-bold">{coin.name}</h1>
        </div>

        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[40px] font-black leading-none tracking-tight">
              {price !== undefined ? `$${wallet.formatAmount(price, 6, isSui ? 4 : 2)}` : <span className="text-ink-faint">$—</span>}
            </p>
            <p className={`mt-2 text-sm font-semibold ${change === null ? "text-ink-faint" : change >= 0 ? "text-[#16c784]" : "text-danger"}`}>
              {coin.stable ? "Holds at one US dollar" : change === null ? " " : `${change >= 0 ? "+" : ""}${change.toFixed(2)}% ${RANGE_WORDS[range]}`}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-[17px] font-black">{coin.symbol}</span>
            <CoinIcon symbol={coin.symbol} size={48} />
          </div>
        </div>

        {isSui ? (
          <>
            {chart.isLoading ? (
              <div className="grid h-[218px] place-items-center text-sm text-ink-faint">
                <Spinner />
              </div>
            ) : points && points.length > 1 ? (
              <Chart points={points} />
            ) : (
              <div className="grid h-[218px] place-items-center px-6 text-center text-sm text-ink-soft">
                <span>
                  The chart can&apos;t be loaded right now.{" "}
                  <button type="button" className="font-semibold underline" onClick={() => chart.refetch()}>
                    Try again
                  </button>
                </span>
              </div>
            )}
            <div className="grid grid-cols-4 gap-2">
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={range === r}
                  onClick={() => setRange(r)}
                  className={`h-10 rounded-full text-sm font-bold uppercase transition-colors ${
                    range === r ? "bg-accent text-on-accent" : "bg-[color:color-mix(in_srgb,var(--accent)_14%,transparent)] text-accent"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </>
        ) : null}

        <div className={`grid gap-2 ${actions.length === 4 ? "grid-cols-4" : "grid-cols-3"}`}>
          {actions.map((a) => (
            <Link
              key={a}
              href={`/wallet?open=${a}`}
              className="wtile lift flex flex-col items-center gap-2 rounded-[22px] border border-[color:var(--glass-border)] bg-surface px-2 py-4 text-sm font-bold"
            >
              <svg className="h-5 w-5 text-accent" viewBox="0 0 24 24" {...stroke}>
                <path d={ACTION_ICON[a]} />
              </svg>
              {LABEL[a]}
            </Link>
          ))}
        </div>

        <div>
          <p className="text-sm text-ink-soft">Your balance</p>
          <p className="mt-1 text-[28px] font-black leading-tight tracking-tight">{worth !== undefined ? `$${wallet.formatAmount(worth, 6)}` : "$—"}</p>
          <p className="font-mono text-sm text-ink-faint">
            {held !== undefined ? wallet.formatAmount(held, coin.decimals, coin.stable ? 2 : 4) : "—"} {coin.symbol}
          </p>
        </div>

        <div className="wtile divide-y divide-[color:var(--glass-border)] rounded-[26px] border border-[color:var(--glass-border)] bg-surface px-5 py-1">
          <Fact label="Name">{coin.name}</Fact>
          <Fact label="Network">{walletConfig.network === "mainnet" ? "Sui" : "Sui testnet"}</Fact>
          <Fact label="Fee to send">{coin.gasless ? "None" : "A fraction of a cent, paid in SUI"}</Fact>
          <Fact label="Cash out to naira">{coin.stable ? "Yes" : "Swap to USDC first"}</Fact>
          {isSui ? <Fact label="Price from">DeepBook, Sui&apos;s own exchange</Fact> : null}
        </div>
      </div>
    </AppShell>
  );
}
