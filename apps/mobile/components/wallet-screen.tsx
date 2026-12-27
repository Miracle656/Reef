import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Linking, RefreshControl, ScrollView, View, useWindowDimensions } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { wallet } from "@umbra/core";
import { TONE } from "@umbra/ui/tones";
import { useAuth } from "@/lib/auth";
import { takeJustNow } from "@/lib/just-now";
import { walletConfig } from "@/lib/config";
import { toggleHidden, useHidden } from "@/lib/hidden";
import { useOnrampInfo } from "@/lib/onramp";
import { moved, useSuiPrices } from "@/lib/sui-price";
import { useCashoutInfo } from "@/lib/wallet-actions";
import { useBalances, useHistory, usePrices } from "@/lib/wallet-data";
import { toggleWalletTheme, useWalletTheme } from "@/lib/wallet-theme";
import { AddTile, CashoutTile, EarnTile, LinkTile, ShopTile, SwapTile } from "@/components/home-tiles";
import { Clock, BigBalance, Bone, CoinIcon, Eye, Glyph, OnTone, Quiet, ReefMark, Rings, Round, SunMoon, T, Tap, WIDEST, useGround } from "@/components/kit";
import { Payments } from "@/components/payments";
import { toast } from "@/components/toaster";
import { NAV_SPACE, WalletNav } from "@/components/wallet-nav";

/** What the home keeps free at its sides: a little less than a job does, so its tiles are as large as they can be. */
const EDGE = 12;
const GAP = 10;

/** What the balance read the last time it was shown, so a change made elsewhere is seen happening on the way back. */
let lastShown: { address: string; text: string } | null = null;

const ngn = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

const Title = ({ children, aside }: { children: string; aside?: ReactNode }) => (
  <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 4 }}>
    <T w="black" size={28} accessibilityRole="header">
      {children}
    </T>
    {aside}
  </View>
);

/**
 * The wallet on a phone: the balance as large as the screen allows on the
 * home's own colour, what can be done with it in tiles, then what is held and
 * what has happened. The same account as the web wallet at intodreef.xyz (the
 * same passkey gives the same address), and the same look (repo CLAUDE.md
 * D-29). Every action is a screen of its own.
 */
export function WalletScreen() {
  const { address, passkeyWallet } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const page = useGround();
  const theme = useWalletTheme();
  const hidden = useHidden();
  const width = Math.min(useWindowDimensions().width, WIDEST);

  const balances = useBalances(address);
  const prices = usePrices();
  const history = useHistory(address, 5);
  const cashoutInfo = useCashoutInfo(address);
  const onrampInfo = useOnrampInfo(address);
  const day = useSuiPrices("1d", Boolean(address)).data;
  const [pulled, setPulled] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // Coming back from a money action: say what just happened for a few seconds, and fetch the new balance.
  const [justNow, setJustNow] = useState<string | null>(null);
  const { refetch: refetchBalances } = balances;
  const { refetch: refetchHistory } = history;
  useFocusEffect(
    useCallback(() => {
      const line = takeJustNow();
      if (!line) return;
      setJustNow(line);
      void refetchBalances();
      void refetchHistory();
    }, [refetchBalances, refetchHistory]),
  );
  useEffect(() => {
    if (!justNow) return;
    const timer = setTimeout(() => setJustNow(null), 9000);
    return () => clearTimeout(timer);
  }, [justNow]);

  // Dollar coins at face value, plus SUI at its market price when there is one.
  const value = balances.data && walletConfig ? wallet.walletValue(balances.data, prices.data) : null;
  const shownTotal = value ? wallet.formatAmount(value.total, 6) : null;
  const [before] = useState(() => (lastShown && lastShown.address === address ? lastShown.text : undefined));
  useEffect(() => {
    if (shownTotal && address) lastShown = { address, text: shownTotal };
  }, [shownTotal, address]);

  if (!address || !walletConfig) return null;
  const go = (path: string) => () => router.push(path as never);
  const main = walletConfig.network === "mainnet";
  const empty = balances.data !== undefined && balances.data.every((b) => b.total === 0n);
  const rate = cashoutInfo.data?.available ? cashoutInfo.data.rate : null;
  // What the wallet's dollars come to in naira at today's rate: an estimate, like the rate itself.
  const naira = rate && value && value.dollars > 0n ? (Number(value.dollars) / 1e6) * rate : null;
  const cover = (text: string) => (hidden ? "••••" : text);

  const inner = width - EDGE * 2;
  const half = (inner - GAP) / 2;
  const tall = { minHeight: 232, flex: 1 };
  // The tiles that share a row; with an odd one out, the last takes the row to itself.
  const pairs: ((room: number) => ReactNode)[] = [];
  if (walletConfig.network === wallet.SWAP_NETWORK) pairs.push((room) => <SwapTile key="swap" room={room} style={tall} onPress={go("/swap")} price={prices.data?.SUI ? `$${wallet.formatAmount(prices.data.SUI, 6, 4)}` : null} move={moved(day)} day={day} />);
  pairs.push((room) => <LinkTile key="link" room={room} style={tall} onPress={go("/link")} />);
  if (onrampInfo.data?.available) pairs.push((room) => <AddTile key="add" room={room} style={tall} onPress={go("/add")} />);
  if (main) pairs.push((room) => <EarnTile key="earn" room={room} style={tall} onPress={go("/earn")} />);
  const rows = Array.from({ length: Math.ceil(pairs.length / 2) }, (_, i) => pairs.slice(i * 2, i * 2 + 2));

  const copy = async () => {
    await Clipboard.setStringAsync(address);
    toast("Address copied ✓");
  };
  const refresh = async () => {
    setPulled(true);
    await Promise.all([balances.refetch(), history.refetch(), prices.refetch()]);
    setPulled(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: page.paint }}>
      <Clock />
      <ScrollView
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={48}
        onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 1)}
        contentContainerStyle={{ paddingBottom: insets.bottom + NAV_SPACE + 8 }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={() => void refresh()} colors={["#15151a"]} progressBackgroundColor={TONE.home} tintColor="#15151a" progressViewOffset={insets.top} />}
      >
        {/* ---- the colour across the top: whose wallet it is, what is in it, and the two things done most ---- */}
        <OnTone tone="home">
          {/* pulled down past its top, it is still the colour */}
          <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: -900, height: 940, backgroundColor: TONE.home }} />
          <View style={{ backgroundColor: TONE.home, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden", paddingTop: insets.top + 8, paddingBottom: 16 }}>
            <Rings x={88} y={46} />
            <View style={{ width: "100%", maxWidth: WIDEST, alignSelf: "center", paddingHorizontal: 16 }}>
              <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 }}>
                <ReefMark size={34} />
                <Tap scale={0.95} accessibilityLabel="Copy your address" onPress={() => void copy()} style={{ height: 44, borderRadius: 22, paddingLeft: 16, paddingRight: 13, flexDirection: "row", alignItems: "center", gap: 9, backgroundColor: "rgba(21,21,26,0.10)" }}>
                  <T w="monoBold" size={13.5} maxFontSizeMultiplier={1}>
                    {address.slice(0, 6)}…{address.slice(-4)}
                  </T>
                  <Glyph name="copy" size={17} width={2.2} />
                </Tap>
                <View style={{ flex: 1 }} />
                <Round label={hidden ? "Show amounts" : "Hide amounts"} onPress={toggleHidden}>
                  <Eye off={hidden} />
                </Round>
                <Round label={theme.dark ? "Switch to light" : "Switch to dark"} onPress={() => toggleWalletTheme(theme.dark)}>
                  <SunMoon dark={theme.dark} />
                </Round>
              </View>

              <T w="bold" size={17} style={{ marginTop: 26 }} accessibilityRole="header">
                {main ? "You have" : "Test money you have"}
              </T>
              <View style={{ marginTop: 4 }}>
                {shownTotal ? (
                  <BigBalance key={address} text={shownTotal} from={before} hidden={hidden} />
                ) : balances.isError ? (
                  <T w="black" size={38} lh={1.02} style={{ paddingVertical: 14 }}>
                    Couldn&apos;t load your balance.
                  </T>
                ) : (
                  <Bone width="68%" height={112} radius={34} style={{ marginVertical: 10 }} />
                )}
              </View>
              {justNow ? (
                <View accessibilityLiveRegion="polite" style={{ alignSelf: "flex-start", maxWidth: "100%", marginTop: 12, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 24, paddingVertical: 8, paddingLeft: 8, paddingRight: 16, backgroundColor: "#15151a" }}>
                  <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: TONE.home, alignItems: "center", justifyContent: "center" }}>
                    <Glyph name="check" size={16} width={3.6} />
                  </View>
                  <T w="bold" size={15} color="onInk" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {justNow}
                  </T>
                </View>
              ) : null}
              {value && Object.keys(value.priced).length > 0 && !hidden ? (
                <T size={15} style={{ marginTop: 10 }}>
                  {value.dollars > 0n ? `$${wallet.formatAmount(value.dollars, 6)} in dollars, plus your ` : "Your "}
                  SUI at today&apos;s price (about ${wallet.formatAmount(prices.data?.SUI ?? 0n, 6, 4)} each).
                </T>
              ) : null}
              {value && value.unpriced.length > 0 ? (
                <T size={15} style={{ marginTop: 10 }}>
                  Not counting your {value.unpriced.map((b) => `${cover(wallet.formatAmount(b.total, b.coin.decimals, 4))} ${b.coin.symbol}`).join(" and ")}:{prices.isLoading ? " its price is loading." : " its price isn't available right now."}
                </T>
              ) : null}
              {balances.isError ? <Quiet label="Try again" onPress={() => void balances.refetch()} style={{ marginTop: 6, alignSelf: "flex-start", minHeight: 46 }} /> : null}
              {empty && passkeyWallet ? (
                <T size={15} style={{ marginTop: 10 }}>
                  This wallet is empty. Tap Receive to get paid into it. If your money is in a wallet you made on another phone or computer, this is a different one: sign out in Profile, then choose “I already have a wallet”.
                </T>
              ) : null}

              <View style={{ flexDirection: "row", gap: GAP, marginTop: 22 }}>
                <Tap onPress={go("/receive")} style={{ flex: 1, height: 64, borderRadius: 32, backgroundColor: "#f6f5f1", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
                  <Glyph name="down" size={21} />
                  <T w="black" size={18.5} track={-0.02} maxFontSizeMultiplier={1.1}>
                    Receive
                  </T>
                </Tap>
                <Tap onPress={go("/send")} style={{ flex: 1, height: 64, borderRadius: 32, backgroundColor: "#15151a", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
                  <Glyph name="send" size={21} width={2.2} color="#f6f5f1" />
                  <T w="black" size={18.5} track={-0.02} color="onInk" maxFontSizeMultiplier={1.1}>
                    Send
                  </T>
                </Tap>
              </View>
            </View>
          </View>
        </OnTone>

        <View style={{ width: "100%", maxWidth: WIDEST, alignSelf: "center", paddingHorizontal: EDGE, paddingTop: GAP }}>
          <View style={{ gap: GAP }}>
            {cashoutInfo.data?.available ? <CashoutTile room={inner - 32} style={{ minHeight: 204 }} onPress={go("/cashout")} rate={rate ? ngn(rate) : null} line={rate ? (naira && !hidden ? `for $1. Yours comes to about ${ngn(naira)}` : "for every $1") : "Naira, to your bank account"} /> : null}
            {rows.map((row, i) => (
              <View key={i} style={{ flexDirection: "row", gap: GAP }}>
                {row.map((tile) => tile((row.length > 1 ? half : inner) - 32))}
              </View>
            ))}
            <ShopTile room={inner - 32} style={{ minHeight: 176 }} onPress={go("/shop")} />
          </View>

          {/* ---- what is in the wallet ---- */}
          <View style={{ marginTop: 34 }}>
            <Title>Your coins</Title>
            <View style={{ marginTop: 6 }}>
              {balances.isLoading ? (
                <Lines rows={walletConfig.coins.length} />
              ) : balances.isError ? (
                <T size={16} color="soft" style={{ paddingHorizontal: 4 }}>
                  Your coins can&apos;t be read right now. Your money isn&apos;t affected.
                </T>
              ) : (
                (balances.data ?? []).map((b) => {
                  const each = b.coin.symbol === "SUI" ? prices.data?.SUI : undefined;
                  const worth = b.coin.stable ? (b.total * 1_000_000n) / 10n ** BigInt(b.coin.decimals) : value?.priced[b.coin.symbol];
                  return (
                    <Tap key={b.coin.symbol} scale={0.98} onPress={go(`/coin/${b.coin.symbol.toLowerCase()}`)} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10, paddingHorizontal: 4 }}>
                      <CoinIcon symbol={b.coin.symbol} size={52} />
                      <View style={{ flex: 1 }}>
                        <T w="black" size={18} track={-0.02} lh={1.2}>
                          {b.coin.name}
                        </T>
                        <T size={14} color="soft" numberOfLines={1}>
                          {b.coin.gasless ? "No fee to send" : each ? `$${wallet.formatAmount(each, 6, 4)} each` : b.coin.symbol}
                        </T>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <T w="black" size={19} track={-0.025} lh={1.2}>
                          {worth !== undefined ? `$${cover(wallet.formatAmount(worth, 6))}` : "—"}
                        </T>
                        <T size={14} color="soft">
                          {cover(wallet.formatAmount(b.total, b.coin.decimals, b.coin.stable ? 2 : 4))} {b.coin.symbol}
                        </T>
                      </View>
                    </Tap>
                  );
                })
              )}
            </View>
          </View>

          {/* ---- what has happened ---- */}
          <View style={{ marginTop: 30 }}>
            <Title
              aside={
                (history.data ?? []).length > 0 ? (
                  <Tap onPress={go("/activity")} style={{ height: 44, borderRadius: 22, paddingHorizontal: 20, justifyContent: "center", backgroundColor: page.muted }}>
                    <T w="bold" size={15}>
                      See all
                    </T>
                  </Tap>
                ) : undefined
              }
            >
              Activity
            </Title>
            {history.isLoading ? (
              <Lines rows={3} />
            ) : history.isError && !history.data ? (
              <View style={{ paddingHorizontal: 4, gap: 12, marginTop: 6 }}>
                <T size={16} color="soft">
                  Your history can&apos;t be read right now. Your money isn&apos;t affected.
                </T>
                <Quiet label="Try again" onPress={() => void history.refetch()} style={{ alignSelf: "flex-start", minHeight: 46 }} />
              </View>
            ) : (history.data ?? []).length === 0 ? (
              <T size={16} color="soft" style={{ marginTop: 6, paddingHorizontal: 4 }}>
                Nothing yet. Payments you get, send or swap will show up here.
              </T>
            ) : (
              <Payments items={history.data!} />
            )}
          </View>

          <T size={14} color="soft" onPress={() => void Linking.openURL(wallet.explorerAddressUrl(walletConfig!.network, address))} style={{ marginTop: 24, paddingHorizontal: 4, textDecorationLine: "underline" }}>
            View this wallet on the Sui explorer
          </T>
        </View>
      </ScrollView>
      {/* What scrolls never runs under the clock: that strip stays the colour. At rest there is nothing to hide, and the rings run on to the top. */}
      {scrolled ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, backgroundColor: TONE.home }} /> : null}
      <WalletNav />
    </View>
  );
}

/** Lines still loading: a round shape and two bars each, where they will be. */
export function Lines({ rows }: { rows: number }) {
  return (
    <View accessibilityLabel="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10, paddingHorizontal: 4 }}>
          <Bone width={52} height={52} radius={26} />
          <View style={{ flex: 1, gap: 7 }}>
            <Bone width="46%" height={15} />
            <Bone width="30%" height={12} />
          </View>
          <Bone width={74} height={18} radius={9} />
        </View>
      ))}
    </View>
  );
}
