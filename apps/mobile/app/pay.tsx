import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { TransactionDataBuilder } from "@mysten/sui/transactions";
import { payRequest, shop, wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { noteJustNow } from "@/lib/just-now";
import { walletConfig } from "@/lib/config";
import { paidBefore, rememberPaid } from "@/lib/pay-request";
import { ShopApiError, orderAction, useOrder } from "@/lib/shop";
import { prepareTransfer, problemText, signAndRun, type PreparedTransfer } from "@/lib/wallet-actions";
import { useBalances } from "@/lib/wallet-data";
import { useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { Bone } from "@/components/skeleton";
import { toast } from "@/components/toaster";
import { MONO } from "@/components/ui";
import { DoneMark, Line, Panel, Primary, ScreenHeader, Secondary } from "@/components/wallet-kit";

/** What is being asked for, whether it came as a link or as an order kept on ReeF's server. */
type Ask = payRequest.PayRequest & { lines: shop.OrderLine[]; shopName: string | null; orderId: string | null };

const body = (t: WalletTheme) => ({ fontSize: 14, lineHeight: 20, color: t.soft }) as const;
const strong = (t: WalletTheme) => ({ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink, textAlign: "right" }) as const;

function Loading({ t }: { t: WalletTheme }) {
  return (
    <Panel t={t}>
      <Bone t={t} width="50%" height={36} />
      <Bone t={t} width="100%" height={14} />
      <Bone t={t} width="80%" height={14} />
      <Bone t={t} width="100%" height={56} radius={28} />
    </Panel>
  );
}

function Notice({ t, title, children }: { t: WalletTheme; title: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <Panel t={t} gap={8}>
      <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink }}>{title}</Text>
      <Text style={body(t)}>{children}</Text>
      <Pressable hitSlop={8} onPress={() => router.replace("/" as never)} style={{ marginTop: 6 }}>
        <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>Go to your wallet</Text>
      </Pressable>
    </Panel>
  );
}

/**
 * "Pay": someone asked to be paid, by a link or a QR code (`q` is the part of
 * the link after the `?`). The screen shows exactly what is asked and to which
 * address, and the payment is still approved here with the payer's own
 * passkey. The link fills the screen in; it can't do anything else. The same
 * rules as the web wallet's /wallet/pay (`payRequest` and `shop` in @umbra/core).
 */
export default function Pay() {
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const query = typeof q === "string" ? q : "";

  const orderId = new URLSearchParams(query).get("order");
  const read = useMemo((): { order: string } | { req: payRequest.PayRequest } | { problem: string } | null => {
    if (!walletConfig) return null;
    if (!payRequest.asksOnce(query)) return { problem: "It asks for two different things." };
    if (orderId !== null) return { order: orderId };
    try {
      return { req: payRequest.parsePayRequest(query, walletConfig) };
    } catch (e) {
      return { problem: problemText(e, "payment") };
    }
  }, [query, orderId]);

  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <ScreenHeader t={t} title="Pay" />
        {!walletConfig || !read ? (
          <Panel t={t}>
            <Text style={body(t)}>The wallet isn&apos;t part of this build.</Text>
          </Panel>
        ) : "problem" in read ? (
          <Notice t={t} title="This link can't be paid">
            {read.problem} Ask whoever sent it for a new one.
          </Notice>
        ) : "order" in read ? (
          <OrderPay t={t} id={read.order} />
        ) : (
          <PayBody t={t} ask={{ ...read.req, lines: [], shopName: null, orderId: null }} />
        )}
      </ScrollView>
    </View>
  );
}

/** An order: read from the server, and shown for paying only while it can still be paid. */
function OrderPay({ t, id }: { t: WalletTheme; id: string }) {
  const config = walletConfig!;
  const [paidHere, setPaidHere] = useState(false);
  const valid = /^[0-9a-f]{32}$/.test(id);
  const order = useOrder(valid ? id : null, paidHere ? false : 6_000);
  const o = order.data;
  if (!valid || (order.isError && order.error instanceof ShopApiError && order.error.status === 404)) {
    return (
      <Notice t={t} title="This order isn't here">
        The link may be cut short. Ask whoever sent it for a new one.
      </Notice>
    );
  }
  if (order.isError && !o) {
    return (
      <Panel t={t}>
        <Text style={body(t)}>Couldn&apos;t load this order.</Text>
        <Secondary t={t} label="Try again" onPress={() => void order.refetch()} />
      </Panel>
    );
  }
  if (!o) return <Loading t={t} />;
  const coin = config.coins.find((c) => c.symbol === o.coin && c.type === o.coinType);
  if (!coin || o.network !== config.network) {
    return (
      <Notice t={t} title="This order can't be paid here">
        It was made for a different network or coin than this wallet uses.
      </Notice>
    );
  }
  const asks = payRequest.requestAmountText(coin, o.amount);
  if (!paidHere) {
    if (o.status === "paid" || o.status === "refunded") {
      const receipt = o.status === "refunded" && o.refundDigest ? o.refundDigest : o.payDigest;
      return (
        <Panel t={t} gap={8}>
          <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink }}>{o.status === "paid" ? "This order is paid" : "This order was refunded"}</Text>
          <Text style={body(t)}>
            {asks}
            {o.shopName ? ` to ${o.shopName}` : ""}
            {o.note ? ` for ${o.note}` : ""}. Nothing more is owed.
          </Text>
          {receipt ? (
            <Pressable hitSlop={8} onPress={() => void Linking.openURL(wallet.explorerTxUrl(config.network, receipt))}>
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>View receipt</Text>
            </Pressable>
          ) : null}
        </Panel>
      );
    }
    if (o.status === "cancelled") {
      return (
        <Notice t={t} title="This order was cancelled">
          Don&apos;t pay it. Ask the shop for a new one.
        </Notice>
      );
    }
    if (!shop.orderPayable(o, Date.now())) {
      return (
        <Notice t={t} title="This order has run out">
          It wasn&apos;t paid in time. Ask the shop for a new one.
        </Notice>
      );
    }
  }
  return <PayBody t={t} ask={{ to: o.owner, coin, amount: o.amount, note: o.note, lines: o.lines, shopName: o.shopName, orderId: o.id }} onPaid={() => setPaidHere(true)} />;
}

type Prepared = PreparedTransfer;

function PayBody({ t, ask: req, onPaid }: { t: WalletTheme; ask: Ask; onPaid?: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const config = walletConfig!;
  const { address, passkeyWallet } = useAuth();
  const balances = useBalances(address);
  const key = req.orderId ? `order=${req.orderId}` : payRequest.payRequestQuery(req);
  const asks = payRequest.requestAmountText(req.coin, req.amount);
  const exact = `${wallet.formatUnits(req.amount, req.coin.decimals)} ${req.coin.symbol}`;

  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [digest, setDigest] = useState<string | null>(null);
  const [before, setBefore] = useState<{ digest: string; at: number } | null>(null);
  useEffect(() => {
    let live = true;
    void paidBefore(key).then((v) => live && setBefore(v));
    return () => {
      live = false;
    };
  }, [key]);

  const held = balances.data?.find((b) => b.coin.symbol === req.coin.symbol)?.total;
  const own = address !== null && wallet.parseRecipient(address) === req.to;
  const enough = held !== undefined && held >= req.amount;

  // Build and try out the payment as soon as it can be paid, so the button signs exactly what
  // was tried, and again each minute so it doesn't go stale.
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!address || own || !enough || digest) return;
    let stale = false;
    (async () => {
      try {
        const { bytes, fee } = await prepareTransfer(address, req.coin, req.amount, req.to);
        // Tell the shop's order which transaction is coming, before it exists anywhere else:
        // that is what ties this payment to this order and to no other.
        if (req.orderId) {
          try {
            await orderAction(req.orderId, "intend", TransactionDataBuilder.getDigestFromBytes(bytes));
          } catch (e) {
            // Refused: the order can't be paid any more. Unreachable: the payment still works, it is just matched more slowly.
            if (e instanceof ShopApiError && e.status === 409) throw new Error("This order can't be paid any more. Go back and open it again to see why.");
          }
        }
        if (stale) return;
        setPrepared({ bytes, fee });
        setProblem(null);
      } catch (e) {
        if (stale) return;
        setPrepared(null);
        setProblem(problemText(e, "payment"));
      }
    })();
    const again = setTimeout(() => setRound((n) => n + 1), 60_000);
    return () => {
      stale = true;
      clearTimeout(again);
    };
  }, [address, own, enough, digest, round, req.coin, req.amount, req.to, req.orderId]);

  async function pay(p: Prepared) {
    if (!passkeyWallet) return;
    setError(null);
    setBusy(true);
    try {
      const done = await signAndRun(passkeyWallet, p.bytes, "send", "The payment failed on the network. Nothing was sent.");
      void rememberPaid(key, done.digest);
      onPaid?.();
      setDigest(done.digest);
      void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
      // Tell the order it is paid; the server checks the chain itself. A few tries, while the network catches up.
      if (req.orderId) {
        const id = req.orderId;
        void (async () => {
          for (let i = 0; i < 12; i++) {
            const now = await orderAction(id, "check", done.digest).catch(() => null);
            if (now && now.status !== "open") return;
            await new Promise((r) => setTimeout(r, 600 + i * 300));
          }
        })();
      }
    } catch (e) {
      setError(problemText(e, "payment"));
      // What was built may be spent or out of date now: build it afresh for the next try.
      setPrepared(null);
      setRound((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  if (digest) {
    return (
      <Panel t={t} gap={8}>
        <DoneMark />
        <Text style={{ fontFamily: "Expose-Black", fontSize: 24, color: t.ink, marginTop: 6 }}>Paid {asks}</Text>
        {req.shopName || req.note ? <Text style={body(t)}>{[req.shopName, req.note].filter(Boolean).join(" · ")}</Text> : null}
        <Text style={{ fontFamily: MONO, fontSize: 12, color: t.soft }}>
          to {req.to.slice(0, 10)}…{req.to.slice(-6)}
        </Text>
        <View style={{ gap: 10, marginTop: 10 }}>
          <Primary t={t} label="Done" onPress={() => (noteJustNow(`Paid ${asks} just now`), router.replace("/" as never))} />
          <Secondary t={t} label="View receipt" onPress={() => void Linking.openURL(wallet.explorerTxUrl(config.network, digest))} />
        </View>
      </Panel>
    );
  }

  return (
    <Panel t={t} gap={10}>
      <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint, textAlign: "center" }}>PAYMENT REQUEST</Text>
      <Text style={{ fontFamily: "Expose-Black", fontSize: 40, color: t.ink, textAlign: "center" }}>{asks}</Text>
      <Text style={{ ...body(t), textAlign: "center" }}>{req.coin.stable ? `${exact} on Sui` : "on Sui"}</Text>

      <View>
        {req.lines.map((l, i) => (
          <Line key={i} t={t} label={`${l.qty} × ${l.name}`}>
            {payRequest.requestAmountText(req.coin, l.price * BigInt(l.qty))}
          </Line>
        ))}
        {req.note ? (
          <Line t={t} label="For">
            <Text style={strong(t)}>{req.note}</Text>
            <Text style={{ fontSize: 11.5, color: t.faint, textAlign: "right" }}>Written by whoever is asking</Text>
          </Line>
        ) : null}
        <Line t={t} label="Pay to">
          {req.shopName ? (
            <>
              <Text style={strong(t)}>{req.shopName}</Text>
              <Text style={{ fontSize: 11.5, color: t.faint, textAlign: "right", marginBottom: 4 }}>A name chosen by the owner of this address</Text>
            </>
          ) : null}
          <Pressable
            accessibilityLabel="Copy the address"
            onPress={async () => {
              await Clipboard.setStringAsync(req.to);
              toast("Address copied");
            }}
            style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}
          >
            <Text style={{ flex: 1, fontFamily: MONO, fontSize: 12, lineHeight: 18, color: t.ink, textAlign: "right" }}>{req.to}</Text>
            <Ionicons name="copy-outline" size={15} color={t.soft} style={{ marginTop: 2 }} />
          </Pressable>
        </Line>
        {address && !own ? (
          <Line t={t} label="Network fee">
            {prepared ? (prepared.fee === 0n ? "None" : `${wallet.formatAmount(prepared.fee, 9, 6)} SUI`) : req.coin.gasless ? "None" : "A little SUI"}
          </Line>
        ) : null}
        {address && !own && held !== undefined ? (
          <Line t={t} label="You have">
            {`${wallet.formatAmount(held, req.coin.decimals, req.coin.stable ? 2 : 4)} ${req.coin.symbol}`}
          </Line>
        ) : null}
      </View>

      {own ? (
        <Text style={body(t)}>This is your own request. Send the link to whoever is paying you; you can&apos;t pay yourself.</Text>
      ) : balances.isError ? (
        <>
          <Text style={body(t)}>Couldn&apos;t load your wallet.</Text>
          <Secondary t={t} label="Try again" onPress={() => void balances.refetch()} />
        </>
      ) : held === undefined ? (
        <Bone t={t} width="100%" height={56} radius={28} />
      ) : !enough ? (
        <>
          <Text style={{ fontSize: 14, lineHeight: 20, color: t.danger }}>
            You don&apos;t have enough {req.coin.symbol} for this: it needs {exact}.
          </Text>
          <Primary t={t} label="Add money" onPress={() => router.push("/receive" as never)} />
          {config.network === wallet.SWAP_NETWORK ? <Secondary t={t} label={`Swap to ${req.coin.symbol}`} onPress={() => router.push("/swap" as never)} /> : null}
        </>
      ) : (
        <>
          {before && !req.orderId ? (
            <View style={{ backgroundColor: t.muted, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, gap: 4 }}>
              <Text style={{ fontSize: 13, lineHeight: 19, color: t.ink }}>
                You already paid this request from this phone on {new Date(before.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}. Paying again sends the money a second time.
              </Text>
              <Pressable hitSlop={8} onPress={() => void Linking.openURL(wallet.explorerTxUrl(config.network, before.digest))}>
                <Text style={{ fontFamily: "Expose-Bold", fontSize: 13, color: t.accent }}>See that receipt</Text>
              </Pressable>
            </View>
          ) : null}
          <Text style={{ fontSize: 13, lineHeight: 19, color: t.soft }}>Only pay people and shops you know. A payment can&apos;t be undone.</Text>
          {!passkeyWallet ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: t.soft }}>Preview only: open your wallet with its passkey to pay.</Text> : null}
          {problem ? <Text style={{ fontSize: 13.5, color: t.danger }}>{problem}</Text> : null}
          {error ? <Text style={{ fontSize: 13.5, color: t.danger }}>{error}</Text> : null}
          <Primary
            t={t}
            label={busy ? "Paying…" : !prepared && !problem ? "Getting ready…" : `Pay ${asks}${before && !req.orderId ? " again" : ""}`}
            busy={busy || (!prepared && !problem)}
            disabled={!passkeyWallet || !prepared}
            onPress={() => prepared && void pay(prepared)}
          />
        </>
      )}
    </Panel>
  );
}
