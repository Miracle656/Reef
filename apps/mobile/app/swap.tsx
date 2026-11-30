import { useEffect, useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { swap, wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { problemText, signAndRun } from "@/lib/wallet-actions";
import { walletClient } from "@/lib/wallet-client";
import { useBalances, usePrices } from "@/lib/wallet-data";
import { useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { MONO, Spinner } from "@/components/ui";
import { Bone } from "@/components/skeleton";
import { DoneMark, Line, Panel, Primary, ScreenHeader, Secondary } from "@/components/wallet-kit";

const market = walletConfig ? swap.swapMarket(walletConfig) : null;
const ICON: Record<string, number> = { USDC: require("../assets/usdc.png"), SUI: require("../assets/sui.png") };

interface Prepared extends swap.SwapOutcome {
  /** exactly what will be signed */
  bytes: Uint8Array;
  /** what was typed */
  amount: bigint;
  /** what will be sold: `amount` rounded down to a whole step of the market */
  quantity: bigint;
  /** the swap cancels itself if it would pay out less than this */
  minReceived: bigint;
}
type Step = { name: "form" } | { name: "review"; prepared: Prepared } | { name: "done"; received: bigint; digest: string };

function Chip({ t, symbol }: { t: WalletTheme; symbol: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: t.muted, borderRadius: 999, paddingVertical: 5, paddingLeft: 5, paddingRight: 12 }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        <Image source={ICON[symbol]} style={symbol === "SUI" ? { width: 17, height: 17, resizeMode: "contain" } : { width: 28, height: 28 }} />
      </View>
      <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.ink }}>{symbol}</Text>
    </View>
  );
}

function Held({ t, text }: { t: WalletTheme; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Ionicons name="wallet-outline" size={15} color={t.faint} />
      <Text style={{ fontFamily: MONO, fontSize: 13.5, color: t.soft }}>{text}</Text>
    </View>
  );
}

function Arrow({ t }: { t: WalletTheme }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 6 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: t.cardBorder }} />
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="arrow-down" size={18} color="#fff" />
      </View>
      <View style={{ flex: 1, height: 1, backgroundColor: t.cardBorder }} />
    </View>
  );
}

/**
 * "Swap", on the phone: SUI in this wallet for USDC in this wallet, on DeepBook.
 * The same rules and the same steps as the web wallet (`swap` in @umbra/core):
 * what you give on top with quick amounts, what you get underneath from the
 * market as you type, then a review of the exact swap, then the passkey signs
 * exactly that.
 */
export default function Swap() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const qc = useQueryClient();
  const { address, passkeyWallet } = useAuth();
  const balances = useBalances(address);
  const prices = usePrices();

  const rules = useQuery({
    queryKey: ["swap-rules", market?.poolKey],
    enabled: Boolean(walletClient && market && address),
    staleTime: 10 * 60_000,
    queryFn: () => swap.readSwapRules(swap.createSwapClient(walletClient!, market!, address!), market!),
  });

  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quote, setQuote] = useState<{ quantity: bigint; out: bigint } | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [note, setNote] = useState<{ text: string; blocks: boolean } | null>(null);
  const seq = useRef(0);

  const from = market?.from;
  const to = market?.to;
  const held = balances.data?.find((b) => b.coin.symbol === from?.symbol)?.total ?? 0n;
  const heldTo = balances.data?.find((b) => b.coin.symbol === to?.symbol)?.total ?? 0n;

  let typed: bigint | null = null;
  let unreadable: string | null = null;
  if (amount.trim() && from) {
    try {
      typed = wallet.toBaseUnits(amount, from.decimals);
    } catch (e) {
      unreadable = problemText(e, "swap");
    }
  }

  // Fill in the other side from the market, a moment after the typing stops.
  useEffect(() => {
    const mine = ++seq.current;
    setQuote(null);
    setNote(null);
    if (step.name !== "form" || !rules.data || !market || !walletClient || !address || typed === null || typed <= 0n) {
      setQuoting(false);
      return;
    }
    setQuoting(true);
    const wait = setTimeout(async () => {
      try {
        const { quantity, offer } = swap.planSwap(market, rules.data!, typed!, held);
        const q = await swap.quoteSwap(swap.createSwapClient(walletClient!, market, address), market, offer);
        if (q.out <= 0n) throw new wallet.WalletInputError("The market won't take that amount right now. Try a different amount.");
        if (seq.current === mine) setQuote({ quantity, out: q.out });
      } catch (e) {
        if (seq.current === mine) setNote({ text: problemText(e, "swap"), blocks: e instanceof wallet.WalletInputError });
      } finally {
        if (seq.current === mine) setQuoting(false);
      }
    }, 450);
    return () => {
      clearTimeout(wait);
      seq.current++;
    };
    // `typed` comes from `amount`; listing the string keeps this from re-running on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, held, rules.data, address, step.name]);

  if (!address || !walletConfig) return null;
  const big = { fontFamily: "Expose-Black", fontSize: 40, color: t.ink } as const;
  const shell = (children: React.ReactNode) => (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <ScreenHeader t={t} title="Swap" />
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );

  if (!market || !from || !to || !walletClient) {
    return shell(
      <Panel t={t}>
        <Text style={{ fontSize: 14, color: t.soft }}>Swapping isn&apos;t available on this network.</Text>
      </Panel>,
    );
  }
  const fromText = (v: bigint, digits = 4) => `${wallet.formatAmount(v, from.decimals, digits)} ${from.symbol}`;
  const toText = (v: bigint) => `${wallet.formatAmount(v, to.decimals, 4)} ${to.symbol}`;
  const most = rules.data ? swap.maxSwap(rules.data, held) : 0n;
  const typedDollars = typed !== null && typed > 0n && prices.data?.SUI ? (typed * prices.data.SUI) / 10n ** BigInt(from.decimals) : null;

  async function review() {
    if (!rules.data || typed === null) return;
    setError(null);
    setBusy(true);
    try {
      const { quantity, offer } = swap.planSwap(market!, rules.data, typed, held);
      const db = swap.createSwapClient(walletClient!, market!, address!);
      const q = await swap.quoteSwap(db, market!, offer);
      if (q.out <= 0n) throw new wallet.WalletInputError("The market won't take that amount right now. Try a different amount.");
      const minReceived = swap.minOutFor(q.out);
      const tx = swap.buildSwapTx(db, market!, address!, offer, minReceived);
      const bytes = await tx.build({ client: walletClient! });
      const sim = await walletClient!.core.simulateTransaction({ transaction: bytes, include: { effects: true, balanceChanges: true } });
      const ran = sim.Transaction ?? sim.FailedTransaction;
      if (sim.$kind !== "Transaction" || !ran?.effects?.status.success) throw new Error(ran?.effects?.status.error?.message ?? "The network rejected this swap");
      const outcome = swap.readSwapOutcome(market!, address!, ran.balanceChanges ?? [], ran.effects.gasUsed);
      // Never offer to sign a swap that wouldn't pay out what was quoted.
      if (outcome.received < minReceived || outcome.paid <= 0n) throw new Error("This swap wouldn't pay out what was quoted. Nothing was swapped.");
      setStep({ name: "review", prepared: { bytes, amount: typed, quantity, minReceived, ...outcome } });
    } catch (e) {
      setError(problemText(e, "swap"));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(prepared: Prepared) {
    if (!passkeyWallet) return;
    setError(null);
    setBusy(true);
    try {
      const done = await signAndRun(passkeyWallet, prepared.bytes, "swap", "The price moved before the swap landed, so it cancelled itself. Nothing was swapped.");
      await qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      await qc.invalidateQueries({ queryKey: ["wallet-activity"] });
      const outcome = done.gasUsed ? swap.readSwapOutcome(market!, address!, done.balanceChanges, done.gasUsed) : null;
      setStep({ name: "done", received: outcome && outcome.received > 0n ? outcome.received : prepared.received, digest: done.digest });
    } catch (e) {
      setError(problemText(e, "swap"));
    } finally {
      setBusy(false);
    }
  }

  if (step.name === "done") {
    return shell(
      <Panel t={t}>
        <DoneMark />
        <Text style={{ fontFamily: "Expose-Black", fontSize: 24, color: t.ink }}>You got {toText(step.received)}</Text>
        <Text style={{ fontSize: 14, color: t.soft }}>It is in this wallet now.</Text>
        <Primary t={t} label="Done" onPress={() => router.back()} />
        <Text onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, step.digest))} style={{ textAlign: "center", fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>
          View receipt
        </Text>
      </Panel>,
    );
  }

  if (step.name === "review") {
    const p = step.prepared;
    const kept = p.amount > p.quantity ? p.amount - p.quantity : 0n;
    const rate = p.paid > 0n ? (p.received * 10n ** BigInt(from.decimals)) / p.paid : 0n;
    return shell(
      <Panel t={t} gap={6}>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink, marginBottom: 6 }}>Check and swap</Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Chip t={t} symbol={from.symbol} />
          <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.6, color: t.faint }}>YOU PAY</Text>
        </View>
        <Text style={big}>{wallet.formatAmount(p.paid, from.decimals, 6)}</Text>
        <Arrow t={t} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Chip t={t} symbol={to.symbol} />
          <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.6, color: t.faint }}>YOU GET</Text>
        </View>
        <Text style={big}>{wallet.formatAmount(p.received, to.decimals, 4)}</Text>
        <View style={{ marginTop: 8 }}>
          <Line t={t} label="At least">
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>{toText(p.minReceived)}</Text>
            <Text style={{ fontSize: 11.5, color: t.faint }}>or the swap cancels itself</Text>
          </Line>
          <Line t={t} label="Rate">{`1 ${from.symbol} = ${wallet.formatAmount(rate, to.decimals, 4)} ${to.symbol}`}</Line>
          <Line t={t} label="Network fee">{p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}</Line>
        </View>
        {rules.data && kept > 0n ? (
          <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.soft, marginTop: 10 }}>
            This market trades {from.symbol} in steps of {fromText(rules.data.step, 2)}, so {fromText(kept)} of what you entered stays in your wallet.
          </Text>
        ) : null}
        <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.soft, marginTop: 10 }}>Trades on DeepBook, Sui&apos;s own exchange, at the price you see. ReeF takes no fee. A swap can&apos;t be undone.</Text>
        {!passkeyWallet ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: t.soft, marginTop: 10 }}>Preview only: open your wallet with its passkey to swap.</Text> : null}
        {error ? <Text style={{ fontSize: 13.5, color: t.danger, marginTop: 10 }}>{error}</Text> : null}
        <View style={{ gap: 10, marginTop: 16 }}>
          <Primary t={t} label={busy ? "Swapping…" : "Confirm swap"} busy={busy} disabled={!passkeyWallet} onPress={() => void confirm(p)} />
          <Secondary t={t} label="Back" disabled={busy} onPress={() => (setError(null), setStep({ name: "form" }))} />
        </View>
      </Panel>,
    );
  }

  const message =
    unreadable ??
    note?.text ??
    (rules.isError
      ? "The market isn't answering right now. Try again in a moment."
      : rules.data && most <= 0n
        ? `${held === 0n ? `This wallet has no ${from.symbol} yet. ` : ""}You need a little over ${fromText(rules.data.smallest + swap.SWAP_FEE_RESERVE, 2)} here to make a swap.`
        : null);

  return shell(
    <Panel t={t} gap={6}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Chip t={t} symbol={from.symbol} />
        <Held t={t} text={wallet.formatAmount(held, from.decimals, 4)} />
      </View>
      <TextInput value={amount} onChangeText={(v) => (setAmount(v), setError(null))} placeholder="0" placeholderTextColor={t.faint} keyboardType="decimal-pad" style={{ ...big, paddingVertical: 4 }} />
      <Text style={{ fontSize: 14, color: t.faint }}>{typedDollars !== null ? `$${wallet.formatAmount(typedDollars, 6)}` : typed !== null && typed > 0n ? " " : "$0.00"}</Text>

      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        {(
          [
            ["25%", 25n],
            ["50%", 50n],
            ["Max", 100n],
          ] as const
        ).map(([label, percent]) => {
          const value = rules.data ? swap.swapShare(rules.data, held, percent) : 0n;
          return (
            <Pressable
              key={label}
              disabled={value <= 0n}
              onPress={() => (setAmount(wallet.formatUnits(value, from.decimals)), setError(null))}
              style={{ flex: 1, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: t.dark ? "rgba(77,162,255,0.16)" : "rgba(10,132,255,0.14)", opacity: value <= 0n ? 0.4 : 1 }}
            >
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Arrow t={t} />

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Chip t={t} symbol={to.symbol} />
        <Held t={t} text={wallet.formatAmount(heldTo, to.decimals, 4)} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {quoting && !quote ? <Bone t={t} width={130} height={34} radius={10} /> : <Text style={{ ...big, color: quote ? t.ink : t.faint, opacity: quoting ? 0.5 : 1 }}>{quote ? wallet.formatAmount(quote.out, to.decimals, 4) : "0"}</Text>}
      </View>
      <Text style={{ fontSize: 14, color: t.faint }}>{quote ? `$${wallet.formatAmount(quote.out, to.decimals)}` : "$0.00"}</Text>

      {quote && quote.quantity > 0n ? (
        <View style={{ marginTop: 8 }}>
          <Line t={t} label="Rate">{`1 ${from.symbol} = ${wallet.formatAmount((quote.out * 10n ** BigInt(from.decimals)) / quote.quantity, to.decimals, 4)} ${to.symbol}`}</Line>
          <Line t={t} label="At least">{toText(swap.minOutFor(quote.out))}</Line>
          {rules.data && typed !== null && quote.quantity !== typed ? (
            <Line t={t} label="Swapping">
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>{fromText(quote.quantity, 2)}</Text>
              <Text style={{ fontSize: 11.5, color: t.faint }}>this market trades in steps of {fromText(rules.data.step, 2)}</Text>
            </Line>
          ) : null}
        </View>
      ) : null}

      {message ? <Text style={{ fontSize: 13, lineHeight: 18, color: t.soft, marginTop: 10 }}>{message}</Text> : null}
      {error ? <Text style={{ fontSize: 13.5, color: t.danger, marginTop: 8 }}>{error}</Text> : null}
      <View style={{ marginTop: 14 }}>
        <Primary t={t} label={busy ? "Checking the market…" : "Review swap"} busy={busy} disabled={quoting || typed === null || typed <= 0n || Boolean(note?.blocks)} onPress={() => void review()} />
      </View>
      <Text style={{ fontSize: 12, lineHeight: 17, color: t.faint, marginTop: 10 }}>
        {rules.data
          ? `Swaps start at ${fromText(rules.data.smallest, 2)} and go in steps of ${fromText(rules.data.step, 2)}. ${fromText(swap.SWAP_FEE_RESERVE, 2)} stays behind for the network fee.`
          : "Loading the market…"}
      </Text>
    </Panel>,
  );
}
