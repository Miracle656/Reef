import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import type { Transaction } from "@mysten/sui/transactions";
import { buildAddAliasTx, buildEnableAliasesTx, buildRemoveAliasTx, passkey, wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { passkeyMessage, quantumPasskeyProvider, walletPasskeyProvider } from "@/lib/passkey";
import { aliasListKey, aliasListNow, checkQuantumKey, useQuantumStatus } from "@/lib/quantum";
import { walletClient } from "@/lib/wallet-client";
import { useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { MONO } from "@/components/ui";
import { Line, Panel, Primary, ScreenHeader } from "@/components/wallet-kit";

type Signs = "passkey" | "hybrid";

/** Turn anything one of these steps can throw into a sentence. */
function say(e: unknown): string {
  if (e instanceof passkey.PasskeyError) return e.message;
  const raw = e instanceof Error ? e.message : String(e);
  if (/insufficient\s*gas|gas\s*balance|no valid gas|unable to (?:find|select|perform)[^.]*gas|insufficient|not enough/i.test(raw)) {
    return "This needs a little SUI in your wallet for the network fee (about 0.02 SUI is plenty).";
  }
  if (/signature|Required Signature/i.test(raw)) return "The network didn't accept that signature. Nothing was changed.";
  if (/network request failed|fetch failed|timeout|aborted/i.test(raw)) return "Couldn't reach the network. Check your connection and try again.";
  return raw.length > 180 ? "That couldn't be done. Nothing was changed." : raw;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const eyebrow = (t: WalletTheme) => ({ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint }) as const;
const heading = (t: WalletTheme) => ({ fontFamily: "Expose-Bold", fontSize: 17, color: t.ink }) as const;
const body = (t: WalletTheme) => ({ fontSize: 14, lineHeight: 20, color: t.soft }) as const;

function Problem({ t, text }: { t: WalletTheme; text: string }) {
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: t.muted, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 }}>
      <Text style={{ fontSize: 14, lineHeight: 20, color: t.ink }}>{text}</Text>
    </View>
  );
}

/**
 * One change to the wallet's list of keys: built and tried out as soon as it is
 * shown, so the tap goes straight to the passkey prompt and signs exactly what
 * was tried.
 */
function Change({ t, owner, build, signs, cta, danger, onDone }: { t: WalletTheme; owner: passkey.PasskeyWallet; build: () => Transaction; signs: Signs; cta: string; danger?: boolean; onDone: () => void }) {
  const router = useRouter();
  const [ready, setReady] = useState<{ bytes: Uint8Array; fee: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const buildRef = useRef(build);
  buildRef.current = build;

  useEffect(() => {
    let live = true;
    setReady(null);
    (async () => {
      try {
        const tx = buildRef.current();
        tx.setSender(owner.address);
        const bytes = await tx.build({ client: walletClient! });
        const sim = await walletClient!.core.simulateTransaction({ transaction: bytes, include: { effects: true } });
        const effects = (sim.Transaction ?? sim.FailedTransaction)?.effects;
        if (sim.$kind !== "Transaction" || !effects?.status.success) throw new Error(effects?.status.error?.message ?? "The network refused this when it was tried out.");
        const g = effects.gasUsed;
        const fee = BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate);
        if (live) setReady({ bytes, fee: wallet.formatAmount(fee > 0n ? fee : 0n, 9, 6, 0) });
      } catch (e) {
        if (live) setProblem(say(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [owner.address, attempt]);

  const go = async () => {
    if (!ready) return;
    setBusy(true);
    setProblem(null);
    try {
      let signature: string;
      try {
        signature =
          signs === "hybrid"
            ? (await passkey.signTransactionHybrid(owner, quantumPasskeyProvider(), ready.bytes)).signature
            : await passkey.signTransactionWithPasskey(owner, walletPasskeyProvider(), ready.bytes);
      } catch (e) {
        throw e instanceof passkey.PasskeyError ? e : new Error(passkeyMessage(e, "confirm"));
      }
      const res = await walletClient!.core.executeTransaction({ transaction: ready.bytes, signatures: [signature], include: { effects: true } });
      const done = res.Transaction ?? res.FailedTransaction;
      if (done?.digest) await walletClient!.core.waitForTransaction({ digest: done.digest }).catch(() => undefined);
      if (res.$kind !== "Transaction" || done?.effects?.status.success === false) throw new Error("The network ran this and it failed. Nothing was changed.");
      onDone();
    } catch (e) {
      setProblem(say(e));
      // What was built may be spent now (its gas moved): build it again for the next try.
      setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const needsSui = problem !== null && /SUI in your wallet/.test(problem);
  return (
    <View style={{ gap: 10, marginTop: 4 }}>
      {problem ? <Problem t={t} text={problem} /> : null}
      {needsSui ? (
        <Pressable onPress={() => router.push("/receive" as never)} hitSlop={8}>
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>Add SUI</Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={go}
        disabled={!ready || busy}
        accessibilityRole="button"
        style={{ height: 56, borderRadius: 28, backgroundColor: danger ? t.danger : t.accent, alignItems: "center", justifyContent: "center", opacity: !ready || busy ? 0.55 : 1 }}
      >
        <Text style={{ fontFamily: "Expose-Black", fontSize: 16, color: "#fff" }}>{busy ? "Waiting for your passkey…" : ready || problem ? cta : "Getting ready…"}</Text>
      </Pressable>
      <Text style={{ fontSize: 12, color: t.soft, textAlign: "center" }}>{ready ? `Network fee about ${ready.fee} SUI. One passkey prompt.` : problem ? "" : "Checking with the network…"}</Text>
      {problem && !ready && !busy ? (
        <Pressable onPress={() => (setProblem(null), setAttempt((n) => n + 1))} hitSlop={8} style={{ alignSelf: "center" }}>
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 13, color: t.ink, textDecorationLine: "underline" }}>Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A panel that opens to show a rarely used change. */
function Fold({ t, title, open, onToggle, children }: { t: WalletTheme; title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <Panel t={t} gap={10}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontFamily: "Expose-Bold", fontSize: 15, color: t.ink }}>{title}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={t.ink} />
      </Pressable>
      {open ? children : null}
    </Panel>
  );
}

/**
 * "Quantum-safe signing", on the phone: a second key, made from the passkey
 * itself, that signs every transaction together with it. The same steps and the
 * same words as the web wallet's screen (/settings/quantum); the rules are
 * `passkey` in @umbra/core.
 */
export default function Quantum() {
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const qc = useQueryClient();
  const { address, passkeyWallet } = useAuth();
  const { status, list, key, loading, refetch } = useQuantumStatus(passkeyWallet ? address : null);
  const [checking, setChecking] = useState(false);
  const [checkProblem, setCheckProblem] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [more, setMore] = useState(false);

  const changed = useCallback(async () => {
    setSure(false);
    setMore(false);
    if (address) await aliasListNow(address, true);
    await qc.invalidateQueries({ queryKey: aliasListKey(address) });
    await refetch();
    await qc.invalidateQueries({ queryKey: ["wallet-balances"] });
  }, [qc, address, refetch]);

  const check = async () => {
    if (!passkeyWallet) return;
    setChecking(true);
    setCheckProblem(null);
    try {
      await checkQuantumKey(passkeyWallet);
    } catch (e) {
      setCheckProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  };

  const shell = (children: React.ReactNode) => (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <ScreenHeader t={t} title="Quantum-safe signing" />
        {children}
      </ScrollView>
    </View>
  );

  if (!address || !passkeyWallet || !walletClient) {
    return shell(
      <Panel t={t}>
        <Text style={body(t)}>Open your wallet with its passkey first.</Text>
      </Panel>,
    );
  }

  const steps = list && key ? passkey.quantumStepsLeft(list, key.hybridAddress) : [];
  const next = steps[0];
  const state = status === "on" ? "On" : status === "both" ? "On, old key still works" : "Off";

  return shell(
    <>
      <Panel t={t} gap={10}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.muted, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="shield-checkmark-outline" size={21} color={t.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={eyebrow(t)}>PREVIEW</Text>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink }}>{loading ? "Checking…" : state}</Text>
          </View>
        </View>
        <Text style={body(t)}>
          Your passkey signs with a kind of key that a large enough quantum computer could one day break. This adds a second, quantum-safe key that signs every transaction together with it. The second key is made by your passkey each time you approve, so there is nothing new to store or write down, and it is still one prompt.
        </Text>
        <View>
          <Line t={t} label="Wallet">
            <Text style={{ fontFamily: MONO, fontSize: 14, color: t.ink }}>{short(address)}</Text>
          </Line>
          <Line t={t} label="Network">
            {walletConfig?.network === "testnet" ? "Sui testnet" : "Sui"}
          </Line>
          {key ? (
            <Line t={t} label="Two-key signer">
              <Text style={{ fontFamily: MONO, fontSize: 14, color: t.ink }}>{short(key.hybridAddress)}</Text>
            </Line>
          ) : null}
          {list ? (
            <Line t={t} label="Keys that can sign">
              {String(list.aliases.length)}
            </Line>
          ) : null}
        </View>
      </Panel>

      {/* ---- 1. can this passkey do it? ---- */}
      {!key ? (
        <Panel t={t} gap={8}>
          <Text style={eyebrow(t)}>{status === "on" ? "THIS PHONE" : "STEP 1"}</Text>
          <Text style={heading(t)}>Check your passkey</Text>
          <Text style={body(t)}>
            {status === "on"
              ? "This wallet already signs with two keys. Check the passkey once here so this phone knows its second key."
              : "Not every passkey can make a second key. This asks yours once. It moves nothing and changes nothing."}
          </Text>
          {checkProblem ? <Problem t={t} text={checkProblem} /> : null}
          <View style={{ marginTop: 6 }}>
            <Primary t={t} label={checking ? "Waiting for your passkey…" : "Check for a second key"} onPress={check} disabled={checking} />
          </View>
        </Panel>
      ) : null}

      {/* ---- 2. switch it on ---- */}
      {key && status === "off" && list && next ? (
        <Panel t={t} gap={8}>
          <Text style={eyebrow(t)}>{`STEP ${3 - steps.length} OF 2`}</Text>
          <Text style={heading(t)}>{next === "enable" ? "Let this wallet have more than one key" : "Add the two-key signer"}</Text>
          <Text style={body(t)}>
            {next === "enable"
              ? "Your passkey can make a second key. First the wallet is told it may have more than one signer. Nothing else changes yet."
              : "This lists the two-key signer on your wallet. From then on ReeF signs with both keys. Your passkey on its own keeps working too, until you choose to retire it."}
          </Text>
          <Change
            key={next}
            t={t}
            owner={passkeyWallet}
            signs="passkey"
            cta={next === "enable" ? "Continue" : "Turn on"}
            build={() => (next === "enable" ? buildEnableAliasesTx() : buildAddAliasTx(address, key.hybridAddress))}
            onDone={changed}
          />
        </Panel>
      ) : null}

      {/* ---- 3. on, with the old key still listed ---- */}
      {key && status === "both" ? (
        <>
          <Panel t={t} gap={8}>
            <Text style={eyebrow(t)}>NOW</Text>
            <Text style={heading(t)}>Both keys sign everything you do</Text>
            <Text style={body(t)}>Sending, swapping and the rest work as before, with one prompt. Try a small payment before going further. Your address has not changed.</Text>
          </Panel>
          <Panel t={t} gap={8}>
            <Text style={eyebrow(t)}>LAST STEP, OPTIONAL</Text>
            <Text style={heading(t)}>Retire the passkey-only key</Text>
            <Text style={body(t)}>
              Until this is done, the old kind of signature is still accepted, so the wallet is not yet quantum-safe. After it, every transaction needs both keys. If your passkey ever stops giving the same second key (for example after moving it to a different password manager), the wallet could not be opened. You can bring the old key back at any time while both keys still work.
            </Text>
            <Pressable onPress={() => setSure((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: sure }} style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 4 }}>
              <Ionicons name={sure ? "checkbox" : "square-outline"} size={22} color={sure ? t.accent : t.soft} />
              <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: t.ink }}>I have made a payment with both keys and it went through.</Text>
            </Pressable>
            {sure ? <Change t={t} owner={passkeyWallet} signs="hybrid" danger cta="Retire the old key" build={() => buildRemoveAliasTx(address, address)} onDone={changed} /> : null}
          </Panel>
          <Fold t={t} title="Turn it off" open={more} onToggle={() => setMore((v) => !v)}>
            <Text style={body(t)}>Takes the two-key signer off your wallet. Your passkey signs alone again, as before.</Text>
            <Change t={t} owner={passkeyWallet} signs="hybrid" cta="Turn off" build={() => buildRemoveAliasTx(address, key.hybridAddress)} onDone={changed} />
          </Fold>
        </>
      ) : null}

      {/* ---- 4. fully on ---- */}
      {status === "on" ? (
        <>
          <Panel t={t} gap={8}>
            <Text style={eyebrow(t)}>NOW</Text>
            <Text style={heading(t)}>Every transaction needs both keys</Text>
            <Text style={body(t)}>The passkey-only signature is no longer accepted for this wallet. Your address is the same. Keep your passkey in the same password manager.</Text>
          </Panel>
          {key ? (
            <Fold t={t} title="Bring the old key back" open={more} onToggle={() => setMore((v) => !v)}>
              <Text style={body(t)}>Lists the passkey on its own again, so either way of signing is accepted. Do this before moving your passkey to another password manager.</Text>
              <Change t={t} owner={passkeyWallet} signs="hybrid" cta="Bring it back" build={() => buildAddAliasTx(address, address)} onDone={changed} />
            </Fold>
          ) : null}
        </>
      ) : null}

      <Text style={{ fontSize: 12, lineHeight: 17, color: t.faint, textAlign: "center", paddingHorizontal: 8 }}>
        This is not a backup: both keys come from the one passkey. Sui&apos;s quantum-safe signatures are new and have no published audit yet.
      </Text>
    </>,
  );
}
