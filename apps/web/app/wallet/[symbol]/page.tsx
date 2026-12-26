"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { wallet } from "@umbra/core";
import { CoinIcon } from "@/components/coin-icon";
import { Big, BigBalance, Choice, Fact, GLYPH, Glyph, Job, JobPage, JobSkeleton, Pill } from "@/components/job";
import { Bone, ChartSkeleton } from "@/components/skeleton";
import { FlatLine, PriceChart, useSuiPrices, type Range } from "@/components/sui-price";
import { WalletActivity } from "@/components/wallet-activity";
import { walletConfig } from "@/lib/config";
import { useHiddenAmounts } from "@/lib/hidden";
import { TONE } from "@/lib/tones";
import { useUsdPrices, useWalletBalances, useWalletOwner } from "@/lib/wallet";
import type { WalletPanel } from "@/lib/wallet-nav";
import { moment } from "@/lib/when";

const RANGES: readonly { value: Range; show: string; words: string }[] = [
  { value: "1h", show: "Hour", words: "in the last hour" },
  { value: "1d", show: "Day", words: "in the last day" },
  { value: "1w", show: "Week", words: "in the last week" },
  { value: "1m", show: "Month", words: "in the last month" },
];

/** A price in dollars, always to the same number of places, so it holds still while a finger moves along the chart. */
const money = (n: number) => {
  const places = n < 10 ? 4 : 2;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places })}`;
};

/** Drawn to the edges of the colour it is on, bottom included. */
const TO_EDGES = "-mx-4 -mb-5 md:-mx-7 md:-mb-7";

/** What one SUI is worth, how that has moved, and what it was at any moment you point at. */
function SuiPrice({ price, loading }: { price: bigint | undefined; loading: boolean }) {
  const [range, setRange] = useState<Range>("1d");
  const [at, setAt] = useState<number | null>(null);
  const chart = useSuiPrices(range);
  const points = chart.data && chart.data.length > 1 ? chart.data : null;
  // The line for the last choice, still up while the next one loads: nothing is said about it.
  const old = chart.isPlaceholderData;
  const words = RANGES.find((r) => r.value === range)!.words;
  const first = points?.[0]?.[1];
  const last = points?.[points.length - 1]?.[1];
  const moved = first && last && !old ? ((last - first) / first) * 100 : null;
  const seen = at !== null && !old ? points?.[at] : undefined;
  const now = seen?.[1] ?? (price !== undefined ? Number(price) / 1e6 : last);
  const place = `mt-2 h-[186px] @3xl:mt-3 @3xl:h-[min(42dvh,380px)] ${TO_EDGES}`;

  return (
    <>
      <p className="text-[17px] font-bold">1 SUI is worth</p>
      {now !== undefined ? (
        <Big text={money(now)} steady max={170} className="mt-1" />
      ) : loading || chart.isLoading ? (
        <Bone className="mt-3 h-[88px] w-[72%] rounded-[28px] md:h-[136px]" />
      ) : (
        <p className="mt-2 text-[34px] font-black leading-none tracking-[-0.03em] md:text-[48px]">Its price isn&apos;t available right now.</p>
      )}
      <p className="mt-2.5 flex min-h-8 items-center gap-2.5 text-[17px] font-bold">
        {seen ? (
          moment(seen[0])
        ) : moved === null ? null : (
          <>
            {Math.abs(moved) < 0.005 ? null : (
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-on-ink">
                <Glyph d={moved > 0 ? GLYPH.up : GLYPH.down} className="h-4 w-4" width={3} />
              </span>
            )}
            {Math.abs(moved) < 0.005 ? "No change" : `${moved > 0 ? "Up" : "Down"} ${Math.abs(moved).toFixed(2)}%`} {words}
          </>
        )}
      </p>
      <Choice
        label="How far back the chart goes"
        options={RANGES}
        value={range}
        onChange={(r) => {
          setAt(null);
          setRange(r);
        }}
        even
        className="mt-4"
      />
      {points ? (
        <PriceChart
          points={points}
          at={old ? null : at}
          onAt={setAt}
          money={money}
          label={`SUI's price ${words}`}
          say={(i) => `${money(points[i]![1])} ${moment(points[i]![0])}`}
          className={`${place} transition-opacity ${old ? "pointer-events-none opacity-40" : ""}`}
        />
      ) : chart.isLoading ? (
        <ChartSkeleton className={place} />
      ) : (
        <div className="grid h-[180px] place-items-center text-center">
          <div>
            <p className="text-[17px] font-bold">The chart can&apos;t be loaded right now.</p>
            <Pill onClick={() => void chart.refetch()} className="mt-3 px-5">
              Try again
            </Pill>
          </div>
        </div>
      )}
    </>
  );
}

const ACTION: Record<WalletPanel, { name: string; glyph: string }> = {
  send: { name: "Send", glyph: GLYPH.send },
  receive: { name: "Receive", glyph: GLYPH.down },
  swap: { name: "Swap", glyph: GLYPH.swap },
  cashout: { name: "Cash out", glyph: GLYPH.bank },
};

/** One coin: what you hold of it, what it is worth, and what you can do with it, each in that job's colour. */
function Coin({ coin, config, address, hidden, keep }: { coin: wallet.WalletCoin; config: wallet.WalletConfig; address: string; hidden: boolean; keep: string }) {
  const balances = useWalletBalances(address);
  const prices = useUsdPrices();
  const isSui = coin.symbol === "SUI";
  const held = balances.data?.find((b) => b.coin.symbol === coin.symbol)?.total;
  const price = coin.stable ? 1_000_000n : isSui ? prices.data?.SUI : undefined;
  const worth = held !== undefined && price !== undefined ? wallet.formatAmount((held * price) / 10n ** BigInt(coin.decimals), 6) : undefined;
  const amount = held === undefined ? "" : hidden ? "••••" : wallet.formatAmount(held, coin.decimals, coin.stable ? 2 : 4);

  const holding = (max: number) => (
    <section>
      <h2 className="text-[17px] font-bold">{config.network === "testnet" ? "Test money you have" : "You have"}</h2>
      {held === undefined ? (
        balances.isError ? (
          <>
            <p className="mt-2 text-[30px] font-black leading-none tracking-[-0.03em]">Couldn&apos;t load your balance.</p>
            <Pill onClick={() => void balances.refetch()} className="mt-4 px-5">
              Try again
            </Pill>
          </>
        ) : (
          <Bone className="mt-3 h-[84px] w-[60%] rounded-[28px]" />
        )
      ) : worth !== undefined ? (
        <>
          <BigBalance text={worth} from={worth} hidden={hidden} max={max} />
          <p className="mt-2 text-[17px] font-bold">
            {amount} {coin.symbol}
          </p>
        </>
      ) : (
        <Big text={amount} small={` ${coin.symbol}`} max={max} className="mt-1" />
      )}
    </section>
  );

  const actions: WalletPanel[] = ["send", "receive", ...(isSui && config.network === wallet.SWAP_NETWORK ? (["swap"] as const) : []), ...(coin.stable ? (["cashout"] as const) : [])];
  /** Sending and cashing out start on this coin. */
  const href = (a: WalletPanel) => {
    const q = new URLSearchParams(keep);
    if (a === "send" || a === "cashout") q.set("coin", coin.symbol);
    return `/wallet/${a}${q.size ? `?${q}` : ""}`;
  };

  return (
    <Job
      tone="home"
      title={coin.name}
      right={
        <span className="flex items-center gap-2.5 text-[18px] font-black tracking-[-0.02em]">
          {coin.symbol}
          <CoinIcon symbol={coin.symbol} size={44} />
        </span>
      }
      top={
        isSui ? (
          <SuiPrice price={price} loading={prices.isLoading} />
        ) : (
          <>
            {holding(200)}
            {coin.stable ? (
              <div className={`relative mt-2 ${TO_EDGES}`}>
                <FlatLine className="h-[102px] md:h-[112px]" />
                <p className="absolute inset-x-4 bottom-5 text-[17px] font-bold md:inset-x-7 md:bottom-6">Holds at one US dollar</p>
              </div>
            ) : null}
          </>
        )
      }
    >
      {isSui ? <div className="mb-5 @3xl:mb-7">{holding(96)}</div> : null}
      <div className="grid auto-cols-fr grid-flow-col gap-2.5">
        {actions.map((a) => (
          <Link key={a} href={href(a)} className="on-tint flex min-h-[118px] min-w-0 flex-col justify-between rounded-[26px] p-3.5 transition-transform active:scale-[0.97] min-[380px]:p-4" style={{ background: TONE[a] }}>
            <Glyph d={ACTION[a].glyph} className="h-8 w-8" />
            <span className="text-[19px] font-black leading-[0.95] tracking-[-0.03em] @3xl:text-[22px]">{ACTION[a].name}</span>
          </Link>
        ))}
      </div>
      <dl className="mt-5">
        <Fact label="Network">{config.network === "mainnet" ? "Sui" : "Sui testnet"}</Fact>
        <Fact label="Fee to send">{coin.gasless ? "None" : "A fraction of a cent, paid in SUI"}</Fact>
        <Fact label="Cash out to naira">{coin.stable ? "Yes" : "Swap to USDC first"}</Fact>
        {isSui ? <Fact label="Price from">DeepBook, Sui&apos;s own exchange</Fact> : null}
      </dl>
      <div className="-mx-1 mt-6 empty:hidden">
        <WalletActivity address={address} config={config} hidden={hidden} preview={4} only={coin.symbol} />
      </div>
    </Job>
  );
}

/** /wallet/<coin>: one coin on a page of its own. */
export default function CoinPage() {
  const params = useParams<{ symbol: string }>();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { hidden } = useHiddenAmounts();
  const { address, viewOnly } = useWalletOwner();
  const coin = walletConfig?.coins.find((c) => c.symbol.toLowerCase() === String(params.symbol ?? "").toLowerCase());

  // No such coin, or nobody signed in: the wallet home deals with both.
  useEffect(() => {
    if (mounted && (!walletConfig || !coin || !address)) router.replace("/wallet");
  }, [mounted, coin, address, router]);

  // Keep the development preview's `?as=` when moving between wallet pages.
  const keep = mounted && viewOnly ? window.location.search : "";

  return (
    <JobPage href={`/wallet${keep}`}>
      {!mounted || !walletConfig || !coin || !address ? <JobSkeleton tone="home" title={coin?.name ?? "Coin"} /> : <Coin coin={coin} config={walletConfig} address={address} hidden={hidden} keep={keep} />}
    </JobPage>
  );
}
