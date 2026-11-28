import { useState } from "react";
import { Image, Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { createSuiClient, wallet, type activity } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { toast } from "@/components/toaster";
import { MONO, Spinner, card } from "@/components/ui";

const ICON: Record<string, number> = { USDC: require("../assets/usdc.png"), USDSUI: require("../assets/usdc.png"), SUI: require("../assets/sui.png") };
const client = walletConfig ? createSuiClient(walletConfig) : null;

type WireItem = Omit<activity.ActivityItem, "changes"> & { changes: { symbol: string; decimals: number; amount: string }[] };

const TITLE: Record<activity.ActivityKind, string> = { in: "Received", out: "Sent", swap: "Swapped", fee: "Network fee", cashout: "Cashed out" };
const TINT: Record<activity.ActivityKind, string> = { in: "#16c784", out: "#ff8a5b", swap: "#18c2c2", fee: "#9a9aa6", cashout: "#ffd166" };
const GLYPH: Record<activity.ActivityKind, keyof typeof Ionicons.glyphMap> = { in: "arrow-down", out: "arrow-up", swap: "swap-horizontal", fee: "remove", cashout: "business" };

/**
 * The wallet on a phone: the balance, the coins, the address to get paid at,
 * and recent history. The same account as the web wallet at intodreef.xyz (the
 * same passkey gives the same address), read from the same network.
 *
 * Sending, swapping and cash-out are not on the phone yet: they are on the web
 * wallet, which this links to.
 */
export function WalletScreen() {
  const { address, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const [showAddress, setShowAddress] = useState(false);

  const balances = useQuery({
    queryKey: ["wallet-balances", address],
    enabled: Boolean(address && client && walletConfig),
    refetchInterval: 20_000,
    queryFn: () => wallet.getWalletBalances(client!, address!, walletConfig!.coins),
  });
  const prices = useQuery({
    queryKey: ["usd-prices"],
    refetchInterval: 60_000,
    queryFn: async (): Promise<wallet.UsdPrices> => {
      try {
        const body = (await (await fetch(`${WALLET_API_URL}/api/prices`)).json()) as { sui?: string | null };
        return typeof body.sui === "string" && /^\d+$/.test(body.sui) ? { SUI: BigInt(body.sui) } : {};
      } catch {
        return {};
      }
    },
  });
  const history = useQuery({
    queryKey: ["wallet-activity", address],
    enabled: Boolean(address),
    refetchInterval: 45_000,
    queryFn: async () => {
      const res = await fetch(`${WALLET_API_URL}/api/activity?owner=${address}`);
      if (!res.ok) throw new Error("History can't be read right now.");
      return ((await res.json()) as { items: WireItem[] }).items.filter((i) => i.kind !== "fee").slice(0, 8);
    },
  });

  if (!address || !walletConfig) return null;
  const value = balances.data ? wallet.walletValue(balances.data, prices.data) : null;
  const [whole, cents] = value ? wallet.formatAmount(value.total, 6).split(".") : ["—", undefined];

  const copy = async () => {
    await Clipboard.setStringAsync(address);
    toast("Address copied");
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#e7e4dc" }}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
        refreshControl={<RefreshControl refreshing={balances.isFetching} onRefresh={() => void Promise.all([balances.refetch(), history.refetch()])} />}
      >
        {/* ---- the balance ---- */}
        <LinearGradient
          colors={["#0a84ff", "#0a63e6", "#0a3fae"]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={{ paddingTop: insets.top + 14, paddingHorizontal: 20, paddingBottom: 24, borderBottomLeftRadius: 34, borderBottomRightRadius: 34 }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Image source={require("../assets/reef-wordmark.png")} style={{ width: 74, height: 21, resizeMode: "contain", tintColor: "#fff" }} />
            <View style={{ flex: 1 }} />
            <Pressable onPress={copy} style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,.16)", paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999 }}>
              <Text style={{ fontFamily: MONO, fontSize: 12, color: "#fff" }}>
                {address.slice(0, 6)}…{address.slice(-4)}
              </Text>
              <Ionicons name="copy-outline" size={13} color="#fff" />
            </Pressable>
          </View>

          <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 2.2, color: "rgba(255,255,255,.82)", marginTop: 30 }}>AVAILABLE TO SPEND</Text>
          <View style={{ flexDirection: "row", alignItems: "flex-start", marginTop: 6 }}>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 28, color: "#fff", marginTop: 10 }}>$</Text>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 72, lineHeight: 76, color: "#fff", letterSpacing: -2 }}>{whole}</Text>
            {cents ? <Text style={{ fontFamily: "Expose-Black", fontSize: 28, color: "rgba(255,255,255,.9)", marginTop: 10 }}>.{cents}</Text> : null}
          </View>
          {balances.isError ? (
            <Text onPress={() => balances.refetch()} style={{ color: "#fff", marginTop: 8, fontSize: 13 }}>
              Couldn&apos;t load your balance. Tap to try again.
            </Text>
          ) : null}

          <View style={{ flexDirection: "row", gap: 10, marginTop: 22 }}>
            <Pressable onPress={() => setShowAddress((v) => !v)} style={{ flex: 1, height: 54, borderRadius: 27, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <Ionicons name="arrow-down" size={18} color="#0b0b0f" />
              <Text style={{ fontFamily: "Expose-Black", fontSize: 16, color: "#0b0b0f" }}>Receive</Text>
            </Pressable>
            <Pressable
              onPress={() => void Linking.openURL(`${WALLET_API_URL}/wallet?open=send`)}
              style={{ flex: 1, height: 54, borderRadius: 27, backgroundColor: "#0b0b0f", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}
            >
              <Ionicons name="paper-plane-outline" size={17} color="#fff" />
              <Text style={{ fontFamily: "Expose-Black", fontSize: 16, color: "#fff" }}>Send</Text>
            </Pressable>
          </View>
        </LinearGradient>

        <View style={{ paddingHorizontal: 16, gap: 12, marginTop: 14 }}>
          {showAddress ? (
            <View style={{ ...card, borderRadius: 26, padding: 18 }}>
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 17, color: "#15151a" }}>Receive</Text>
              <Text style={{ fontSize: 13.5, color: "#3a3a42", marginTop: 4 }}>
                Share this address to get paid in {walletConfig.coins.map((c) => c.symbol).join(", ")} on Sui.
              </Text>
              <Text selectable style={{ fontFamily: MONO, fontSize: 12.5, lineHeight: 19, color: "#15151a", backgroundColor: "#e0dbd0", padding: 12, borderRadius: 14, marginTop: 12 }}>
                {address}
              </Text>
              <Pressable onPress={copy} style={{ alignSelf: "flex-start", marginTop: 12, backgroundColor: "#15151a", paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999 }}>
                <Text style={{ fontFamily: "Expose-Bold", color: "#fff", fontSize: 14 }}>Copy address</Text>
              </Pressable>
              <Text style={{ fontSize: 12.5, color: "#3a3a42", marginTop: 12, lineHeight: 18 }}>
                Use the Sui network only. Money sent to this address on another network can&apos;t be recovered.
              </Text>
            </View>
          ) : null}

          <Text style={{ fontSize: 12.5, lineHeight: 18, color: "#3a3a42", paddingHorizontal: 4 }}>
            Sending, swapping and cashing out open in the web wallet for now: it is the same wallet, opened with the same passkey.
          </Text>

          {/* ---- coins ---- */}
          <View style={{ ...card, borderRadius: 26, padding: 8 }}>
            <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: "#9a9aa6", paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 }}>YOUR COINS</Text>
            {balances.isLoading ? (
              <View style={{ padding: 16 }}>
                <Spinner />
              </View>
            ) : (
              (balances.data ?? []).map((b) => {
                const worth = b.coin.stable ? (b.total * 1_000_000n) / 10n ** BigInt(b.coin.decimals) : value?.priced[b.coin.symbol];
                return (
                  <View key={b.coin.symbol} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 11 }}>
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                      <Image source={ICON[b.coin.symbol]} style={b.coin.symbol === "SUI" ? { width: 26, height: 26, resizeMode: "contain" } : { width: 44, height: 44 }} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: "#15151a" }}>{b.coin.name}</Text>
                      <Text style={{ fontSize: 12, color: "#9a9aa6" }}>{b.coin.gasless ? "No fee to send" : b.coin.symbol}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: "#15151a" }}>{worth !== undefined ? `$${wallet.formatAmount(worth, 6)}` : "—"}</Text>
                      <Text style={{ fontFamily: MONO, fontSize: 11.5, color: "#9a9aa6" }}>
                        {wallet.formatAmount(b.total, b.coin.decimals, b.coin.stable ? 2 : 4)} {b.coin.symbol}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </View>

          {/* ---- history ---- */}
          <View style={{ ...card, borderRadius: 26, padding: 8 }}>
            <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: "#9a9aa6", paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 }}>ACTIVITY</Text>
            {history.isLoading ? (
              <View style={{ padding: 16 }}>
                <Spinner />
              </View>
            ) : history.isError ? (
              <Text onPress={() => history.refetch()} style={{ padding: 14, fontSize: 13.5, color: "#3a3a42" }}>
                Your history can&apos;t be read right now. Your money isn&apos;t affected. Tap to try again.
              </Text>
            ) : (history.data ?? []).length === 0 ? (
              <Text style={{ padding: 14, fontSize: 13.5, color: "#3a3a42" }}>Nothing yet. Payments you get, send or swap will show up here.</Text>
            ) : (
              (history.data ?? []).map((item) => {
                const first = item.changes[0];
                const amount = first ? BigInt(first.amount) : 0n;
                return (
                  <Pressable
                    key={item.digest}
                    onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, item.digest))}
                    style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 11 }}
                  >
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: TINT[item.kind], alignItems: "center", justifyContent: "center" }}>
                      <Ionicons name={GLYPH[item.kind]} size={20} color="#15151a" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: "#15151a" }}>{TITLE[item.kind]}</Text>
                      <Text style={{ fontSize: 12, color: "#9a9aa6" }}>
                        {item.kind === "cashout" ? "To your bank · " : ""}
                        {item.at ? new Date(item.at).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""}
                      </Text>
                    </View>
                    {first ? (
                      <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: amount > 0n ? "#16c784" : "#15151a" }}>
                        {amount < 0n ? "−" : "+"}
                        {wallet.formatAmount(amount < 0n ? -amount : amount, first.decimals, first.symbol === "SUI" ? 4 : 2)} {first.symbol}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </View>

          <Text onPress={signOut} style={{ textAlign: "center", fontFamily: "Expose-Bold", fontSize: 14, color: "#3a3a42", paddingVertical: 10 }}>
            Sign out
          </Text>
          <Text style={{ textAlign: "center", fontSize: 12, color: "#9a9aa6", lineHeight: 17, paddingHorizontal: 20 }}>
            Signing out only makes this phone forget the wallet. Your passkey and your money stay where they are.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
