import { useEffect, useState } from "react";
import { Linking, ScrollView, Share, Pressable, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { payRequest, shop, wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { useNewestActivity } from "@/lib/pay-request";
import { createOrder, orderAction, useMyShop, useOrder } from "@/lib/shop";
import { problemText } from "@/lib/wallet-actions";
import { walletClient } from "@/lib/wallet-client";
import { useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { toast } from "@/components/toaster";
import { MONO } from "@/components/ui";
import { DoneMark, Panel, Primary, ScreenHeader } from "@/components/wallet-kit";

type Mode = "address" | "request";

/**
 * "Receive", on a screen of its own: the wallet's address as a QR code to be
 * scanned and as text to copy or share, or a request for an exact amount,
 * which is what a shop shows a customer. The same two tabs as the web wallet.
 */
export default function Receive() {
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const { address } = useAuth();
  const [mode, setMode] = useState<Mode>("address");

  if (!address || !walletConfig) return null;
  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <ScreenHeader t={t} title="Receive" />
        <Panel t={t} gap={16}>
          <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: t.muted, borderRadius: 999, padding: 4 }}>
            {(
              [
                ["address", "My address"],
                ["request", "Request an amount"],
              ] as const
            ).map(([key, label]) => (
              <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: mode === key }} onPress={() => setMode(key)} style={{ flex: 1, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: mode === key ? t.ink : "transparent" }}>
                <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: mode === key ? t.background : t.soft }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {mode === "address" ? <AddressPanel t={t} address={address} /> : <RequestPanel t={t} address={address} />}
        </Panel>
      </ScrollView>
    </View>
  );
}

function AddressPanel({ t, address }: { t: WalletTheme; address: string }) {
  const symbols = walletConfig!.coins.map((c) => c.symbol);
  const coins = symbols.length > 1 ? `${symbols.slice(0, -1).join(", ")} or ${symbols[symbols.length - 1]}` : symbols[0];
  const test = walletConfig!.network === "testnet";

  const copy = async () => {
    await Clipboard.setStringAsync(address);
    toast("Address copied");
  };
  const button = { flex: 1, height: 52, borderRadius: 26, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 } as const;

  return (
    <>
      <View style={{ gap: 4 }}>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 22, color: t.ink }}>Get paid</Text>
        <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>
          Show this code or share the address to get paid in {coins} on {test ? "Sui testnet" : "Sui"}.
        </Text>
      </View>

      {/* Always dark on white, whatever the theme, so every scanner reads it. */}
      <View style={{ alignSelf: "center", backgroundColor: "#fff", padding: 16, borderRadius: 26 }}>
        <QRCode value={address} size={212} color="#0b0b0f" backgroundColor="#ffffff" ecl="M" />
      </View>

      <View style={{ gap: 6 }}>
        <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint }}>YOUR ADDRESS</Text>
        <Text selectable style={{ fontFamily: MONO, fontSize: 12.5, lineHeight: 19, color: t.ink, backgroundColor: t.muted, padding: 12, borderRadius: 14, overflow: "hidden" }}>
          {address}
        </Text>
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <Pressable onPress={copy} style={{ ...button, backgroundColor: t.accent }}>
          <Ionicons name="copy-outline" size={17} color="#fff" />
          <Text style={{ fontFamily: "Expose-Black", fontSize: 15, color: "#fff" }}>Copy</Text>
        </Pressable>
        <Pressable onPress={() => void Share.share({ message: address }).catch(() => undefined)} style={{ ...button, borderWidth: 1, borderColor: t.cardBorder }}>
          <Ionicons name="share-outline" size={17} color={t.ink} />
          <Text style={{ fontFamily: "Expose-Black", fontSize: 15, color: t.ink }}>Share</Text>
        </Pressable>
      </View>

      <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.soft }}>
        {test
          ? "This is test money. Send only Sui testnet coins here."
          : "Use the Sui network only. Money sent to this address on another network (Ethereum, Base, BNB, Solana) can't be recovered."}
      </Text>
    </>
  );
}

/** A request on the screen: what was asked, and what this wallet held of that coin when it went up. */
type Asked = {
  req: payRequest.PayRequest;
  since: number;
  before: bigint;
  /** the order kept on ReeF's server for this request; null when it couldn't be made and the link itself carries the request */
  orderId: string | null;
};
type Step = { name: "form" } | ({ name: "waiting" } & Asked) | ({ name: "paid"; at: number } & Asked);

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/**
 * Ask for an exact amount: type it, show the code, and the screen says "Paid"
 * when the money lands. The code is a link to ReeF's pay page with the amount
 * filled in; the customer still checks and approves it on their own phone.
 */
function RequestPanel({ t, address }: { t: WalletTheme; address: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const config = walletConfig!;
  const myShop = useMyShop(address);
  // Dollars first: that is what a price is in.
  const coins = [...config.coins].sort((a, b) => Number(b.stable) - Number(a.stable));
  const [symbol, setSymbol] = useState(coins[0]?.symbol ?? "");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const coin = coins.find((c) => c.symbol === symbol) ?? coins[0];
  const waiting = step.name === "waiting" ? step : null;
  const paid = step.name === "paid" ? step : null;

  const held = async (c: wallet.WalletCoin) => (await wallet.getWalletBalances(walletClient!, address, [c]))[0]?.total ?? 0n;

  // While the code is up, look at the balance every couple of seconds: that is the quickest way to know.
  const watch = useQuery({
    queryKey: ["pay-request-watch", address, waiting?.req.coin.symbol, waiting?.since],
    enabled: Boolean(waiting && walletClient),
    refetchInterval: 2_500,
    gcTime: 0,
    queryFn: () => held(waiting!.req.coin),
  });
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    if (!waiting || watch.data === undefined) return;
    if (!payRequest.balancePaid(waiting.before, watch.data, waiting.req.amount)) return;
    // With an order, "paid" is the order being paid: the money is here, now find which payment it was.
    if (waiting.orderId) return setSeen(waiting.orderId);
    setStep({ ...waiting, name: "paid", at: Date.now() });
    void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
    void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
  }, [waiting, watch.data, qc]);

  // The order itself: a ReeF payer's wallet marks it paid the moment it pays.
  const order = useOrder(waiting?.orderId ?? null, waiting ? 2_000 : false);
  const landed = Boolean(waiting?.orderId && seen === waiting.orderId);
  useEffect(() => {
    // A payment from another wallet says nothing to ReeF: once the money is seen, ask the server to find it.
    if (!landed || !waiting?.orderId) return;
    const id = waiting.orderId;
    let stopped = false;
    let tries = 0;
    const look = async () => {
      if (stopped || tries++ > 40) return;
      const now = await orderAction(id, "check").catch(() => null);
      if (stopped) return;
      if (now && now.status !== "open") return void qc.setQueryData(["shop", "order", id], now);
      setTimeout(look, 3_000);
    };
    void look();
    return () => {
      stopped = true;
    };
  }, [landed, waiting?.orderId, qc]);

  // The history says who paid and gives the receipt; it trails the balance by a few seconds.
  const [payment, setPayment] = useState<{ for: number; digest: string; from: string | null } | null>(null);
  useEffect(() => {
    if (!waiting?.orderId || order.data?.id !== waiting.orderId || order.data.status !== "paid") return;
    setPayment({ for: waiting.since, digest: order.data.payDigest!, from: order.data.payer });
    setStep({ ...waiting, name: "paid", at: Date.now() });
    void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
    void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
    void qc.invalidateQueries({ queryKey: ["shop", "sales"] });
  }, [waiting, order.data, qc]);
  const found = paid && payment?.for === paid.since ? payment : null;
  const newest = useNewestActivity(address, paid && !found ? 4_000 : 45_000);
  useEffect(() => {
    if (!paid || found || !newest.data) return;
    const hit = payRequest.findPayment(newest.data.items, paid.req, paid.since);
    if (hit) setPayment({ for: paid.since, digest: hit.digest, from: hit.counterparty });
  }, [paid, found, newest.data]);

  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const today = newest.data ? payRequest.takings(newest.data.items, config.coins, midnight.getTime()) : null;
  // The newest page may not reach back to this morning on a busy day.
  const oldest = newest.data?.items[newest.data.items.length - 1]?.at ?? null;
  const todayPartial = Boolean(newest.data?.more && oldest !== null && oldest >= midnight.getTime());

  if (!coin) return null;

  async function create() {
    setError(null);
    let value: bigint;
    try {
      value = payRequest.requestAmount(amount, coin!);
    } catch (e) {
      return setError(problemText(e, "request"));
    }
    if (!walletClient) return setError("The wallet isn't available here");
    setBusy(true);
    try {
      const before = await held(coin!);
      const tidy = payRequest.tidyNote(note);
      // Kept on ReeF's server so this payment is told apart from every other. If that can't be done, the link alone still works.
      const made = await createOrder({ owner: address, coin: coin!.symbol, amount: value, ...(tidy ? { note: tidy } : {}) }).catch(() => null);
      setSeen(null);
      // A little before now: the network's clock and this phone's don't agree to the second.
      setStep({ name: "waiting", req: { to: address, coin: coin!, amount: value, note: tidy }, since: Date.now() - 30_000, before, orderId: made?.id ?? null });
    } catch {
      setError("Couldn't reach the network. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function again() {
    // Nobody is going to pay it now: take it off the list of orders waiting for this amount.
    if (waiting?.orderId) void orderAction(waiting.orderId, "cancel").catch(() => undefined);
    setAmount("");
    setNote("");
    setError(null);
    setStep({ name: "form" });
  }

  const link = { fontFamily: "Expose-Bold", fontSize: 13.5, color: t.accent } as const;
  const takingsLine =
    today && today.count > 0 ? (
      <Pressable onPress={() => router.push("/activity" as never)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: t.muted, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12 }}>
        <Text style={{ fontSize: 14, color: t.soft }}>Received today</Text>
        <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.ink }}>
          ${wallet.formatAmount(today.total, 6)}
          {todayPartial ? "+" : ""}
          <Text style={{ fontFamily: undefined, color: t.soft }}>
            {" "}· {today.count}
            {todayPartial ? "+" : ""} {today.count === 1 ? "payment" : "payments"}
          </Text>
        </Text>
      </Pressable>
    ) : null;

  if (paid) {
    const got = payRequest.requestAmountText(paid.req.coin, paid.req.amount);
    return (
      <View accessibilityLiveRegion="polite" style={{ alignItems: "center", gap: 6 }}>
        <DoneMark />
        <Text style={{ fontFamily: "Expose-Black", fontSize: 22, color: t.ink, marginTop: 8 }}>Paid {got}</Text>
        <Text style={{ fontSize: 14, color: t.soft, textAlign: "center" }}>
          {paid.req.note ? `${paid.req.note} · ` : ""}
          {paid.req.coin.stable ? `${paid.req.coin.symbol} is in your wallet.` : "It is in your wallet."}
        </Text>
        <View style={{ minHeight: 22, flexDirection: "row", alignItems: "center", gap: 6 }}>
          {found ? (
            <>
              {found.from ? <Text style={{ fontFamily: MONO, fontSize: 13, color: t.soft }}>From {short(found.from)} ·</Text> : null}
              <Pressable hitSlop={8} onPress={() => void Linking.openURL(wallet.explorerTxUrl(config.network, found.digest))}>
                <Text style={link}>View receipt</Text>
              </Pressable>
            </>
          ) : Date.now() - paid.at < 90_000 ? (
            <Text style={{ fontSize: 13, color: t.soft }}>Finding the receipt…</Text>
          ) : (
            <Pressable hitSlop={8} onPress={() => router.push("/activity" as never)}>
              <Text style={link}>See it in your activity</Text>
            </Pressable>
          )}
        </View>
        <View style={{ alignSelf: "stretch", marginTop: 10, gap: 14 }}>
          <Primary t={t} label="New request" onPress={again} />
          {takingsLine}
        </View>
      </View>
    );
  }

  if (waiting) {
    const url = waiting.orderId ? `${WALLET_API_URL}${shop.orderPayPath(waiting.orderId)}` : payRequest.payRequestUrl(WALLET_API_URL, waiting.req);
    const asks = payRequest.requestAmountText(waiting.req.coin, waiting.req.amount);
    const button = { flex: 1, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" } as const;
    return (
      <View style={{ alignItems: "center", gap: 4 }}>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 34, color: t.ink }}>{asks}</Text>
        <Text style={{ fontSize: 14, color: t.soft, textAlign: "center" }}>
          {waiting.req.coin.stable ? `in ${waiting.req.coin.symbol}` : "on Sui"}
          {waiting.req.note ? ` · ${waiting.req.note}` : ""}
        </Text>
        {/* Always dark on white, whatever the theme, so every scanner reads it. */}
        <View accessible accessibilityLabel={`A code to pay ${asks}`} style={{ backgroundColor: "#fff", padding: 14, borderRadius: 22, marginTop: 12 }}>
          <QRCode value={url} size={212} color="#0b0b0f" backgroundColor="#ffffff" ecl="M" />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 }}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: "#16c784" }} />
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.ink }}>{landed ? "Money received. Confirming the payment…" : "Waiting for payment"}</Text>
        </View>
        <Text style={{ fontSize: 13, lineHeight: 19, color: t.soft, textAlign: "center", maxWidth: 300 }}>
          The customer scans this with their phone camera or their ReeF wallet. This screen changes when the money lands.
        </Text>
        <View style={{ alignSelf: "stretch", flexDirection: "row", gap: 10, marginTop: 14 }}>
          <Pressable
            onPress={() => void Share.share({ message: `Pay ${asks}${waiting.req.note ? ` for ${waiting.req.note}` : ""} with ReeF: ${url}` }).catch(() => undefined)}
            style={{ ...button, backgroundColor: t.accent }}
          >
            <Text style={{ fontFamily: "Expose-Black", fontSize: 15, color: "#fff" }}>Share link</Text>
          </Pressable>
          <Pressable
            onPress={async () => {
              await Clipboard.setStringAsync(url);
              toast("Link copied");
            }}
            style={{ ...button, borderWidth: 1, borderColor: t.cardBorder }}
          >
            <Text style={{ fontFamily: "Expose-Black", fontSize: 15, color: t.ink }}>Copy link</Text>
          </Pressable>
        </View>
        <Pressable onPress={again} hitSlop={8} style={{ marginTop: 14 }}>
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.soft, textDecorationLine: "underline" }}>Cancel this request</Text>
        </Pressable>
      </View>
    );
  }

  let asking: bigint | null = null;
  try {
    asking = payRequest.requestAmount(amount, coin);
  } catch {
    asking = null;
  }
  const eyebrow = { fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint } as const;
  const input = { backgroundColor: t.muted, color: t.ink, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16 } as const;

  return (
    <>
      <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>Type what you are owed. The customer scans the code, checks it and pays, with no network fee on dollars.</Text>

      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {coins.map((c) => {
          const on = c.symbol === coin.symbol;
          return (
            <Pressable
              key={c.symbol}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => (setSymbol(c.symbol), setError(null))}
              style={{ height: 38, paddingHorizontal: 16, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.ink : "transparent", borderWidth: 1, borderColor: on ? t.ink : t.cardBorder }}
            >
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: on ? t.background : t.soft }}>{c.symbol}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={eyebrow}>{coin.stable ? "AMOUNT IN DOLLARS" : "AMOUNT"}</Text>
        <TextInput value={amount} onChangeText={(v) => (setAmount(v), setError(null))} placeholder="0.00" placeholderTextColor={t.faint} keyboardType="decimal-pad" autoCorrect={false} style={{ ...input, fontFamily: MONO }} />
      </View>

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={eyebrow}>WHAT IS IT FOR?</Text>
          <Text style={{ fontSize: 11.5, color: t.faint }}>Optional</Text>
        </View>
        <TextInput value={note} onChangeText={setNote} placeholder="Blue dress, size M" placeholderTextColor={t.faint} maxLength={payRequest.PAY_NOTE_MAX} style={input} />
      </View>

      {error ? <Text style={{ fontSize: 13.5, color: t.danger }}>{error}</Text> : null}

      <Primary t={t} label={asking !== null ? `Request ${payRequest.requestAmountText(coin, asking)}` : "Request"} onPress={() => void create()} busy={busy} disabled={asking === null} />
      {takingsLine}
      <Pressable onPress={() => router.push("/shop" as never)} style={{ flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: t.cardBorder, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.ink }}>{myShop.data ? myShop.data.name : "Open a shop"}</Text>
          <Text style={{ fontSize: 13, lineHeight: 18, color: t.soft }}>{myShop.data ? "Your price list, your sales and refunds." : "A page with your prices that customers pay from, and a list of every sale."}</Text>
        </View>
        <Ionicons name="arrow-forward" size={19} color={t.soft} />
      </Pressable>
    </>
  );
}
