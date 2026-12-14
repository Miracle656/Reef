import { useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Share, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { payRequest, shop, wallet, type passkey } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { ShopApiError, orderAction, useMyShop, useSales, useSaveShop, type ShopDraft } from "@/lib/shop";
import { prepareTransfer, problemText, signAndRun, type PreparedTransfer } from "@/lib/wallet-actions";
import { useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { Bone } from "@/components/skeleton";
import { toast } from "@/components/toaster";
import { MONO } from "@/components/ui";
import { Panel, Primary, ScreenHeader, Secondary } from "@/components/wallet-kit";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const errorText = (e: unknown) => (e instanceof ShopApiError ? e.message : problemText(e, "refund"));
const eyebrow = (t: WalletTheme) => ({ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint }) as const;
const body = (t: WalletTheme) => ({ fontSize: 14, lineHeight: 20, color: t.soft }) as const;
const field = (t: WalletTheme) => ({ backgroundColor: t.muted, color: t.ink, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16 }) as const;
const SITE = WALLET_API_URL.replace(/^https?:\/\//, "");

function Skeleton({ t }: { t: WalletTheme }) {
  return (
    <View style={{ gap: 12 }}>
      <Bone t={t} width="60%" height={26} />
      <Bone t={t} width="100%" height={48} radius={16} />
      <Bone t={t} width="100%" height={48} radius={16} />
      <Bone t={t} width="100%" height={56} radius={28} />
    </View>
  );
}

/**
 * "Shop", on the phone: the wallet's shop. Its sales, with refunds, and the
 * page customers pay from (a name, a link and a price list), which the owner's
 * passkey signs each time it changes. The same shop as on the web wallet: both
 * talk to the same server.
 */
export default function Shop() {
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const { address, passkeyWallet } = useAuth();
  const mine = useMyShop(address);
  const [tab, setTab] = useState<"sales" | "page">("sales");

  if (!address || !walletConfig) return null;

  let content: React.ReactNode;
  if (mine.isLoading) {
    content = (
      <Panel t={t}>
        <Skeleton t={t} />
      </Panel>
    );
  } else if (mine.isError) {
    content = (
      <Panel t={t}>
        <Text style={body(t)}>{mine.error instanceof ShopApiError && mine.error.status === 503 ? "Shops aren't switched on here yet." : "Couldn't load your shop."}</Text>
        <Secondary t={t} label="Try again" onPress={() => void mine.refetch()} />
      </Panel>
    );
  } else if (!mine.data) {
    content = (
      <Panel t={t} gap={12}>
        <Text style={eyebrow(t)}>NEW SHOP</Text>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 28, lineHeight: 31, color: t.ink }}>Sell from your wallet.</Text>
        <Text style={body(t)}>A page with your name and prices. Customers pick what they want and pay you in dollars, straight into this wallet.</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {(
            [
              ["$0", "fee on dollars"],
              ["~2 s", "to be paid"],
              ["1 tap", "to refund"],
            ] as const
          ).map(([big, small]) => (
            <View key={small} style={{ flex: 1, backgroundColor: t.muted, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 6, alignItems: "center" }}>
              <Text style={{ fontFamily: "Expose-Black", fontSize: 17, color: t.ink }}>{big}</Text>
              <Text style={{ fontSize: 12, color: t.soft, marginTop: 2, textAlign: "center" }}>{small}</Text>
            </View>
          ))}
        </View>
        <ShopEditor t={t} owner={passkeyWallet} current={null} />
      </Panel>
    );
  } else {
    const s = mine.data;
    content = (
      <Panel t={t} gap={12}>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 22, color: t.ink }}>{s.name}</Text>
        <ShopLink t={t} handle={s.handle} />
        <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: t.muted, borderRadius: 999, padding: 4 }}>
          {(
            [
              ["sales", "Sales"],
              ["page", "Shop page"],
            ] as const
          ).map(([key, label]) => (
            <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} onPress={() => setTab(key)} style={{ flex: 1, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: tab === key ? t.ink : "transparent" }}>
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: tab === key ? t.background : t.soft }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {tab === "sales" ? <Sales t={t} address={address} owner={passkeyWallet} current={s} /> : <ShopEditor key={s.updatedAtMs} t={t} owner={passkeyWallet} current={s} />}
      </Panel>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <ScreenHeader t={t} title="Shop" />
        {content}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ShopLink({ t, handle }: { t: WalletTheme; handle: string }) {
  const url = `${WALLET_API_URL}${shop.shopPath(handle)}`;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: t.muted, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11 }}>
      <Pressable style={{ flex: 1 }} onPress={() => void Linking.openURL(url)} accessibilityRole="link" accessibilityLabel="Open my shop page">
        <Text numberOfLines={1} style={{ fontFamily: MONO, fontSize: 13, color: t.ink }}>
          {url.replace(/^https?:\/\//, "")}
        </Text>
      </Pressable>
      <Pressable
        hitSlop={8}
        accessibilityLabel="Copy the shop link"
        onPress={async () => {
          await Clipboard.setStringAsync(url);
          toast("Link copied");
        }}
      >
        <Ionicons name="copy-outline" size={18} color={t.soft} />
      </Pressable>
      <Pressable hitSlop={8} onPress={() => void Share.share({ message: `My shop on ReeF: ${url}` }).catch(() => undefined)}>
        <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>Share</Text>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------------------
// The shop page: name, link, price list
// ---------------------------------------------------------------------------

type Row = { id: string; name: string; price: string };

function ShopEditor({ t, owner, current }: { t: WalletTheme; owner: passkey.PasskeyWallet | null; current: shop.Shop | null }) {
  const save = useSaveShop();
  const config = walletConfig!;
  const dollars = config.coins.filter((c) => c.stable);
  const [name, setName] = useState(current?.name ?? "");
  const [handle, setHandle] = useState(current?.handle ?? "");
  /** until the link is typed by hand, it follows the name */
  const [handleTyped, setHandleTyped] = useState(Boolean(current));
  const [about, setAbout] = useState(current?.about ?? "");
  const [symbol, setSymbol] = useState(current?.coin ?? dollars[0]?.symbol ?? config.coins[0]?.symbol ?? "");
  const coin = config.coins.find((c) => c.symbol === symbol) ?? config.coins[0]!;
  const [rows, setRows] = useState<Row[]>(() => (current?.items ?? []).map((i) => ({ id: i.id, name: i.name, price: wallet.formatUnits(i.price, coin.decimals) })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const shownHandle = handleTyped ? handle : shop.suggestHandle(name);
  const touch = () => {
    setError(null);
    setSaved(false);
  };

  async function submit() {
    if (!owner) return;
    setError(null);
    const items: shop.ShopItem[] = [];
    for (const l of rows) {
      if (!l.name.trim() && !l.price.trim()) continue; // an empty row
      if (!l.name.trim()) return setError("Every item needs a name.");
      try {
        items.push({ id: l.id, name: l.name, price: payRequest.requestAmount(l.price, coin) });
      } catch (e) {
        return setError(`${l.name.trim()}: ${problemText(e, "price").replace("ask for", "charge")}`);
      }
    }
    const draft: ShopDraft = { handle: shownHandle, name, about, coin: coin.symbol, items };
    setBusy(true);
    try {
      await save(owner, draft, current);
      setSaved(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        <Text style={eyebrow(t)}>SHOP NAME</Text>
        <TextInput value={name} onChangeText={(v) => (setName(v), touch())} placeholder="Ada's Fashion" placeholderTextColor={t.faint} maxLength={shop.SHOP_NAME_MAX} style={field(t)} />
      </View>

      <View style={{ gap: 6 }}>
        <Text style={eyebrow(t)}>SHOP LINK</Text>
        <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: t.muted, borderRadius: 16, paddingLeft: 14 }}>
          <Text style={{ fontFamily: MONO, fontSize: 12.5, color: t.faint }}>{SITE}/shop/</Text>
          <TextInput
            value={shownHandle}
            onChangeText={(v) => {
              setHandle(v.toLowerCase().replace(/[^a-z0-9-]/g, ""));
              setHandleTyped(true);
              touch();
            }}
            placeholder="adas-fashion"
            placeholderTextColor={t.faint}
            maxLength={30}
            autoCapitalize="none"
            autoCorrect={false}
            style={{ flex: 1, color: t.ink, fontFamily: MONO, fontSize: 13, paddingVertical: 14, paddingRight: 14 }}
          />
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={eyebrow(t)}>ABOUT</Text>
          <Text style={{ fontSize: 11.5, color: t.faint }}>Optional</Text>
        </View>
        <TextInput value={about} onChangeText={(v) => (setAbout(v), touch())} placeholder="Dresses, made in Lagos" placeholderTextColor={t.faint} maxLength={shop.SHOP_ABOUT_MAX} style={field(t)} />
      </View>

      {dollars.length > 1 ? (
        <View style={{ gap: 6 }}>
          <Text style={eyebrow(t)}>GET PAID IN</Text>
          <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {dollars.map((c) => {
              const on = c.symbol === coin.symbol;
              return (
                <Pressable
                  key={c.symbol}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => (setSymbol(c.symbol), touch())}
                  style={{ height: 38, paddingHorizontal: 16, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.ink : "transparent", borderWidth: 1, borderColor: on ? t.ink : t.cardBorder }}
                >
                  <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: on ? t.background : t.soft }}>{c.symbol}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <Text style={eyebrow(t)}>PRICE LIST</Text>
        {rows.map((l, i) => (
          <View key={l.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TextInput
              accessibilityLabel={`Item ${i + 1} name`}
              value={l.name}
              onChangeText={(v) => (setRows((all) => all.map((x) => (x.id === l.id ? { ...x, name: v } : x))), touch())}
              placeholder="Blue dress"
              placeholderTextColor={t.faint}
              maxLength={shop.SHOP_ITEM_NAME_MAX}
              style={{ ...field(t), flex: 1 }}
            />
            <View style={{ width: 104, flexDirection: "row", alignItems: "center", backgroundColor: t.muted, borderRadius: 16, paddingLeft: 12 }}>
              <Text style={{ fontSize: 15, color: t.soft }}>$</Text>
              <TextInput
                accessibilityLabel={`Item ${i + 1} price`}
                value={l.price}
                onChangeText={(v) => (setRows((all) => all.map((x) => (x.id === l.id ? { ...x, price: v } : x))), touch())}
                placeholder="0.00"
                placeholderTextColor={t.faint}
                keyboardType="decimal-pad"
                style={{ flex: 1, color: t.ink, fontFamily: MONO, fontSize: 15, paddingVertical: 13, paddingHorizontal: 6 }}
              />
            </View>
            <Pressable accessibilityLabel={`Remove item ${i + 1}`} hitSlop={6} onPress={() => (setRows((all) => all.filter((x) => x.id !== l.id)), touch())} style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="close" size={18} color={t.soft} />
            </Pressable>
          </View>
        ))}
        {rows.length < shop.SHOP_MAX_ITEMS ? (
          <Pressable
            accessibilityLabel="Add an item"
            onPress={() => (setRows((all) => [...all, { id: shop.randomId(4), name: "", price: "" }]), touch())}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderStyle: "dashed", borderColor: t.cardBorder, borderRadius: 16, paddingHorizontal: 14, paddingVertical: rows.length ? 10 : 16 }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.ink, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="add" size={20} color={t.background} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.ink }}>{rows.length ? "Add another item" : "Add your first item"}</Text>
              {rows.length ? null : <Text style={{ fontSize: 13, color: t.soft }}>Or leave the list empty and customers type any amount.</Text>}
            </View>
          </Pressable>
        ) : null}
      </View>

      {!owner ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: t.soft }}>Preview only: open your wallet with its passkey to save.</Text> : null}
      {error ? <Text style={{ fontSize: 13.5, color: t.danger }}>{error}</Text> : null}
      {saved ? (
        <Pressable onPress={() => void Linking.openURL(`${WALLET_API_URL}${shop.shopPath(shownHandle)}`)}>
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.ink }}>
            Saved. Your shop is live at <Text style={{ color: t.accent }}>/shop/{shownHandle}</Text>
          </Text>
        </Pressable>
      ) : null}
      <Primary t={t} label={busy ? "Saving…" : current ? "Save changes" : "Open my shop"} busy={busy} disabled={!owner || Array.from(name.trim()).length < 2 || shownHandle.length < 3} onPress={() => void submit()} />
      <Text style={{ fontSize: 12.5, color: t.faint, textAlign: "center" }}>Your passkey signs the page, so only you can change it.</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Sales, and refunds
// ---------------------------------------------------------------------------

function Sales({ t, address, owner, current }: { t: WalletTheme; address: string; owner: passkey.PasskeyWallet | null; current: shop.Shop }) {
  const router = useRouter();
  const config = walletConfig!;
  const sales = useSales(current);
  const save = useSaveShop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  if (sales.isLoading) return <Skeleton t={t} />;
  if (sales.isError) {
    return (
      <>
        <Text style={body(t)}>Couldn&apos;t load your sales.</Text>
        <Secondary t={t} label="Try again" onPress={() => void sales.refetch()} />
      </>
    );
  }
  if (sales.data === null || sales.data === undefined) {
    // The shop was made on another device: this one has no key to its sales yet.
    return (
      <>
        <Text style={body(t)}>Your sales say who bought what, so each device needs your say-so to read them. This phone doesn&apos;t have it yet.</Text>
        {error ? <Text style={{ fontSize: 13.5, color: t.danger }}>{error}</Text> : null}
        <Primary
          t={t}
          label="Show my sales on this phone"
          busy={busy}
          disabled={!owner}
          onPress={async () => {
            if (!owner) return;
            setError(null);
            setBusy(true);
            try {
              await save(owner, { handle: current.handle, name: current.name, about: current.about, coin: current.coin, items: current.items }, current);
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      </>
    );
  }

  const orders = sales.data;
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  // Dollars only, and what was refunded isn't takings.
  const dollarsOf = (o: shop.ShopOrder) => (config.coins.find((c) => c.symbol === o.coin)?.stable ? o.amount - (o.refundAmount ?? 0n) : 0n);
  const today = orders.filter((o) => (o.paidAtMs ?? 0) >= midnight.getTime() && o.status === "paid");
  const todayTotal = today.reduce((n, o) => n + dollarsOf(o), 0n);

  return (
    <View style={{ gap: 4 }}>
      <View style={{ backgroundColor: t.muted, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, gap: 4 }}>
        <Text style={eyebrow(t)}>TODAY</Text>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 30, color: t.ink }}>${wallet.formatAmount(todayTotal, 6)}</Text>
        <Text style={{ fontSize: 13, color: t.soft }}>{today.length === 0 ? "No sales yet today." : `${today.length} ${today.length === 1 ? "sale" : "sales"}`}</Text>
      </View>

      {orders.length === 0 ? (
        <Pressable onPress={() => router.push("/receive" as never)} style={{ marginTop: 10 }}>
          <Text style={body(t)}>
            Nothing sold yet. Share your shop link, or use <Text style={{ fontFamily: "Expose-Bold", color: t.accent }}>Receive → Request an amount</Text> at the counter.
          </Text>
        </Pressable>
      ) : (
        orders.map((o) => {
          const coin = config.coins.find((c) => c.symbol === o.coin);
          const title = o.lines.length ? o.lines.map((l) => `${l.qty} × ${l.name}`).join(", ") : (o.note ?? "Payment");
          const isOpen = open === o.id;
          return (
            <View key={o.id} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.cardBorder }}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => setOpen(isOpen ? null : o.id)} style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontFamily: "Expose-Bold", fontSize: 14.5, color: t.ink }}>
                    {title}
                  </Text>
                  <Text style={{ fontSize: 12.5, color: t.soft, marginTop: 2 }}>
                    {o.paidAtMs ? new Date(o.paidAtMs).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""}
                    {o.payer ? ` · ${short(o.payer)}` : ""}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontFamily: "Expose-Bold", fontSize: 14.5, color: o.status === "refunded" ? t.soft : t.ink, textDecorationLine: o.status === "refunded" ? "line-through" : "none" }}>
                    {coin ? payRequest.requestAmountText(coin, o.amount) : o.amount.toString()}
                  </Text>
                  {o.status === "refunded" ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 12, color: t.soft }}>Refunded</Text> : null}
                </View>
              </Pressable>
              {isOpen && coin ? <SaleDetail t={t} order={o} coin={coin} address={address} owner={owner} /> : null}
            </View>
          );
        })
      )}
    </View>
  );
}

function SaleDetail({ t, order, coin, address, owner }: { t: WalletTheme; order: shop.ShopOrder; coin: wallet.WalletCoin; address: string; owner: passkey.PasskeyWallet | null }) {
  const qc = useQueryClient();
  const config = walletConfig!;
  const [prepared, setPrepared] = useState<PreparedTransfer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = payRequest.requestAmountText(coin, order.amount);
  const link = { fontFamily: "Expose-Bold", fontSize: 13.5, color: t.accent } as const;

  async function start() {
    setError(null);
    setBusy(true);
    try {
      setPrepared(await prepareTransfer(address, coin, order.amount, order.payer!));
    } catch (e) {
      setError(problemText(e, "refund"));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(p: PreparedTransfer) {
    if (!owner) return;
    setError(null);
    setBusy(true);
    try {
      const { digest } = await signAndRun(owner, p.bytes, "send", "The refund failed on the network. Nothing was sent.");
      void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      // The money is back with the customer. Now the list: the server checks the chain, which takes a moment to show it.
      let done: shop.ShopOrder | null = null;
      for (let i = 0; i < 12 && !done; i++) {
        try {
          done = await orderAction(order.id, "refund", digest);
        } catch (e) {
          if (!(e instanceof ShopApiError) || (e.code !== "not_yet" && e.status !== 0 && e.status < 500)) throw e;
          await new Promise((r) => setTimeout(r, 700 + i * 300));
        }
      }
      setPrepared(null);
      if (!done) setError("The refund was sent. The list will catch up shortly.");
      await qc.invalidateQueries({ queryKey: ["shop", "sales"] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ marginTop: 10, backgroundColor: t.muted, borderRadius: 16, padding: 14, gap: 8 }}>
      {order.lines.length && order.note ? <Text style={{ fontSize: 13, color: t.ink }}>Note: {order.note}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        {order.payDigest ? (
          <Pressable hitSlop={6} onPress={() => void Linking.openURL(wallet.explorerTxUrl(config.network, order.payDigest!))}>
            <Text style={link}>View receipt</Text>
          </Pressable>
        ) : null}
        {order.refundDigest ? (
          <Pressable hitSlop={6} onPress={() => void Linking.openURL(wallet.explorerTxUrl(config.network, order.refundDigest!))}>
            <Text style={link}>View refund</Text>
          </Pressable>
        ) : null}
      </View>
      {order.status === "paid" ? (
        !order.payer ? (
          <Text style={{ fontSize: 13, lineHeight: 19, color: t.soft }}>This payment didn&apos;t come from one clear address, so it can&apos;t be refunded from here.</Text>
        ) : prepared ? (
          <>
            <Text style={{ fontSize: 13.5, lineHeight: 20, color: t.ink }}>
              Send <Text style={{ fontFamily: "Expose-Bold" }}>{amount}</Text> back to <Text style={{ fontFamily: MONO }}>{short(order.payer)}</Text>? It comes out of this wallet and can&apos;t be undone.
              {prepared.fee > 0n ? ` Network fee: ${wallet.formatAmount(prepared.fee, 9, 6)} SUI.` : " No network fee."}
            </Text>
            <Primary t={t} label={busy ? "Refunding…" : `Refund ${amount}`} busy={busy} disabled={!owner} onPress={() => void confirm(prepared)} />
            <Secondary t={t} label="Keep the sale" disabled={busy} onPress={() => setPrepared(null)} />
          </>
        ) : (
          <Pressable hitSlop={6} disabled={busy || !owner} onPress={() => void start()} style={{ opacity: busy || !owner ? 0.5 : 1 }}>
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: t.ink, textDecorationLine: "underline" }}>{busy ? "Checking…" : "Refund this sale"}</Text>
          </Pressable>
        )
      ) : null}
      {error ? <Text style={{ fontSize: 13, color: t.danger }}>{error}</Text> : null}
    </View>
  );
}
