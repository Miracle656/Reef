import { useCallback, useEffect, useState } from "react";
import { Image, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { takeJustNow, useRolling } from "@/lib/just-now";
import { walletConfig } from "@/lib/config";
import { useBalances, useHistory, usePrices } from "@/lib/wallet-data";
import { cardStyle, toggleWalletTheme, underwater, useWalletTheme } from "@/lib/wallet-theme";
import { ActivityRow } from "@/components/activity-row";
import { toast } from "@/components/toaster";
import { MONO } from "@/components/ui";
import { Bone, RowsSkeleton } from "@/components/skeleton";
import { NAV_SPACE, WalletNav } from "@/components/wallet-nav";
import { Waves } from "@/components/waves";
import { useMotionAllowed } from "@/lib/motion";
import { SeaLife } from "@/components/sea-life";

const ICON: Record<string, number> = { USDC: require("../assets/usdc.png"), USDSUI: require("../assets/usdc.png"), SUI: require("../assets/sui.png") };


/**
 * The wallet on a phone: the balance on moving water, the coins and recent
 * history. The same account as the web wallet at
 * intodreef.xyz (the same passkey gives the same address). Light or dark with
 * the phone.
 *
 * Receive, Send, Swap and Cash out are screens of their own (app/receive.tsx,
 * send.tsx, swap.tsx, cashout.tsx).
 */
export function WalletScreen() {
  const { address } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const solid = useWalletTheme();
  const t = underwater(solid, useMotionAllowed());
  // The balance card runs up behind the status bar on purpose. Once it has scrolled away, what
  // follows must not slide under the clock: a strip of the page's own colour covers that area.
  const [heroHeight, setHeroHeight] = useState(0);
  const [pastHero, setPastHero] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const balances = useBalances(address);
  const prices = usePrices();
  const history = useHistory(address, 4);

  // Coming back from a money action: say what just happened for a few seconds, and fetch the new balance.
  const [justNow, setJustNow] = useState<string | null>(null);
  const refetchBalances = balances.refetch;
  useFocusEffect(
    useCallback(() => {
      const line = takeJustNow();
      if (!line) return;
      setJustNow(line);
      void refetchBalances();
    }, [refetchBalances]),
  );
  useEffect(() => {
    if (!justNow) return;
    const timer = setTimeout(() => setJustNow(null), 9000);
    return () => clearTimeout(timer);
  }, [justNow]);

  const value = balances.data && walletConfig ? wallet.walletValue(balances.data, prices.data) : null;
  // The total moves to a new value in front of you instead of jumping.
  const shownTotal = useRolling(value ? value.total : null);
  if (!address || !walletConfig) return null;
  const [whole, cents] = shownTotal !== null ? wallet.formatAmount(shownTotal, 6).split(".") : [null, undefined];
  const label = { fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 } as const;

  const copy = async () => {
    await Clipboard.setStringAsync(address);
    toast("Address copied");
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.background }}>
      <SeaLife />
      <StatusBar style={pastHero && !t.dark ? "dark" : "light"} />
      <ScrollView
        scrollEventThrottle={16}
        onScroll={(e) => {
          const past = heroHeight > 0 && e.nativeEvent.contentOffset.y > heroHeight - insets.top - 6;
          if (past !== pastHero) setPastHero(past);
          const moved = e.nativeEvent.contentOffset.y > 2;
          if (moved !== scrolled) setScrolled(moved);
        }}
        contentContainerStyle={{ paddingBottom: insets.bottom + NAV_SPACE }}
        refreshControl={<RefreshControl tintColor={t.accent} refreshing={balances.isRefetching} onRefresh={() => void Promise.all([balances.refetch(), history.refetch()])} />}
      >
        {/* ---- the balance, on water ---- */}
        <LinearGradient
          onLayout={(e) => setHeroHeight(e.nativeEvent.layout.height)}
          colors={t.hero}
          start={{ x: 0.85, y: 0 }}
          end={{ x: 0.2, y: 1 }}
          style={{ paddingTop: insets.top + 14, paddingHorizontal: 20, paddingBottom: 26, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden" }}
        >
          <Waves colors={t.waves} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Image source={require("../assets/reef-wordmark.png")} style={{ width: 74, height: 21, resizeMode: "contain", tintColor: "#fff" }} />
            <View style={{ flex: 1 }} />
            <Pressable onPress={copy} style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,.16)", paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999 }}>
              <Text style={{ fontFamily: MONO, fontSize: 12, color: "#fff" }}>
                {address.slice(0, 6)}…{address.slice(-4)}
              </Text>
              <Ionicons name="copy-outline" size={13} color="#fff" />
            </Pressable>
            <Pressable accessibilityLabel={t.dark ? "Switch to light" : "Switch to dark"} onPress={() => toggleWalletTheme(t.dark)} hitSlop={8} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,.16)", alignItems: "center", justifyContent: "center" }}>
              <Ionicons name={t.dark ? "sunny-outline" : "moon-outline"} size={17} color="#fff" />
            </Pressable>
          </View>

          <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 2.2, color: "rgba(255,255,255,.82)", marginTop: 30 }}>AVAILABLE TO SPEND</Text>
          <View style={{ flexDirection: "row", alignItems: "flex-start", marginTop: 6, minHeight: 78 }}>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 28, color: "#fff", marginTop: 10 }}>$</Text>
            {whole !== null ? (
              <Text style={{ fontFamily: "Expose-Black", fontSize: 72, lineHeight: 76, color: "#fff", letterSpacing: -2 }}>{whole}</Text>
            ) : (
              // still loading: a shape where the number will be, not a zero
              <Bone t={{ ...t, dark: true }} width={150} height={52} radius={16} style={{ marginTop: 12, marginLeft: 8, backgroundColor: "rgba(255,255,255,.28)" }} />
            )}
            {cents ? <Text style={{ fontFamily: "Expose-Black", fontSize: 28, color: "rgba(255,255,255,.9)", marginTop: 10 }}>.{cents}</Text> : null}
          </View>
          {justNow ? (
            <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
              <Ionicons name="checkmark-circle" size={15} color="#fff" />
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: "#fff" }}>{justNow}</Text>
            </View>
          ) : null}
          {balances.isError ? (
            <Text onPress={() => balances.refetch()} style={{ color: "#fff", marginTop: 4, fontSize: 13 }}>
              Couldn&apos;t load your balance. Tap to try again.
            </Text>
          ) : null}

          <View style={{ flexDirection: "row", gap: 10, marginTop: 20 }}>
            <Pressable onPress={() => router.push("/receive" as never)} style={{ flex: 1, height: 54, borderRadius: 27, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <Ionicons name="arrow-down" size={18} color="#0b0b0f" />
              <Text style={{ fontFamily: "Expose-Black", fontSize: 16, color: "#0b0b0f" }}>Receive</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/send" as never)} style={{ flex: 1, height: 54, borderRadius: 27, backgroundColor: "#0b0b0f", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <Ionicons name="paper-plane-outline" size={17} color="#fff" />
              <Text style={{ fontFamily: "Expose-Black", fontSize: 16, color: "#fff" }}>Send</Text>
            </Pressable>
          </View>
        </LinearGradient>

        <View style={{ paddingHorizontal: 16, gap: 12, marginTop: 14 }}>
          {/* ---- swap and cash out: screens of their own ---- */}
          <View style={{ flexDirection: "row", gap: 12 }}>
            {(
              [
                ["Swap", "SUI to dollars", "swap-horizontal", "/swap", "#18c2c2"],
                ["Cash out", "Naira, to your bank", "business-outline", "/cashout", "#ff8a5b"],
              ] as const
            ).map(([title, hint, glyph, path, tint]) => (
              <Pressable key={title} onPress={() => router.push(path as never)} style={{ ...cardStyle(t), flex: 1, padding: 14, gap: 10 }}>
                <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: tint, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name={glyph} size={18} color="#15151a" />
                </View>
                <View>
                  <Text style={{ fontFamily: "Expose-Black", fontSize: 16, color: t.ink }}>{title}</Text>
                  <Text style={{ fontSize: 12, color: t.soft, marginTop: 2 }}>{hint}</Text>
                </View>
              </Pressable>
            ))}
          </View>

          {/* ---- earn: lend the dollars out ---- */}
          {walletConfig.network === "mainnet" ? (
            <Pressable onPress={() => router.push("/earn" as never)} style={{ ...cardStyle(t), padding: 16, flexDirection: "row", alignItems: "center", gap: 14 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint }}>EARN</Text>
                <Text style={{ fontFamily: "Expose-Black", fontSize: 19, color: t.ink, marginTop: 4 }}>Put your dollars to work</Text>
                <Text style={{ fontSize: 12, color: t.soft, marginTop: 2 }}>Lend them on NAVI for a rate that moves. Take them back when you like.</Text>
              </View>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#16c784", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="arrow-forward" size={19} color="#04240f" />
              </View>
            </Pressable>
          ) : null}

          {/* ---- coins ---- */}
          <View style={{ ...cardStyle(t), padding: 8 }}>
            <Text style={label}>YOUR COINS</Text>
            {balances.isLoading ? (
              <RowsSkeleton t={t} rows={walletConfig.coins.length} />
            ) : balances.isError ? (
              <Text onPress={() => balances.refetch()} style={{ padding: 14, fontSize: 13.5, color: t.soft }}>
                Your coins can&apos;t be read right now. Your money isn&apos;t affected. Tap to try again.
              </Text>
            ) : (
              (balances.data ?? []).map((b) => {
                const worth = b.coin.stable ? (b.total * 1_000_000n) / 10n ** BigInt(b.coin.decimals) : value?.priced[b.coin.symbol];
                return (
                  <Pressable key={b.coin.symbol} onPress={() => router.push(`/coin/${b.coin.symbol.toLowerCase()}` as never)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 11 }}>
                    <View style={{ width: 44, height: 44 }}>
                      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                        <Image source={ICON[b.coin.symbol]} style={b.coin.symbol === "SUI" ? { width: 26, height: 26, resizeMode: "contain" } : { width: 44, height: 44 }} />
                      </View>
                      {b.coin.symbol === "USDSUI" ? (
                        // Sui Dollar: the dollar logo with a small Sui badge at its base
                        <View style={{ position: "absolute", right: -3, bottom: -3, width: 21, height: 21, borderRadius: 11, backgroundColor: "#fff", borderWidth: 2, borderColor: solid.card, alignItems: "center", justifyContent: "center" }}>
                          <Image source={ICON.SUI} style={{ width: 10, height: 10, resizeMode: "contain" }} />
                        </View>
                      ) : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: t.ink }}>{b.coin.name}</Text>
                      <Text style={{ fontSize: 12, color: t.faint }}>{b.coin.gasless ? "No fee to send" : b.coin.symbol}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: t.ink }}>{worth !== undefined ? `$${wallet.formatAmount(worth, 6)}` : "$ --"}</Text>
                      <Text style={{ fontFamily: MONO, fontSize: 11.5, color: t.faint }}>
                        {wallet.formatAmount(b.total, b.coin.decimals, b.coin.stable ? 2 : 4)} {b.coin.symbol}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={t.faint} />
                  </Pressable>
                );
              })
            )}
          </View>

          {/* ---- history ---- */}
          <View style={{ ...cardStyle(t), padding: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={label}>ACTIVITY</Text>
              <Text onPress={() => router.push("/activity" as never)} style={{ fontFamily: "Expose-Bold", fontSize: 13, color: t.accent, paddingHorizontal: 12, paddingTop: 10 }}>
                See all
              </Text>
            </View>
            {history.isLoading ? (
              <RowsSkeleton t={t} rows={3} />
            ) : history.isError ? (
              <Text onPress={() => history.refetch()} style={{ padding: 14, fontSize: 13.5, color: t.soft }}>
                Your history can&apos;t be read right now. Your money isn&apos;t affected. Tap to try again.
              </Text>
            ) : (history.data ?? []).length === 0 ? (
              <Text style={{ padding: 14, fontSize: 13.5, color: t.soft }}>Nothing yet. Payments you get, send or swap will show up here.</Text>
            ) : (
              (history.data ?? []).map((item) => (
                <ActivityRow key={item.digest} t={t} item={item} detail={item.at ? new Date(item.at).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""} />
              ))
            )}
          </View>

        </View>
      </ScrollView>
      {/* As soon as the page moves, the status bar gets a backing of its own so nothing reads through the clock:
          the card's blue while the card is under it, the page's colour once the card has gone. */}
      {scrolled ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, backgroundColor: pastHero ? t.background : t.dark ? "#0e1c30" : "#0a78f0" }} /> : null}
      <WalletNav />
    </View>
  );
}
