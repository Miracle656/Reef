import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { passkey, wallet } from "@umbra/core";
import { DoneMark } from "@/components/wallet-kit";
import { useAuth } from "@/lib/auth";
import { noteJustNow } from "@/lib/just-now";
import { walletConfig } from "@/lib/config";
import { walletClient } from "@/lib/wallet-client";
import { passkeyMessage } from "@/lib/passkey";
import { signWalletTransaction } from "@/lib/quantum";
import { useBalances } from "@/lib/wallet-data";
import { cardStyle, useWalletTheme } from "@/lib/wallet-theme";
import { QrScanner } from "@/components/qr-scanner";
import { FormSkeleton } from "@/components/skeleton";
import { MONO, Spinner } from "@/components/ui";

const client = walletClient;
/** kept back from a SUI balance so the transfer can pay its own fee */
const SUI_FEE_RESERVE = 20_000_000n;

interface Prepared {
  coin: wallet.WalletCoin;
  amount: bigint;
  to: wallet.Recipient;
  /** exactly what will be signed */
  bytes: Uint8Array;
  gasless: boolean;
  /** network fee in MIST (0 when gasless) */
  fee: bigint;
}

type Step = { name: "form" } | { name: "review"; prepared: Prepared } | { name: "done"; prepared: Prepared; digest: string };
type Lookup = { for: string; state: "checking" } | { for: string; state: "found"; address: string } | { for: string; state: "problem"; text: string } | null;

/** Turn what building or sending can throw into a sentence for the screen. */
function problem(e: unknown): string {
  if (e instanceof wallet.WalletInputError) return e.message;
  const raw = e instanceof Error ? e.message : String(e);
  if (/insufficient\s*gas|gas\s*balance|no valid gas|gas selection/i.test(raw)) return "This transfer needs a little SUI for the network fee, and this wallet doesn't have enough.";
  if (/insufficient|not enough/i.test(raw)) return "You don't have enough for this transfer.";
  if (/network request failed|fetch failed|timeout|aborted/i.test(raw)) return "Couldn't reach the Sui network. Check your connection and try again.";
  return raw.length > 160 ? "The transfer couldn't be prepared. Nothing was sent." : raw;
}

/**
 * "Send", on the phone. The same steps as the web wallet: type an amount and
 * who to (a .sui name or an address), see what the network says would happen,
 * then confirm with the passkey, which signs exactly what was reviewed.
 */
export default function Send() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const qc = useQueryClient();
  const { address, passkeyWallet } = useAuth();
  const balances = useBalances(address);

  const [symbol, setSymbol] = useState("USDC");
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookup, setLookup] = useState<Lookup>(null);
  const [scanning, setScanning] = useState(false);

  // What a typed .sui name points to, shown as it is typed so a wrong name shows before Review.
  useEffect(() => {
    const typed = recipient.trim().toLowerCase();
    if (!client || !wallet.looksLikeName(typed)) {
      setLookup(null);
      return;
    }
    let stale = false;
    setLookup({ for: typed, state: "checking" });
    const wait = setTimeout(async () => {
      try {
        const found = await wallet.resolveRecipient(client, typed);
        if (!stale) setLookup({ for: found.name ?? typed, state: "found", address: found.address });
      } catch (e) {
        if (!stale) setLookup({ for: typed, state: "problem", text: problem(e) });
      }
    }, 500);
    return () => {
      stale = true;
      clearTimeout(wait);
    };
  }, [recipient]);

  if (!address || !walletConfig || !client) return null;
  const held = balances.data ?? [];
  const selected = held.find((b) => b.coin.symbol === symbol) ?? held[0];
  const coin = selected?.coin;
  const max = !selected ? 0n : selected.coin.gasless ? selected.total : selected.total > SUI_FEE_RESERVE ? selected.total - SUI_FEE_RESERVE : 0n;
  const text = (c: wallet.WalletCoin, v: bigint) => `${wallet.formatAmount(v, c.decimals, c.stable ? 2 : 4)} ${c.symbol}`;
  // Read the address as it is typed, so a wrong one is caught here and not at Review.
  const hint = wallet.recipientHint(recipient);
  const own = hint?.state === "ok" && hint.address === wallet.parseRecipient(address);
  const toReady = hint ? hint.state === "ok" : lookup?.state === "found";
  let typedAmount: bigint | null = null;
  try {
    typedAmount = coin && amount.trim() ? wallet.toBaseUnits(amount, coin.decimals) : null;
  } catch {
    typedAmount = null;
  }
  const amountReady = Boolean(selected) && typedAmount !== null && typedAmount > 0n && typedAmount <= selected!.total;
  // A tap fills in an amount: round dollar sums for a dollar coin, shares of the balance otherwise.
  const unit = 10n ** BigInt(coin?.decimals ?? 0);
  const quick: { label: string; value: bigint }[] = !coin
    ? []
    : coin.stable
      ? [5n, 10n, 50n].filter((n) => n * unit <= max).map((n) => ({ label: `$${n}`, value: n * unit }))
      : max > 0n
        ? [
            { label: "25%", value: max / 4n },
            { label: "50%", value: max / 2n },
          ]
        : [];
  if (max > 0n) quick.push({ label: "Max", value: max });
  const input = { backgroundColor: t.muted, color: t.ink, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16 } as const;
  const eyebrow = { fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint } as const;

  async function review() {
    if (!coin || !selected) return;
    setError(null);
    let value: bigint;
    try {
      value = wallet.toBaseUnits(amount, coin.decimals);
      if (value <= 0n) throw new wallet.WalletInputError("Enter an amount");
      if (value > selected.total) throw new wallet.WalletInputError(`You only have ${text(coin, selected.total)}`);
    } catch (e) {
      return setError(problem(e));
    }
    setBusy(true);
    try {
      // A .sui name is looked up here; the address it points to is what is reviewed and signed.
      const to = await wallet.resolveRecipient(client!, recipient);
      const tx = wallet.buildSendTx({ sender: address!, coin, amount: value, recipient: to.address });
      const bytes = await tx.build({ client: client! });
      const gasless = wallet.isGaslessBuilt(tx);
      const sim = await client!.core.simulateTransaction({ transaction: bytes, include: { effects: true } });
      const effects = (sim.Transaction ?? sim.FailedTransaction)?.effects;
      if (sim.$kind !== "Transaction" || !effects?.status.success) throw new Error(effects?.status.error?.message ?? "The network rejected this transfer");
      const g = effects.gasUsed;
      const fee = gasless ? 0n : BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate);
      setStep({ name: "review", prepared: { coin, amount: value, to, bytes, gasless, fee: fee > 0n ? fee : 0n } });
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(prepared: Prepared) {
    if (!passkeyWallet) return;
    setError(null);
    setBusy(true);
    try {
      let signature: string;
      try {
        signature = await signWalletTransaction(passkeyWallet, prepared.bytes);
      } catch (e) {
        throw new Error(passkeyMessage(e, "send"));
      }
      const res = await client!.core.executeTransaction({ transaction: prepared.bytes, signatures: [signature], include: { effects: true } });
      const done = res.Transaction ?? res.FailedTransaction;
      if (done?.digest) await client!.core.waitForTransaction({ digest: done.digest }).catch(() => undefined);
      await qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      await qc.invalidateQueries({ queryKey: ["wallet-activity"] });
      if (res.$kind !== "Transaction" || done?.effects?.status.success === false) throw new Error("The transfer failed on the network. Nothing was sent.");
      setStep({ name: "done", prepared, digest: res.Transaction.digest });
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }

  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.cardBorder }}>
      <Text style={{ fontSize: 14, color: t.soft }}>{label}</Text>
      <View style={{ flex: 1, alignItems: "flex-end" }}>{children}</View>
    </View>
  );
  const Primary = ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) => (
    <Pressable onPress={onPress} disabled={disabled || busy} style={{ height: 56, borderRadius: 28, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 10, opacity: disabled || busy ? 0.55 : 1 }}>
      {busy ? <Spinner /> : null}
      <Text style={{ fontFamily: "Expose-Black", fontSize: 16, color: "#fff" }}>{label}</Text>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <View style={{ height: 44, alignItems: "center", justifyContent: "center" }}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={{ position: "absolute", left: 0, width: 44, height: 44, borderRadius: 22, backgroundColor: t.card, borderWidth: 1, borderColor: t.cardBorder, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="arrow-back" size={20} color={t.ink} />
          </Pressable>
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 17, color: t.ink }}>Send</Text>
        </View>

        {step.name === "done" ? (
          <View style={{ ...cardStyle(t), padding: 20, gap: 14 }}>
            <DoneMark />
            <Text style={{ fontFamily: "Expose-Black", fontSize: 24, color: t.ink }}>Sent {text(step.prepared.coin, step.prepared.amount)}</Text>
            <Text style={{ fontFamily: MONO, fontSize: 12.5, color: t.soft }}>
              to {step.prepared.to.name ? `${step.prepared.to.name} · ` : ""}
              {step.prepared.to.address.slice(0, 10)}…{step.prepared.to.address.slice(-6)}
            </Text>
            <Primary label="Done" onPress={() => (noteJustNow(`Sent ${text(step.prepared.coin, step.prepared.amount)} just now`), router.back())} />
            <Text onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, step.digest))} style={{ textAlign: "center", fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>
              View receipt
            </Text>
          </View>
        ) : step.name === "review" ? (
          <View style={{ ...cardStyle(t), padding: 20 }}>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink, marginBottom: 6 }}>Check and send</Text>
            <Row label="You send">
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>{text(step.prepared.coin, step.prepared.amount)}</Text>
            </Row>
            <Row label="To">
              {step.prepared.to.name ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>{step.prepared.to.name}</Text> : null}
              <Text selectable style={{ fontFamily: MONO, fontSize: 11.5, lineHeight: 17, color: t.ink, textAlign: "right" }}>
                {step.prepared.to.address}
              </Text>
              {step.prepared.to.name ? <Text style={{ fontSize: 11.5, color: t.faint, textAlign: "right", marginTop: 2 }}>The address this name points to right now. Check it is who you mean.</Text> : null}
            </Row>
            <Row label="Network fee">
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>{step.prepared.gasless || step.prepared.fee === 0n ? "None" : `${wallet.formatAmount(step.prepared.fee, 9, 6)} SUI`}</Text>
            </Row>
            <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.soft, marginTop: 12 }}>A transfer can&apos;t be undone. Your passkey signs exactly this.</Text>
            {!passkeyWallet ? <Text style={{ fontSize: 13.5, color: t.soft, marginTop: 10, fontFamily: "Expose-Bold" }}>Preview only: open your wallet with its passkey to send.</Text> : null}
            {error ? <Text style={{ fontSize: 13.5, color: t.danger, marginTop: 10 }}>{error}</Text> : null}
            <View style={{ gap: 10, marginTop: 16 }}>
              <Primary label={busy ? "Sending…" : "Confirm and send"} onPress={() => void confirm(step.prepared)} disabled={!passkeyWallet} />
              <Pressable disabled={busy} onPress={() => (setError(null), setStep({ name: "form" }))} style={{ height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: t.cardBorder }}>
                <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>Back</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={{ ...cardStyle(t), padding: 20, gap: 14 }}>
            {balances.isLoading ? (
              <FormSkeleton t={t} />
            ) : balances.isError || !coin || !selected ? (
              <Text onPress={() => balances.refetch()} style={{ fontSize: 14, color: t.soft }}>
                Couldn&apos;t load your wallet. Tap to try again.
              </Text>
            ) : (
              <>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {held.map((b) => (
                    <Pressable key={b.coin.symbol} onPress={() => (setSymbol(b.coin.symbol), setError(null))} style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: b.coin.symbol === coin.symbol ? t.ink : t.muted }}>
                      <Text style={{ fontFamily: "Expose-Bold", fontSize: 13, color: b.coin.symbol === coin.symbol ? t.background : t.ink }}>{b.coin.symbol}</Text>
                    </Pressable>
                  ))}
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={eyebrow}>AMOUNT</Text>
                  <TextInput value={amount} onChangeText={(v) => (setAmount(v), setError(null))} placeholder="0.00" placeholderTextColor={t.faint} keyboardType="decimal-pad" style={{ ...input, fontFamily: "Expose-Black", fontSize: 30 }} />
                  <Text style={{ fontSize: 13, color: t.soft }}>You have {text(coin, selected.total)}.</Text>
                  {quick.length > 0 ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {quick.map((q) => {
                        const on = typedAmount === q.value;
                        return (
                          <Pressable
                            key={q.label}
                            accessibilityRole="button"
                            accessibilityState={{ selected: on }}
                            onPress={() => (setAmount(wallet.formatUnits(q.value, coin.decimals)), setError(null))}
                            style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 999, backgroundColor: on ? t.ink : t.muted }}
                          >
                            <Text style={{ fontFamily: "Expose-Bold", fontSize: 13, color: on ? t.background : t.ink }}>{q.label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={eyebrow}>TO</Text>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <TextInput value={recipient} onChangeText={(v) => (setRecipient(v), setError(null))} placeholder="name.sui or 0x… address" placeholderTextColor={t.faint} autoCapitalize="none" autoCorrect={false} style={{ ...input, flex: 1, fontFamily: MONO, fontSize: 14 }} />
                    <Pressable accessibilityLabel="Scan a QR code" onPress={() => setScanning(true)} style={{ width: 50, borderRadius: 16, backgroundColor: t.ink, alignItems: "center", justifyContent: "center" }}>
                      <Ionicons name="qr-code-outline" size={21} color={t.background} />
                    </Pressable>
                  </View>
                  {hint ? (
                    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
                      {hint.state === "ok" ? <Ionicons name="checkmark" size={16} color="#16c784" style={{ marginTop: 1 }} /> : null}
                      <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: hint.state === "problem" ? t.danger : hint.state === "ok" ? t.ink : t.faint }}>
                        {hint.state === "ok" ? (own ? "A valid Sui address. It is this wallet: you would be sending to yourself." : "A valid Sui address.") : hint.text}
                      </Text>
                    </View>
                  ) : null}
                  {lookup ? (
                    <Text style={{ fontSize: 13, lineHeight: 18, color: lookup.state === "problem" ? t.danger : lookup.state === "found" ? t.ink : t.faint }}>
                      {lookup.state === "checking"
                        ? `Looking up ${lookup.for}…`
                        : lookup.state === "found"
                          ? `✓ ${lookup.for} is a registered name. It points to ${lookup.address.slice(0, 10)}…${lookup.address.slice(-6)}`
                          : lookup.text}
                    </Text>
                  ) : null}
                </View>

                <Text style={{ fontSize: 13, color: t.soft }}>
                  {coin.gasless ? `No network fee for ${coin.symbol}. You don't need any SUI to send it.` : `Sending ${coin.symbol} costs a small network fee, paid from the same balance.`}
                </Text>
                {error ? <Text style={{ fontSize: 13.5, color: t.danger }}>{error}</Text> : null}
                <Primary label={busy ? "Checking…" : amountReady ? `Review ${text(coin, typedAmount!)}` : "Review"} onPress={() => void review()} disabled={!amountReady || !toReady} />
              </>
            )}
          </View>
        )}
      </ScrollView>
      {/* The camera only fills in "To". The address is still shown for review before anything is signed. */}
      <QrScanner
        open={scanning}
        onClose={() => setScanning(false)}
        onFound={(found) => {
          setRecipient(found);
          setError(null);
          setScanning(false);
        }}
        onRequest={(query) => {
          setScanning(false);
          router.push({ pathname: "/pay", params: { q: query } } as never);
        }}
      />
    </KeyboardAvoidingView>
  );
}
