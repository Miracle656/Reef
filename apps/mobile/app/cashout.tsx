import { useEffect, useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { normalizeStructTag } from "@mysten/sui/utils";
import { cashout, wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import { CashoutLockedError, cashoutCall, formatNgn, newOrderId, problemText, signAndRun, useCashoutInfo } from "@/lib/wallet-actions";
import { walletClient } from "@/lib/wallet-client";
import { useBalances } from "@/lib/wallet-data";
import { useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { MONO, Spinner } from "@/components/ui";
import { Bone, FormSkeleton } from "@/components/skeleton";
import { DoneMark, Line, Panel, Primary, ScreenHeader, Secondary } from "@/components/wallet-kit";

type Order = cashout.CashoutOrderView;
type Step = { name: "form" } | { name: "review"; order: Order } | { name: "status"; order: Order };

/** The banks most people here are paid into: one tap, no searching. */
const POPULAR = ["100004", "100033", "090405", "090267", "058", "044"];

const STATUS: Record<cashout.CashoutStatus, { title: string; text: string }> = {
  awaiting_deposit: { title: "Waiting for your dollars", text: "The payout starts as soon as the network confirms your transfer. This usually takes under a minute." },
  processing: { title: "On its way to your bank", text: "Your dollars arrived. The naira is being paid into your account." },
  paid: { title: "Paid", text: "The naira has been sent to your bank account." },
  failed: { title: "This cash-out failed", text: "The payout didn't go through. If your dollars left this wallet, contact support with this order's details." },
  expired: { title: "This cash-out expired", text: "The dollars weren't received in time, so nothing was paid out." },
};

/** A bank's logo, served by the web wallet (the same files its picker uses). */
function BankLogo({ code, size = 34 }: { code: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#fff", overflow: "hidden" }}>
      <Image source={{ uri: `${WALLET_API_URL}/banks/${code}.png` }} style={{ width: size, height: size }} />
    </View>
  );
}

function BankPicker({ t, value, onChange }: { t: WalletTheme; value: string; onChange: (code: string) => void }) {
  const [query, setQuery] = useState("");
  const chosen = cashout.BANKS.find((b) => b.code === value);
  if (chosen) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: t.muted, borderRadius: 16, padding: 10 }}>
        <BankLogo code={chosen.code} />
        <Text style={{ flex: 1, fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>{chosen.name}</Text>
        <Text onPress={() => (setQuery(""), onChange(""))} style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.accent, padding: 6 }}>
          Change
        </Text>
      </View>
    );
  }
  const q = query.trim().toLowerCase();
  const matches = q ? cashout.BANKS.filter((b) => b.name.toLowerCase().includes(q)) : [];
  const popular = POPULAR.map((code) => cashout.BANKS.find((b) => b.code === code)).filter((b): b is cashout.Bank => Boolean(b));
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: t.muted, borderRadius: 16, paddingHorizontal: 14 }}>
        <Ionicons name="search" size={17} color={t.faint} />
        <TextInput value={query} onChangeText={setQuery} placeholder="Search banks" placeholderTextColor={t.faint} autoCorrect={false} style={{ flex: 1, color: t.ink, fontSize: 15, paddingVertical: 12 }} />
        {query ? <Ionicons name="close-circle" size={20} color={t.faint} onPress={() => setQuery("")} /> : null}
      </View>
      {q ? (
        matches.length === 0 ? (
          <Text style={{ fontSize: 13.5, color: t.soft }}>No bank by that name here yet.</Text>
        ) : (
          matches.map((b) => (
            <Pressable key={b.code} onPress={() => onChange(b.code)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 7 }}>
              <BankLogo code={b.code} />
              <Text style={{ fontSize: 15, color: t.ink }}>{b.name}</Text>
            </Pressable>
          ))
        )
      ) : (
        <>
          <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.6, color: t.faint, marginTop: 2 }}>POPULAR</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {popular.map((b) => (
              <Pressable key={b.code} onPress={() => onChange(b.code)} style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: t.cardBorder, backgroundColor: t.card, borderRadius: 999, paddingVertical: 5, paddingLeft: 5, paddingRight: 13 }}>
                <BankLogo code={b.code} size={28} />
                <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: t.ink }}>{b.name}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

/**
 * "Cash out", on the phone: dollars in this wallet to naira in a Nigerian bank
 * account, through the web wallet's own cash-out service (the same orders, the
 * same limits and checks; repo CLAUDE.md D-14). Nobody holds the money on the
 * way: the wallet sends its dollars straight to the order's one-time address.
 *
 * Three steps: say how much and where; check the exact rate and payout, then
 * send the dollars; watch it reach the bank.
 */
export default function Cashout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const qc = useQueryClient();
  const { address, passkeyWallet } = useAuth();
  const balances = useBalances(address);
  const info = useCashoutInfo(address);

  const [symbol, setSymbol] = useState("USDC");
  const [amount, setAmount] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [account, setAccount] = useState<(cashout.BankAccountName & { accountNumber: string }) | null>(null);
  const [checking, setChecking] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const pendingId = useRef<string | null>(null);

  // The name on the account, looked up by itself once the bank and all ten digits are in. No prompt for this.
  useEffect(() => {
    setAccountError(null);
    if (!address || !bankCode || !cashout.isAccountNumber(accountNumber)) {
      setChecking(false);
      setAccount(null);
      return;
    }
    let stale = false;
    setChecking(true);
    const wait = setTimeout(async () => {
      try {
        const { account: found } = await cashoutCall(null, address, { action: "verify-bank", bankCode, accountNumber });
        if (!stale) setAccount({ ...found, accountNumber });
      } catch (e) {
        if (!stale) {
          setAccount(null);
          setAccountError(problemText(e, "cash-out"));
        }
      } finally {
        if (!stale) setChecking(false);
      }
    }, 450);
    return () => {
      stale = true;
      clearTimeout(wait);
    };
  }, [address, bankCode, accountNumber]);

  // Follow an order until it is paid, failed or expired. Never prompts: if the confirmation ran out it pauses.
  const following = step.name === "status" && !cashout.isTerminal(step.order.status) && !paused ? step.order.id : null;
  useEffect(() => {
    if (!following || !address) return;
    const timer = setInterval(async () => {
      try {
        const { order } = await cashoutCall(passkeyWallet, address, { action: "get", orderId: following }, { quiet: true });
        setStep({ name: "status", order });
        if (cashout.isTerminal(order.status)) void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
      } catch (e) {
        if (e instanceof CashoutLockedError) setPaused(true);
        // anything else: keep what is on the screen and try again on the next tick
      }
    }, 6_000);
    return () => clearInterval(timer);
  }, [following, address, passkeyWallet, qc]);

  if (!address || !walletConfig) return null;
  const shell = (children: React.ReactNode) => (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <ScreenHeader t={t} title="Cash out" />
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
  const eyebrow = { fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint } as const;
  const input = { backgroundColor: t.muted, color: t.ink, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16 } as const;

  if (info.isLoading || balances.isLoading) {
    return shell(
      <Panel t={t}>
        <FormSkeleton t={t} />
      </Panel>,
    );
  }
  const on = info.data?.available ? info.data : null;
  if (!on || !balances.data) {
    return shell(
      <Panel t={t}>
        <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>{balances.isError ? "Couldn't load your wallet. Go back and try again." : "Cash-out isn't available for this wallet right now."}</Text>
      </Panel>,
    );
  }

  const coins = balances.data.filter((b) => on.coins.includes(b.coin.symbol.toLowerCase() as cashout.CashoutCoin));
  const selected = coins.find((b) => b.coin.symbol === symbol) ?? coins[0];
  const coin = selected?.coin;
  const text = (v: bigint) => (coin ? `${wallet.formatAmount(v, coin.decimals, 2)} ${coin.symbol}` : "");
  const validAmount = /^\d{1,12}(\.\d{1,2})?$/.test(amount.trim());
  const cents = validAmount ? cashout.toHundredths(amount.trim()) : null;
  const naira = cents !== null && on.rate ? cashout.koboForCents(cents, on.rate) : null;
  const dollars = (c: bigint) => `$${cashout.fromHundredths(c)}`;
  const accountOk = account !== null && account.bankCode === bankCode && account.accountNumber === accountNumber;

  async function create() {
    if (!coin || !selected || cents === null) return setError("Enter an amount like 5 or 5.50");
    setError(null);
    const min = BigInt(on!.minCents);
    const max = BigInt(on!.maxCents);
    const have = (selected.total * 100n) / 10n ** BigInt(coin.decimals);
    if (cents < min) return setError(`The smallest cash-out is ${dollars(min)}.`);
    if (cents > max) return setError(`The most you can cash out at once is ${dollars(max)}.`);
    if (cents > have) return setError(`You only have ${text(selected.total)}.`);
    if (!accountOk) return setError("Check the bank account first.");
    setBusy(true);
    try {
      pendingId.current ??= newOrderId();
      const { order } = await cashoutCall(passkeyWallet, address!, {
        action: "create",
        orderId: pendingId.current,
        coin: coin.symbol.toLowerCase() as cashout.CashoutCoin,
        amountKind: "stable",
        amount: cashout.fromHundredths(cents),
        bankCode,
        accountNumber,
      });
      // The server has checked the provider's answer; check again here before any money moves.
      if (normalizeStructTag(order.coinType) !== normalizeStructTag(coin.type)) throw new Error("This order asks for a different coin. Nothing was sent.");
      if (BigInt(order.amountStable) > selected.total) throw new Error(`This cash-out needs ${text(BigInt(order.amountStable))} and you have ${text(selected.total)}. Try a smaller amount.`);
      setStep({ name: "review", order });
    } catch (e) {
      setError(problemText(e, "cash-out"));
    } finally {
      setBusy(false);
    }
  }

  async function sendDollars(order: Order) {
    if (!coin || !passkeyWallet || !walletClient) return;
    setError(null);
    setBusy(true);
    try {
      const tx = wallet.buildSendTx({ sender: address!, coin, amount: BigInt(order.amountStable), recipient: order.depositAddress });
      const bytes = await tx.build({ client: walletClient });
      const sim = await walletClient.core.simulateTransaction({ transaction: bytes, include: { effects: true } });
      const effects = (sim.Transaction ?? sim.FailedTransaction)?.effects;
      if (sim.$kind !== "Transaction" || !effects?.status.success) throw new Error(effects?.status.error?.message ?? "The network rejected this transfer");
      const { digest } = await signAndRun(passkeyWallet, bytes, "send", "The transfer failed on the network. Nothing was sent.");
      await qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      let next: Order = { ...order, depositDigest: digest };
      try {
        // The tap was spent on the transfer, so this must not prompt again.
        next = (await cashoutCall(passkeyWallet, address!, { action: "deposit", orderId: order.id, digest }, { quiet: true })).order;
      } catch {
        /* the transfer is what matters; the status still updates without this note */
      }
      pendingId.current = null;
      setPaused(false);
      setStep({ name: "status", order: next });
    } catch (e) {
      setError(problemText(e, "cash-out"));
    } finally {
      setBusy(false);
    }
  }

  if (step.name === "status") {
    const o = step.order;
    const s = STATUS[o.status];
    return shell(
      <Panel t={t}>
        {o.status === "paid" ? <DoneMark /> : cashout.isTerminal(o.status) ? <Ionicons name="alert-circle" size={48} color={t.danger} /> : <Spinner />}
        <Text style={{ fontFamily: "Expose-Black", fontSize: 24, color: t.ink }}>{s.title}</Text>
        <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>{s.text}</Text>
        <View>
          <Line t={t} label="To your bank">{formatNgn(o.amountNgn)}</Line>
          <Line t={t} label="Account">{`${o.accountName} · ${o.bankName} ${o.accountNumberMasked}`}</Line>
          <Line t={t} label="You sent">{text(BigInt(o.amountStable))}</Line>
        </View>
        {paused ? (
          <Secondary
            t={t}
            label="Check again"
            onPress={async () => {
              try {
                const { order } = await cashoutCall(passkeyWallet, address!, { action: "get", orderId: o.id });
                setPaused(false);
                setStep({ name: "status", order });
              } catch (e) {
                setError(problemText(e, "cash-out"));
              }
            }}
          />
        ) : null}
        {error ? <Text style={{ fontSize: 13.5, color: t.danger }}>{error}</Text> : null}
        {o.depositDigest ? (
          <Text onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, o.depositDigest!))} style={{ textAlign: "center", fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>
            View the transfer
          </Text>
        ) : null}
        <Primary t={t} label="Done" onPress={() => router.back()} />
      </Panel>,
    );
  }

  if (step.name === "review") {
    const o = step.order;
    return shell(
      <Panel t={t} gap={6}>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink, marginBottom: 6 }}>Check and cash out</Text>
        <Text style={eyebrow}>YOUR BANK GETS</Text>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 40, color: t.ink }}>{formatNgn(o.amountNgn)}</Text>
        <View style={{ marginTop: 6 }}>
          <Line t={t} label="You send">{text(BigInt(o.amountStable))}</Line>
          <Line t={t} label="Rate">{`${formatNgn(o.rate)} per $1`}</Line>
          <Line t={t} label="To">
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink, textAlign: "right" }}>{o.accountName}</Text>
            <Text style={{ fontSize: 12, color: t.faint, textAlign: "right" }}>
              {o.bankName} {o.accountNumberMasked}
            </Text>
          </Line>
          <Line t={t} label="Network fee">None</Line>
        </View>
        <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.soft, marginTop: 10 }}>
          This rate holds for about ten minutes. Your dollars go straight from this wallet to the payout; nothing is sent until you confirm with your passkey, and it can&apos;t be undone.
        </Text>
        {on.mode === "mock" ? <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.soft, marginTop: 6 }}>Rehearsal mode: no bank is paid and no naira moves. The dollars you send are real.</Text> : null}
        {!passkeyWallet ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: t.soft, marginTop: 10 }}>Preview only: open your wallet with its passkey to cash out.</Text> : null}
        {error ? <Text style={{ fontSize: 13.5, color: t.danger, marginTop: 10 }}>{error}</Text> : null}
        <View style={{ gap: 10, marginTop: 16 }}>
          <Primary t={t} label={busy ? "Sending…" : `Send ${text(BigInt(o.amountStable))}`} busy={busy} disabled={!passkeyWallet} onPress={() => void sendDollars(o)} />
          <Secondary t={t} label="Back" disabled={busy} onPress={() => (setError(null), setStep({ name: "form" }))} />
        </View>
      </Panel>,
    );
  }

  if (!coin || !selected) {
    return shell(
      <Panel t={t}>
        <Text style={{ fontSize: 14, color: t.soft }}>This wallet has no dollar coin that can be cashed out.</Text>
      </Panel>,
    );
  }

  return shell(
    <Panel t={t}>
      <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>Turn the dollars in this wallet into naira in a Nigerian bank account.</Text>
      {on.mode === "mock" ? (
        <Text style={{ fontSize: 13, lineHeight: 18, color: t.ink, backgroundColor: t.muted, padding: 12, borderRadius: 14, overflow: "hidden" }}>Rehearsal mode: no bank is paid and no naira moves. The dollars you send are real.</Text>
      ) : null}

      <View style={{ flexDirection: "row", gap: 8 }}>
        {coins.map((b) => (
          <Pressable key={b.coin.symbol} onPress={() => (setSymbol(b.coin.symbol), setError(null))} style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: b.coin.symbol === coin.symbol ? t.ink : t.muted }}>
            <Text style={{ fontFamily: "Expose-Bold", fontSize: 13, color: b.coin.symbol === coin.symbol ? t.background : t.ink }}>{b.coin.symbol}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={eyebrow}>YOU SEND</Text>
        <TextInput value={amount} onChangeText={(v) => (setAmount(v), setError(null), (pendingId.current = null))} placeholder="0.00" placeholderTextColor={t.faint} keyboardType="decimal-pad" style={{ ...input, fontFamily: "Expose-Black", fontSize: 30 }} />
        <Text style={{ fontSize: 13, color: t.soft }}>
          You have {text(selected.total)}.{" "}
          <Text onPress={() => (setAmount(cashout.fromHundredths((selected.total * 100n) / 10n ** BigInt(coin.decimals))), setError(null), (pendingId.current = null))} style={{ fontFamily: "Expose-Bold", color: t.accent }}>
            Use all
          </Text>
        </Text>
        <Text style={{ fontSize: 14, color: t.ink }}>
          {naira !== null ? `Your bank gets about ${formatNgn(cashout.fromHundredths(naira))}` : on.rate ? `${formatNgn(on.rate.toFixed(2))} per $1 today` : "The exact rate is set on the next step."}
        </Text>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={eyebrow}>PAY TO</Text>
        <BankPicker t={t} value={bankCode} onChange={(code) => (setBankCode(code), setError(null), (pendingId.current = null))} />
        <TextInput
          value={accountNumber}
          onChangeText={(v) => (setAccountNumber(v.replace(/\D/g, "").slice(0, 10)), setError(null), (pendingId.current = null))}
          placeholder="Account number (10 digits)"
          placeholderTextColor={t.faint}
          keyboardType="number-pad"
          maxLength={10}
          style={{ ...input, fontFamily: MONO }}
        />
        {checking ? (
          <View accessibilityLabel="Checking the account" style={{ gap: 6 }}>
            <Bone t={t} width="58%" height={14} />
            <Bone t={t} width="34%" height={10} />
          </View>
        ) : accountOk ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: t.dark ? "rgba(22,199,132,0.14)" : "rgba(22,199,132,0.12)", borderRadius: 14, padding: 12 }}>
            <Ionicons name="checkmark-circle" size={22} color="#16c784" />
            <Text style={{ flex: 1, fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>{account!.accountName}</Text>
          </View>
        ) : accountError ? (
          <Text style={{ fontSize: 13.5, color: t.danger }}>{accountError}</Text>
        ) : (
          <Text style={{ fontSize: 12.5, color: t.faint }}>Choose the bank and enter the account number. The name on the account shows here to confirm it.</Text>
        )}
      </View>

      {!passkeyWallet ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: t.soft }}>Preview only: open your wallet with its passkey to cash out.</Text> : null}
      {error ? <Text style={{ fontSize: 13.5, color: t.danger }}>{error}</Text> : null}
      <Primary t={t} label={busy ? "Getting your rate…" : "Continue"} busy={busy} disabled={!passkeyWallet || !validAmount || !accountOk} onPress={() => void create()} />
      <Text style={{ fontSize: 12, lineHeight: 17, color: t.faint }}>Next you confirm it&apos;s you, then see the exact rate. Nothing is sent until you approve it there.</Text>
    </Panel>,
  );
}
