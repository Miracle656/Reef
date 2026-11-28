import { useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useQuery } from "@tanstack/react-query";
import { wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { useBalances, usePrices } from "@/lib/wallet-data";
import { cardStyle, useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { MONO, Spinner } from "@/components/ui";
import { Line, ScreenHeader } from "@/components/wallet-kit";

const ICON: Record<string, number> = { USDC: require("../../assets/usdc.png"), USDSUI: require("../../assets/usdc.png"), SUI: require("../../assets/sui.png") };
const RANGES = ["1h", "1d", "1w", "1m"] as const;
type Range = (typeof RANGES)[number];
const RANGE_WORDS: Record<Range, string> = { "1h": "in the last hour", "1d": "today", "1w": "this week", "1m": "this month" };
const dollars = (n: number) => `$${n.toFixed(n < 10 ? 3 : 2)}`;

/** SUI's price over a range, from the web wallet's /api/chart (DeepBook's candles). */
function useChart(range: Range, on: boolean) {
  return useQuery({
    queryKey: ["sui-chart", range],
    enabled: on,
    staleTime: 60_000,
    queryFn: async (): Promise<[number, number][]> => {
      const res = await fetch(`${WALLET_API_URL}/api/chart?range=${range}`);
      if (!res.ok) throw new Error("The chart can't be loaded right now.");
      return ((await res.json()) as { points: [number, number][] }).points;
    },
  });
}

/** A price line with a soft fill under it, and its high and low marked. */
function Chart({ t, points }: { t: WalletTheme; points: [number, number][] }) {
  const W = 320;
  const H = 150;
  const prices = points.map((p) => p[1]);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const span = hi - lo || 1;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => 8 + (1 - (v - lo) / span) * (H - 16);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(" ");
  // keep the labels inside the picture
  const left = (i: number) => `${Math.min(Math.max((i / (points.length - 1)) * 100, 10), 78)}%` as `${number}%`;
  return (
    <View style={{ paddingVertical: 22 }}>
      <Text style={{ position: "absolute", top: 0, left: left(prices.indexOf(hi)), fontFamily: MONO, fontSize: 12, color: t.faint }}>{dollars(hi)}</Text>
      <Svg width="100%" height={170} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={t.accent} stopOpacity={0.3} />
            <Stop offset="1" stopColor={t.accent} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={`${line} L${W} ${H} L0 ${H} Z`} fill="url(#fill)" />
        <Path d={line} fill="none" stroke={t.accent} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </Svg>
      <Text style={{ position: "absolute", bottom: 0, left: left(prices.indexOf(lo)), fontFamily: MONO, fontSize: 12, color: t.faint }}>{dollars(lo)}</Text>
    </View>
  );
}

/** One coin: what it is worth, how its price has moved, what you hold and what you can do with it. */
export default function Coin() {
  const { symbol } = useLocalSearchParams<{ symbol: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const { address } = useAuth();
  const balances = useBalances(address);
  const prices = usePrices();
  const [range, setRange] = useState<Range>("1d");

  const coin = walletConfig?.coins.find((c) => c.symbol.toLowerCase() === String(symbol ?? "").toLowerCase());
  const isSui = coin?.symbol === "SUI";
  const chart = useChart(range, Boolean(isSui));

  if (!address || !walletConfig || !coin) return null;
  const held = balances.data?.find((b) => b.coin.symbol === coin.symbol)?.total;
  const price = coin.stable ? 1_000_000n : isSui ? prices.data?.SUI : undefined;
  const worth = held !== undefined && price !== undefined ? (held * price) / 10n ** BigInt(coin.decimals) : undefined;
  const points = chart.data;
  const first = points?.[0]?.[1];
  const last = points?.[points.length - 1]?.[1];
  const change = first && last ? ((last - first) / first) * 100 : null;

  const actions: [string, keyof typeof Ionicons.glyphMap, string][] = [
    ["Send", "paper-plane-outline", "/send"],
    ...(isSui && walletConfig.network === wallet.SWAP_NETWORK ? ([["Swap", "swap-horizontal", "/swap"]] as [string, keyof typeof Ionicons.glyphMap, string][]) : []),
    ...(coin.stable ? ([["Cash out", "business-outline", "/cashout"]] as [string, keyof typeof Ionicons.glyphMap, string][]) : []),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 16 }}>
        <ScreenHeader t={t} title={coin.name} />

        <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
          <View>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 40, color: t.ink }}>{price !== undefined ? `$${wallet.formatAmount(price, 6, isSui ? 4 : 2)}` : "$ --"}</Text>
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, marginTop: 2, color: coin.stable || change === null ? t.faint : change >= 0 ? "#16c784" : t.danger }}>
              {coin.stable ? "Holds at one US dollar" : change === null ? " " : `${change >= 0 ? "+" : ""}${change.toFixed(2)}% ${RANGE_WORDS[range]}`}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 17, color: t.ink }}>{coin.symbol}</Text>
            <View style={{ width: 48, height: 48 }}>
              <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                <Image source={ICON[coin.symbol]} style={isSui ? { width: 28, height: 28, resizeMode: "contain" } : { width: 48, height: 48 }} />
              </View>
              {coin.symbol === "USDSUI" ? (
                <View style={{ position: "absolute", right: -3, bottom: -3, width: 22, height: 22, borderRadius: 11, backgroundColor: "#fff", borderWidth: 2, borderColor: t.background, alignItems: "center", justifyContent: "center" }}>
                  <Image source={ICON.SUI} style={{ width: 11, height: 11, resizeMode: "contain" }} />
                </View>
              ) : null}
            </View>
          </View>
        </View>

        {isSui ? (
          <>
            {chart.isLoading ? (
              <View style={{ height: 214, alignItems: "center", justifyContent: "center" }}>
                <Spinner />
              </View>
            ) : points && points.length > 1 ? (
              <Chart t={t} points={points} />
            ) : (
              <Text onPress={() => chart.refetch()} style={{ height: 214, textAlign: "center", textAlignVertical: "center", fontSize: 14, color: t.soft }}>
                The chart can&apos;t be loaded right now. Tap to try again.
              </Text>
            )}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {RANGES.map((r) => (
                <Pressable key={r} onPress={() => setRange(r)} style={{ flex: 1, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: range === r ? t.accent : t.dark ? "rgba(77,162,255,0.16)" : "rgba(10,132,255,0.14)" }}>
                  <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: range === r ? "#fff" : t.accent }}>{r.toUpperCase()}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        <View style={{ flexDirection: "row", gap: 10 }}>
          {actions.map(([label, glyph, path]) => (
            <Pressable key={label} onPress={() => router.push(path as never)} style={{ ...cardStyle(t), borderRadius: 22, flex: 1, alignItems: "center", gap: 8, paddingVertical: 16 }}>
              <Ionicons name={glyph} size={20} color={t.accent} />
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.ink }}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <View>
          <Text style={{ fontSize: 14, color: t.soft }}>Your balance</Text>
          <Text style={{ fontFamily: "Expose-Black", fontSize: 28, color: t.ink, marginTop: 2 }}>{worth !== undefined ? `$${wallet.formatAmount(worth, 6)}` : "$ --"}</Text>
          <Text style={{ fontFamily: MONO, fontSize: 13.5, color: t.faint }}>
            {held !== undefined ? wallet.formatAmount(held, coin.decimals, coin.stable ? 2 : 4) : "--"} {coin.symbol}
          </Text>
        </View>

        <View style={{ ...cardStyle(t), paddingHorizontal: 18, paddingVertical: 4 }}>
          <Line t={t} label="Name">{coin.name}</Line>
          <Line t={t} label="Network">{walletConfig.network === "mainnet" ? "Sui" : "Sui testnet"}</Line>
          <Line t={t} label="Fee to send">{coin.gasless ? "None" : "A fraction of a cent, in SUI"}</Line>
          <Line t={t} label="Cash out to naira">{coin.stable ? "Yes" : "Swap to USDC first"}</Line>
          {isSui ? <Line t={t} label="Price from">DeepBook, Sui&apos;s own exchange</Line> : null}
        </View>
      </ScrollView>
    </View>
  );
}
