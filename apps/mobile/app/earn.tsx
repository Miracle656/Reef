import { useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fromBase64 } from "@mysten/sui/utils";
import { earn, wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { problemText, signAndRun } from "@/lib/wallet-actions";
import { walletClient } from "@/lib/wallet-client";
import { useBalances } from "@/lib/wallet-data";
import { cardStyle, useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { MONO, Spinner } from "@/components/ui";
import { Bone } from "@/components/skeleton";
import { DoneMark, Line, Panel, Primary, ScreenHeader, Secondary } from "@/components/wallet-kit";

const ICON: Record<string, number> = { USDC: require("../assets/usdc.png"), USDSUI: require("../assets/usdc.png"), SUI: require("../assets/sui.png") };

interface Prepared extends earn.EarnOutcome {
  action: earn.EarnAction;
  coin: wallet.WalletCoin;
  amount: bigint;
  /** exactly what will be signed */
  bytes: Uint8Array;
}
type Step = { name: "list" } | { name: "form"; action: earn.EarnAction; symbol: string } | { name: "review"; prepared: Prepared } | { name: "done"; prepared: Prepared; digest: string };

const RISKS: [string, string][] = [
  ["The rate moves.", "It is what borrowers are paying today, not a promise. Part of it may be paid in a reward token."],
  ["Withdrawals can wait.", "Your dollars are lent out. If most of the pool is on loan, you may have to try again later."],
  ["It isn't a bank.", "Your dollars go to NAVI, a lending protocol on Sui, not to ReeF. NAVI can pause, and lending protocols have lost money before. Nothing here is insured."],
  ["Each step needs a little SUI", "for the network fee, unlike sending dollars."],
];

/**
 * "Earn", on the phone: lend the wallet's dollars on NAVI and take them back.
 * The web wallet's server builds the transaction; this screen runs those exact
 * bytes on the network and checks they do what it says and nothing else
 * (`earn.checkEarnOutcome`) before the passkey signs them.
 */
export default function Earn() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const qc = useQueryClient();
  const { address, passkeyWallet } = useAuth();
  const balances = useBalances(address);

  const info = useQuery({
    queryKey: ["earn", address],
    enabled: Boolean(address),
    refetchInterval: 60_000,
    queryFn: async () => {
      const res = await fetch(`${WALLET_API_URL}/api/earn?owner=${address}`);
      if (!res.ok) throw new Error("Earn can't be read right now.");
      const body = (await res.json()) as { available?: boolean; rates?: earn.EarnRate[]; positions?: { symbol: string; supplied: string }[] };
      return { available: Boolean(body.available), rates: body.rates ?? [], positions: (body.positions ?? []).map((p) => ({ symbol: p.symbol, supplied: BigInt(p.supplied) })) };
    },
  });

  const [step, setStep] = useState<Step>({ name: "list" });
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!address || !walletConfig) return null;
  const coins = earn.earnCoins(walletConfig);
  const held = (s: string) => balances.data?.find((b) => b.coin.symbol === s)?.total ?? 0n;
  const supplied = (s: string) => info.data?.positions.find((p) => p.symbol === s)?.supplied ?? 0n;
  const rate = (s: string) => info.data?.rates.find((r) => r.symbol === s);
  const rateText = (s: string) => (rate(s) ? `${rate(s)!.apy.toFixed(2)}%` : "--");
  const text = (c: wallet.WalletCoin, v: bigint) => `${wallet.formatAmount(v, c.decimals, 2)} ${c.symbol}`;
  const total = coins.reduce((sum, c) => sum + supplied(c.symbol), 0n);

  const shell = (children: React.ReactNode, refreshable = false) => (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 12 }}
        refreshControl={refreshable ? <RefreshControl tintColor={t.accent} refreshing={info.isRefetching} onRefresh={() => void Promise.all([info.refetch(), balances.refetch()])} /> : undefined}
      >
        <ScreenHeader t={t} title="Earn" />
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );

  if (coins.length === 0 || !walletClient || (info.data && !info.data.available)) {
    return shell(
      <Panel t={t}>
        <Text style={{ fontSize: 14, color: t.soft }}>Earn isn&apos;t available here right now.</Text>
      </Panel>,
    );
  }

  async function review(action: earn.EarnAction, coin: wallet.WalletCoin, available: bigint) {
    setError(null);
    let value: bigint;
    try {
      value = wallet.toBaseUnits(amount, coin.decimals);
      earn.checkEarnAmount(action, coin, value, available);
    } catch (e) {
      return setError(problemText(e, action === "deposit" ? "deposit" : "withdrawal"));
    }
    setBusy(true);
    try {
      const res = await fetch(`${WALLET_API_URL}/api/earn`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner: address, symbol: coin.symbol, amount: value.toString(), action }) });
      const body = (await res.json().catch(() => null)) as { bytes?: string; error?: string } | null;
      if (!res.ok || !body?.bytes) throw new wallet.WalletInputError(body?.error ?? "Earn isn't answering. Try again in a minute.");
      const bytes = fromBase64(body.bytes);
      // Run what the server built on the network from here, and make sure it does what this screen says and nothing else.
      const sim = await walletClient!.core.simulateTransaction({ transaction: bytes, include: { effects: true, balanceChanges: true } });
      const ran = sim.Transaction ?? sim.FailedTransaction;
      if (sim.$kind !== "Transaction" || !ran?.effects?.status.success) throw new Error(ran?.effects?.status.error?.message ?? "The network rejected this.");
      const outcome = earn.checkEarnOutcome(address!, action, coin, value, ran.balanceChanges ?? []);
      setStep({ name: "review", prepared: { action, coin, amount: value, bytes, ...outcome } });
    } catch (e) {
      setError(problemText(e, action === "deposit" ? "deposit" : "withdrawal"));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(p: Prepared) {
    if (!passkeyWallet) return;
    setError(null);
    setBusy(true);
    try {
      const { digest } = await signAndRun(passkeyWallet, p.bytes, "confirm", p.action === "deposit" ? "The deposit failed on the network. Nothing moved." : "The withdrawal failed on the network. Nothing moved.");
      await Promise.all([qc.invalidateQueries({ queryKey: ["earn"] }), qc.invalidateQueries({ queryKey: ["wallet-balances"] }), qc.invalidateQueries({ queryKey: ["wallet-activity"] })]);
      setStep({ name: "done", prepared: p, digest });
    } catch (e) {
      setError(problemText(e, p.action === "deposit" ? "deposit" : "withdrawal"));
    } finally {
      setBusy(false);
    }
  }

  if (step.name === "done") {
    const p = step.prepared;
    return shell(
      <Panel t={t}>
        <DoneMark />
        <Text style={{ fontFamily: "Expose-Black", fontSize: 24, color: t.ink }}>{p.action === "deposit" ? `Deposited ${text(p.coin, p.moved)}` : `Withdrew ${text(p.coin, p.moved)}`}</Text>
        <Text style={{ fontSize: 14, color: t.soft }}>{p.action === "deposit" ? "It is earning on NAVI now." : "It is back in this wallet."}</Text>
        <Primary t={t} label="Done" onPress={() => (setAmount(""), setStep({ name: "list" }))} />
        <Text onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, step.digest))} style={{ textAlign: "center", fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>
          View receipt
        </Text>
      </Panel>,
    );
  }

  if (step.name === "review") {
    const p = step.prepared;
    const r = rate(p.coin.symbol);
    return shell(
      <Panel t={t} gap={6}>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink, marginBottom: 6 }}>{p.action === "deposit" ? "Check and deposit" : "Check and withdraw"}</Text>
        <Line t={t} label={p.action === "deposit" ? "You deposit" : "You get back"}>{text(p.coin, p.moved)}</Line>
        <Line t={t} label={p.action === "deposit" ? "Into" : "From"}>NAVI, on Sui</Line>
        {p.action === "deposit" ? (
          <Line t={t} label="Rate today">
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>{rateText(p.coin.symbol)} a year</Text>
            <Text style={{ fontSize: 11.5, color: t.faint, textAlign: "right" }}>it changes{r && r.rewardApy > 0 ? `; ${r.rewardApy.toFixed(2)}% of it is a reward token` : ""}</Text>
          </Line>
        ) : null}
        <Line t={t} label="Network fee">{p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}</Line>
        <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.soft, marginTop: 10 }}>
          {p.action === "deposit" ? "Your dollars leave this wallet and are lent out on NAVI. You can ask for them back at any time, and they come when the pool has them free." : "This was run on the network just now and it would go through."}
        </Text>
        {!passkeyWallet ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: t.soft, marginTop: 10 }}>Preview only: open your wallet with its passkey to do this.</Text> : null}
        {error ? <Text style={{ fontSize: 13.5, color: t.danger, marginTop: 10 }}>{error}</Text> : null}
        <View style={{ gap: 10, marginTop: 16 }}>
          <Primary t={t} label={busy ? "Working…" : p.action === "deposit" ? "Confirm deposit" : "Confirm withdrawal"} busy={busy} disabled={!passkeyWallet} onPress={() => void confirm(p)} />
          <Secondary t={t} label="Back" disabled={busy} onPress={() => (setError(null), setStep({ name: "form", action: p.action, symbol: p.coin.symbol }))} />
        </View>
      </Panel>,
    );
  }

  if (step.name === "form") {
    const coin = coins.find((c) => c.symbol === step.symbol)!;
    const available = step.action === "deposit" ? held(coin.symbol) : supplied(coin.symbol);
    return shell(
      <Panel t={t}>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink }}>{step.action === "deposit" ? `Deposit ${coin.name}` : `Withdraw ${coin.name}`}</Text>
        <Text style={{ fontSize: 14, color: t.soft, marginTop: -8 }}>{step.action === "deposit" ? `Earning ${rateText(coin.symbol)} a year today` : "Back to this wallet"}</Text>
        <TextInput value={amount} onChangeText={(v) => (setAmount(v), setError(null))} placeholder="0.00" placeholderTextColor={t.faint} keyboardType="decimal-pad" style={{ fontFamily: "Expose-Black", fontSize: 40, color: t.ink, paddingVertical: 4 }} />
        <Text style={{ fontSize: 13, color: t.soft }}>
          {step.action === "deposit" ? "In your wallet" : "Deposited"}: {text(coin, available)}.{" "}
          <Text onPress={() => (setAmount(wallet.formatUnits(available, coin.decimals)), setError(null))} style={{ fontFamily: "Expose-Bold", color: t.accent }}>
            Use all
          </Text>
        </Text>
        {error ? <Text style={{ fontSize: 13.5, color: t.danger }}>{error}</Text> : null}
        <Primary t={t} label={busy ? "Checking…" : "Review"} busy={busy} disabled={!amount.trim()} onPress={() => void review(step.action, coin, available)} />
        <Secondary t={t} label="Back" disabled={busy} onPress={() => (setError(null), setStep({ name: "list" }))} />
        <Text style={{ fontSize: 12, color: t.faint }}>Needs a little SUI in the wallet for the network fee.</Text>
      </Panel>,
    );
  }

  // What the page is for, in dollars: what is earning now, and what the wallet's idle dollars could earn.
  const best = coins.reduce<{ coin: wallet.WalletCoin; apy: number } | null>((top, c) => {
    const apy = rate(c.symbol)?.apy ?? 0;
    return held(c.symbol) > 0n && apy > (top?.apy ?? 0) ? { coin: c, apy } : top;
  }, null);
  const earningYear = coins.reduce((sum, c) => sum + (Number(supplied(c.symbol)) / 1e6) * ((rate(c.symbol)?.apy ?? 0) / 100), 0);
  const earningText = earningYear < 0.01 ? "less than $0.01" : `$${earningYear.toFixed(2)}`;
  const open = (action: earn.EarnAction, symbol: string) => (setAmount(""), setError(null), setStep({ name: "form", action, symbol }));
  const heroLine = { fontFamily: "Expose-Bold", fontSize: 15, lineHeight: 21, color: "#fff", marginTop: 10 } as const;

  return shell(
    <>
      <LinearGradient colors={t.hero} start={{ x: 0.85, y: 0 }} end={{ x: 0.2, y: 1 }} style={{ borderRadius: 30, padding: 20 }}>
        <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 2.2, color: "rgba(255,255,255,.82)" }}>{total > 0n ? "EARNING RIGHT NOW" : "EARN"}</Text>
        {total > 0n ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "flex-start", marginTop: 6 }}>
              <Text style={{ fontFamily: "Expose-Black", fontSize: 26, color: "#fff", marginTop: 8 }}>$</Text>
              <Text style={{ fontFamily: "Expose-Black", fontSize: 60, lineHeight: 64, color: "#fff", letterSpacing: -2 }}>{wallet.formatAmount(total, 6)}</Text>
            </View>
            <Text style={heroLine}>is lent out on NAVI, earning about {earningText} a year at today&apos;s rate.</Text>
          </>
        ) : (
          <>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 30, lineHeight: 33, color: "#fff", letterSpacing: -0.8, marginTop: 10 }}>Let your dollars earn while they sit.</Text>
            <Text style={heroLine}>
              {best && yearly(held(best.coin.symbol), best.apy)
                ? `Your ${text(best.coin, held(best.coin.symbol))} would earn about ${yearly(held(best.coin.symbol), best.apy)} a year at today's rate.`
                : "Lend them out on NAVI for a rate that moves, and take them back when you like."}
            </Text>
          </>
        )}
      </LinearGradient>

      {info.isError ? (
        <Panel t={t}>
          <Text onPress={() => info.refetch()} style={{ fontSize: 14, color: t.soft }}>
            Earn can&apos;t be read right now. Your money isn&apos;t affected. Tap to try again.
          </Text>
        </Panel>
      ) : null}

      {coins.map((coin) => {
        const r = rate(coin.symbol);
        const inWallet = held(coin.symbol);
        const dep = supplied(coin.symbol);
        const could = yearly(inWallet, r?.apy);
        const does = yearly(dep, r?.apy);
        const canAdd = Boolean(info.data) && inWallet > 0n;
        return (
          <View key={coin.symbol} style={{ ...cardStyle(t), padding: 16, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 44, height: 44 }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, overflow: "hidden", backgroundColor: "#fff" }}>
                  <Image source={ICON[coin.symbol]} style={{ width: 44, height: 44 }} />
                </View>
                {coin.symbol === "USDSUI" ? (
                  <View style={{ position: "absolute", right: -3, bottom: -3, width: 21, height: 21, borderRadius: 11, backgroundColor: "#fff", borderWidth: 2, borderColor: t.card, alignItems: "center", justifyContent: "center" }}>
                    <Image source={ICON.SUI} style={{ width: 10, height: 10, resizeMode: "contain" }} />
                  </View>
                ) : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: t.ink }}>{coin.name}</Text>
                <Text style={{ fontSize: 12, color: t.faint }}>{r && r.rewardApy > 0 ? `${r.baseApy.toFixed(2)}% in dollars + ${r.rewardApy.toFixed(2)}% in a reward token` : "Paid in dollars"}</Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, backgroundColor: "rgba(22,199,132,0.14)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 }}>
                {info.isLoading ? <Bone t={t} width={52} height={17} /> : <Text style={{ fontFamily: "Expose-Black", fontSize: 17, color: "#0f9f69" }}>{rateText(coin.symbol)}</Text>}
                <Text style={{ fontFamily: "Expose-Bold", fontSize: 11, color: "#0f9f69" }}>a year</Text>
              </View>
            </View>

            {dep > 0n ? (
              <View style={{ backgroundColor: t.muted, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, gap: 3 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
                  <Text style={{ fontSize: 13, color: t.soft }}>You have deposited</Text>
                  <Text style={{ fontFamily: "Expose-Black", fontSize: 17, color: t.ink }}>{text(coin, dep)}</Text>
                </View>
                {does ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 12, color: "#0f9f69", textAlign: "right" }}>earning about {does} a year</Text> : null}
              </View>
            ) : null}

            <Text style={{ fontSize: 13.5, lineHeight: 19, color: t.soft }}>
              {inWallet > 0n ? (
                <>
                  You have <Text style={{ fontFamily: "Expose-Bold", color: t.ink }}>{text(coin, inWallet)}</Text> in your wallet{dep > 0n ? " as well" : ""}.{could ? ` Deposited, it would earn about ${could} a year.` : ""}
                </>
              ) : dep > 0n ? (
                `No more ${coin.symbol} in your wallet to add.`
              ) : (
                `You have no ${coin.symbol} in your wallet yet.`
              )}
            </Text>

            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable disabled={!canAdd} onPress={() => open("deposit", coin.symbol)} style={{ flex: 1, height: 48, borderRadius: 24, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", opacity: canAdd ? 1 : 0.5 }}>
                <Text style={{ fontFamily: "Expose-Black", fontSize: 15, color: "#fff" }}>{dep > 0n ? "Add more" : `Deposit ${coin.symbol}`}</Text>
              </Pressable>
              {dep > 0n ? (
                <Pressable disabled={!info.data} onPress={() => open("withdraw", coin.symbol)} style={{ flex: 1, height: 48, borderRadius: 24, borderWidth: 1, borderColor: t.cardBorder, alignItems: "center", justifyContent: "center", opacity: info.data ? 1 : 0.5 }}>
                  <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>Withdraw</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}

      {total > 0n ? null : <HowItWorks t={t} />}
      <Risks t={t} />
      {total > 0n ? <HowItWorks t={t} /> : null}
    </>,
    true,
  );
}

/** What `amount` (6-decimal dollars) earns in a year at `apy` percent, as "$12.40" or "less than $0.01". */
function yearly(amount: bigint, apy: number | undefined): string | null {
  if (!apy || amount <= 0n) return null;
  const dollars = (Number(amount) / 1e6) * (apy / 100);
  return dollars < 0.01 ? "less than $0.01" : `$${dollars.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

/** What anyone putting money here should know: one line always in view, the rest a tap away. */
function Risks({ t }: { t: WalletTheme }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ ...cardStyle(t), padding: 18, gap: 12 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.muted, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="information-circle-outline" size={20} color={t.ink} />
        </View>
        <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 19, color: t.soft }}>
          <Text style={{ fontFamily: "Expose-Bold", color: t.ink }}>This isn&apos;t a bank account.</Text> The rate moves, withdrawals can wait, and nothing is insured.
        </Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={17} color={t.faint} />
      </Pressable>
      {open
        ? RISKS.map(([lead, rest]) => (
            <Text key={lead} style={{ fontSize: 13.5, lineHeight: 19, color: t.soft }}>
              <Text style={{ fontFamily: "Expose-Bold", color: t.ink }}>{lead}</Text> {rest}
            </Text>
          ))
        : null}
    </View>
  );
}

/** The three things that happen, in order. */
function HowItWorks({ t }: { t: WalletTheme }) {
  const steps = [
    ["You deposit dollars", "They leave your wallet and are lent out on NAVI."],
    ["Borrowers pay you", "What they pay is the rate. It is added to your deposit as it goes."],
    ["Take it back when you like", "Your deposit and what it earned return to this wallet."],
  ] as const;
  return (
    <View style={{ ...cardStyle(t), padding: 18, gap: 12 }}>
      <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint }}>HOW IT WORKS</Text>
      {steps.map(([title, body], n) => (
        <View key={title} style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: t.ink, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 13, color: t.background }}>{n + 1}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 14.5, color: t.ink }}>{title}</Text>
            <Text style={{ fontSize: 13.5, lineHeight: 19, color: t.soft }}>{body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}
