import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaFrame } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, fetchWithin, wallet } from "@umbra/core";
import { Big, BigBalance, Bone, Choice, CoinIcon, Fact, Glyph, Job, JobStuck, Main, OnTone, Pill, SIDE, Sentence, T, Tap, paintOf, useGround, useLeave, type GlyphName } from "@/components/kit";
import { Payments } from "@/components/payments";
import { FlatLine, PriceChart } from "@/components/price-chart";
import { ToWelcome } from "@/components/to-welcome";
import { Lines } from "@/components/wallet-screen";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { useHidden } from "@/lib/hidden";
import { moved, useSuiPrices, type Range } from "@/lib/sui-price";
import { useBalances, usePrices, type HistoryItem } from "@/lib/wallet-data";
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

/** The chart on its way: bars where its line will be. */
const Coming = ({ height }: { height: number }) => (
  <View accessibilityLabel="Loading" style={{ height, marginHorizontal: -SIDE, paddingHorizontal: 4, flexDirection: "row", alignItems: "flex-end", gap: 6 }}>
    {[0.3, 0.42, 0.36, 0.54, 0.46, 0.6, 0.5, 0.68, 0.58, 0.74, 0.64, 0.82].map((tall, i) => (
      <Bone key={i} width={0} height={Math.round(tall * height * 0.86)} radius={14} style={{ flex: 1, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }} />
    ))}
  </View>
);

/** What one SUI is worth, how that has moved, and what it was at any moment a finger points at. */
function SuiPrice({ price, loading }: { price: bigint | undefined; loading: boolean }) {
  const { onInk, ink } = useGround();
  const { height } = useSafeAreaFrame();
  const [range, setRange] = useState<Range>("1d");
  const [at, setAt] = useState<number | null>(null);
  const chart = useSuiPrices(range);
  const points = chart.data && chart.data.length > 1 ? chart.data : null;
  // The line for the last choice, still up while the next one loads: nothing is said about it.
  const old = chart.isPlaceholderData;
  const words = RANGES.find((r) => r.value === range)!.words;
  const change = points && !old ? moved(points) : null;
  const still = change !== null && Math.abs(change) < 0.005;
  const seen = points && at !== null && !old ? points[Math.min(at, points.length - 1)] : undefined;
  const now = seen?.[1] ?? (price !== undefined ? Number(price) / 1e6 : points?.[points.length - 1]?.[1]);
  const tall = Math.round(Math.min(Math.max(height * 0.27, 172), 320));

  return (
    <>
      <T w="bold" size={17}>
        One SUI is worth
      </T>
      {now !== undefined ? (
        <Big text={money(now)} steady max={170} style={{ marginTop: 2 }} />
      ) : loading || chart.isLoading ? (
        <Bone width="78%" height={84} radius={28} style={{ marginVertical: 12 }} />
      ) : (
        <Sentence size={34} style={{ marginVertical: 8 }}>
          Its price isn&apos;t available right now
        </Sentence>
      )}
      <View accessibilityLiveRegion="polite" style={{ minHeight: 30, marginTop: 8, flexDirection: "row", alignItems: "center", gap: 10 }}>
        {seen || change === null || still ? null : (
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: ink, alignItems: "center", justifyContent: "center" }}>
            <Glyph name={change > 0 ? "up" : "down"} size={16} width={3} color={onInk} />
          </View>
        )}
        <T w="bold" size={17}>
          {seen ? moment(seen[0]).replace(/^./, (a) => a.toUpperCase()) : change === null ? "" : `${still ? "No change" : `${change > 0 ? "Up" : "Down"} ${Math.abs(change).toFixed(2)}%`} ${words}`}
        </T>
      </View>
      <Choice
        label="How far back the chart goes"
        options={RANGES}
        value={range}
        onChange={(r) => {
          setAt(null);
          setRange(r);
        }}
        even
        style={{ marginTop: 14 }}
      />
      {/* Down to the foot of its colour, past the room a job keeps there. */}
      <View style={{ marginTop: 6, marginBottom: -20 }}>
        {points ? (
          <PriceChart points={points} at={old ? null : at} onAt={setAt} money={money} height={tall} old={old} label={`SUI's price ${words}`} say={(i) => `${money(points[i]![1])} ${moment(points[i]![0])}`} />
        ) : chart.isLoading ? (
          <Coming height={tall} />
        ) : (
          <View style={{ height: tall, justifyContent: "center", alignItems: "flex-start", gap: 14 }}>
            <T w="black" size={24} track={-0.03}>
              The chart can&apos;t be loaded right now.
            </T>
            <Pill label="Try again" on onPress={() => void chart.refetch()} />
          </View>
        )}
      </View>
    </>
  );
}

type Action = { tone: "send" | "receive" | "swap" | "cashout"; icon: GlyphName; name: string; to: string };

/** Something to do with this coin, in the colour of the screen it opens. */
function Act({ tone, icon, name, to }: Action) {
  const router = useRouter();
  return (
    <OnTone tone={tone}>
      <Tap scale={0.96} accessibilityLabel={name} onPress={() => router.push(to as never)} style={{ flex: 1, minHeight: 118, borderRadius: 26, padding: 15, justifyContent: "space-between", backgroundColor: paintOf(tone) }}>
        <Glyph name={icon} size={32} width={2.4} />
        <T w="black" size={19} lh={1.1} track={-0.03} maxFontSizeMultiplier={1.1}>
          {name}
        </T>
      </Tap>
    </OnTone>
  );
}

/** The payments this coin was part of, from the newest page of the wallet's history. */
function useCoinHistory(address: string, symbol: string) {
  return useQuery({
    queryKey: ["wallet-activity", address, symbol],
    staleTime: 15_000,
    queryFn: async () => {
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/activity?owner=${address}`);
      if (!res.ok) throw new Error("History can't be read right now.");
      // A transaction that only cost its fee moved no money worth a line.
      return ((await res.json()) as { items: HistoryItem[] }).items.filter((i) => i.kind !== "fee" && i.changes.some((c) => c.symbol === symbol));
    },
  });
}

/** One coin: what you hold of it, what it is worth, and what you can do with it, each in that job's colour. */
function Coin({ coin, config, address }: { coin: wallet.WalletCoin; config: wallet.WalletConfig; address: string }) {
  const router = useRouter();
  const { muted } = useGround();
  const hidden = useHidden();
  const balances = useBalances(address);
  const prices = usePrices();
  const history = useCoinHistory(address, coin.symbol);
  const [pulled, setPulled] = useState(false);
  const isSui = coin.symbol === "SUI";
  const held = balances.data?.find((b) => b.coin.symbol === coin.symbol)?.total;
  const price = coin.stable ? 1_000_000n : isSui ? prices.data?.SUI : undefined;
  const worth = held !== undefined && price !== undefined ? wallet.formatAmount((held * price) / 10n ** BigInt(coin.decimals), 6) : undefined;
  const amount = held === undefined ? "" : hidden ? "••••" : wallet.formatAmount(held, coin.decimals, coin.stable ? 2 : 4);

  const holding = (max: number) => (
    <View>
      <T w="bold" size={17} accessibilityRole="header">
        {config.network === "testnet" ? "Test money you have" : "You have"}
      </T>
      {held === undefined ? (
        balances.isError ? (
          <View style={{ alignItems: "flex-start", gap: 14, marginTop: 6 }}>
            <Sentence size={30}>Couldn&apos;t load your balance</Sentence>
            <Pill label="Try again" on onPress={() => void balances.refetch()} />
          </View>
        ) : (
          <Bone width="60%" height={Math.round(max * 0.62)} radius={26} style={{ marginVertical: 12 }} />
        )
      ) : worth !== undefined ? (
        <>
          <BigBalance text={worth} from={worth} hidden={hidden} max={max} />
          <T w="bold" size={17} style={{ marginTop: 4 }}>
            {amount} {coin.symbol}
          </T>
        </>
      ) : (
        <Big text={amount} small={` ${coin.symbol}`} max={max} />
      )}
    </View>
  );

  // Sending and cashing out start on this coin.
  const actions: Action[] = [
    { tone: "send", icon: "send", name: "Send", to: `/send?coin=${coin.symbol}` },
    { tone: "receive", icon: "down", name: "Receive", to: "/receive" },
    ...(isSui && config.network === wallet.SWAP_NETWORK ? [{ tone: "swap", icon: "swap", name: "Swap", to: "/swap" } as const] : []),
    ...(coin.stable ? [{ tone: "cashout", icon: "bank", name: "Cash out", to: `/cashout?coin=${coin.symbol}` } as const] : []),
  ];

  return (
    <Job
      tone="home"
      title={coin.name}
      right={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <T w="black" size={18} track={-0.02}>
            {coin.symbol}
          </T>
          <CoinIcon symbol={coin.symbol} size={44} />
        </View>
      }
      refreshing={pulled}
      onRefresh={() => {
        setPulled(true);
        void Promise.all([balances.refetch(), prices.refetch(), history.refetch()]).finally(() => setPulled(false));
      }}
      top={
        isSui ? (
          <SuiPrice price={price} loading={prices.isLoading} />
        ) : (
          <>
            {holding(200)}
            {coin.stable ? (
              <View style={{ marginTop: 10, marginBottom: -20 }}>
                <FlatLine>Holds at one US dollar</FlatLine>
              </View>
            ) : null}
          </>
        )
      }
    >
      {isSui ? <View style={{ marginBottom: 20 }}>{holding(96)}</View> : null}
      <View style={{ flexDirection: "row", gap: 10 }}>
        {actions.map((a) => (
          <Act key={a.name} {...a} />
        ))}
      </View>
      <View style={{ marginTop: 14 }}>
        <Fact label="Network">{config.network === "mainnet" ? "Sui" : "Sui testnet"}</Fact>
        <Fact label="Fee to send">{coin.gasless ? "None" : "A fraction of a cent, paid in SUI"}</Fact>
        <Fact label="Cash out to naira" last={!isSui}>
          {coin.stable ? "Yes" : config.network === wallet.SWAP_NETWORK ? "Swap to USDC first" : "Only from USDC"}
        </Fact>
        {isSui ? (
          <Fact label="Price from" last>
            DeepBook, Sui&apos;s own exchange
          </Fact>
        ) : null}
      </View>
      {history.isLoading || history.data?.length ? (
        <View style={{ marginTop: 22 }}>
          <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 4 }}>
            <T w="black" size={28} accessibilityRole="header">
              Activity
            </T>
            {history.data ? (
              <Tap accessibilityLabel="See all" onPress={() => router.push("/activity" as never)} style={{ height: 44, borderRadius: 22, paddingHorizontal: 20, justifyContent: "center", backgroundColor: muted }}>
                <T w="bold" size={15}>
                  See all
                </T>
              </Tap>
            ) : null}
          </View>
          {history.data ? <Payments items={history.data.slice(0, 4)} /> : <Lines rows={3} />}
        </View>
      ) : null}
    </Job>
  );
}

/** One coin on a screen of its own. */
export default function CoinScreen() {
  const { symbol } = useLocalSearchParams<{ symbol: string }>();
  const { address } = useAuth();
  const leave = useLeave();
  if (!address || !walletConfig) return <ToWelcome />;
  const coin = walletConfig.coins.find((c) => c.symbol.toLowerCase() === String(symbol ?? "").toLowerCase());
  if (!coin) {
    return (
      <JobStuck tone="home" title="Coin" body={`It holds ${walletConfig.coins.map((c) => c.name).join(", ")}, and nothing else.`} action={<Main label="Back to your wallet" onPress={leave} />}>
        This wallet has no such coin
      </JobStuck>
    );
  }
  return <Coin key={coin.symbol} coin={coin} config={walletConfig} address={address} />;
}
