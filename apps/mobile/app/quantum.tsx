import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, View } from "react-native";
import { useRouter } from "expo-router";
import Svg, { Path } from "react-native-svg";
import { useQueryClient } from "@tanstack/react-query";
import type { Transaction } from "@mysten/sui/transactions";
import { buildAddAliasTx, buildEnableAliasesTx, buildRemoveAliasTx, passkey, wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { passkeyMessage, quantumPasskeyProvider, walletPasskeyProvider } from "@/lib/passkey";
import { aliasListKey, aliasListNow, checkQuantumKey, useQuantumStatus } from "@/lib/quantum";
import { walletClient } from "@/lib/wallet-client";
import { Big, Bone, Fact, Glyph, Job, JobStuck, Main, Notice, Quiet, T, Tap, Wrong, useGround, useRoom } from "@/components/kit";
import { Fold, Panel } from "@/components/panel";
import { SignedOut } from "@/components/signed-out";

type Signs = "passkey" | "hybrid";

/** Turn anything one of these steps can throw into a sentence. */
function say(e: unknown): string {
  if (e instanceof passkey.PasskeyError || e instanceof wallet.LostAnswerError) return e.message;
  if (wallet.isNoAnswer(e)) return "Couldn't reach the network. Check your connection and try again.";
  const raw = e instanceof Error ? e.message : String(e);
  if (/insufficient\s*gas|gas\s*balance|no valid gas|unable to (?:find|select|perform)[^.]*gas|insufficient|not enough/i.test(raw)) {
    return "This needs a little SUI in your wallet for the network fee (about 0.02 SUI is plenty).";
  }
  if (/signature|Required Signature/i.test(raw)) return "The network didn't accept that signature. Nothing was changed.";
  return raw.length > 180 ? "That couldn't be done. Nothing was changed." : raw;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

const Say = ({ children, soft = false }: { children: string; soft?: boolean }) => (
  <T size={16} lh={1.38} color={soft ? "soft" : "ink"} style={{ marginTop: 10 }}>
    {children}
  </T>
);

/**
 * One change to the wallet's list of keys: built and tried out as soon as it is
 * shown, so the tap goes straight to the passkey prompt and signs exactly what
 * was tried.
 */
function Change({ owner, build, signs, cta, danger = false, onDone, onBusy }: { owner: passkey.PasskeyWallet; build: () => Transaction; signs: Signs; cta: string; danger?: boolean; onDone: () => void; /** it is on its way: nobody should walk away from it */ onBusy: (busy: boolean) => void }) {
  const ground = useGround();
  const router = useRouter();
  const [ready, setReady] = useState<{ bytes: Uint8Array; fee: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** it couldn't be made ready at all: there is nothing to approve until that is tried again */
  const [stuck, setStuck] = useState(false);
  const buildRef = useRef(build);
  buildRef.current = build;
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);

  useEffect(() => {
    let live = true;
    setReady(null);
    setStuck(false);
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
        if (!live) return;
        setProblem(say(e));
        setStuck(true);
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
      const sign = async (bytes: Uint8Array) => {
        try {
          return signs === "hybrid" ? (await passkey.signTransactionHybrid(owner, quantumPasskeyProvider(), bytes)).signature : await passkey.signTransactionWithPasskey(owner, walletPasskeyProvider(), bytes);
        } catch (e) {
          throw e instanceof passkey.PasskeyError ? e : new Error(passkeyMessage(e, "confirm"));
        }
      };
      await wallet.runSigned(walletClient!, ready.bytes, sign, { failed: "The network ran this and it failed. Nothing was changed." });
      onDone();
    } catch (e) {
      setProblem(say(e));
      // One that may still arrive is kept: the same bytes only ever run once. Anything else may be spent now (its gas moved), so it is built again.
      if (!wallet.mayArrive(ready.bytes)) setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const needsSui = problem !== null && /SUI in your wallet/.test(problem);
  const again = () => (setProblem(null), setAttempt((n) => n + 1));
  return (
    <View style={{ gap: 12, marginTop: 16 }}>
      {problem ? <Wrong>{problem}</Wrong> : null}
      {!stuck ? (
        <>
          <Main label={busy ? "Waiting for your passkey…" : ready ? cta : "Getting ready…"} busy={busy} disabled={!ready} onPress={() => void go()} style={danger && ready ? { backgroundColor: ground.danger } : undefined} />
          <T size={14.5} lh={1.35}>
            {ready ? `Network fee about ${ready.fee} SUI. One passkey prompt.` : "Checking with the network…"}
          </T>
        </>
      ) : needsSui ? (
        <>
          <Main label="Add SUI" icon="down" onPress={() => router.push("/receive" as never)} />
          <Quiet label="Try again" onPress={again} />
        </>
      ) : (
        <Main label="Try again" onPress={again} />
      )}
    </View>
  );
}

const KEY = "M83 35H204a9 9 0 0 1 0 18H196V70a5 5 0 0 1-5 5H179a5 5 0 0 1-5-5V53H162V64a5 5 0 0 1-5 5H145a5 5 0 0 1-5-5V53H83A40 40 0 1 1 83 35ZM44 29a15 15 0 1 0 0 30 15 15 0 1 0 0-30Z";

/** The wallet's keys: the passkey, and the second one, which is an empty place until it signs too. */
function Keys({ both, width }: { both: boolean; width: number }) {
  const { ink } = useGround();
  const there = useRef(new Animated.Value(both ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(there, { toValue: both ? 1 : 0, duration: 700, useNativeDriver: true }).start();
  }, [both, there]);
  const height = (width * 96) / 217;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height} viewBox="0 0 217 96">
        <Path d={KEY} fill={ink} fillRule="evenodd" />
      </Svg>
      <View style={{ marginTop: (width * -2) / 217 }}>
        <Animated.View style={{ opacity: there.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}>
          <Svg width={width} height={height} viewBox="0 0 217 96">
            <Path d={KEY} fill="none" stroke={ink} strokeWidth={3} strokeDasharray={[7, 6]} strokeLinecap="round" />
          </Svg>
        </Animated.View>
        <Animated.View style={{ position: "absolute", left: 0, top: 0, opacity: there }}>
          <Svg width={width} height={height} viewBox="0 0 217 96">
            <Path d={KEY} fill={ink} fillRule="evenodd" />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}

/** One of the steps to switch it on: done, the one to do now, or still to come. */
function Step({ n, title, state, children }: { n: number; title: string; state: "done" | "now" | "next"; children: ReactNode }) {
  const g = useGround();
  const now = state === "now";
  const number = (
    <View accessibilityLabel={state === "done" ? "Done" : undefined} style={{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: now ? "#15151a" : g.border }}>
      {state === "done" ? (
        <Glyph name="check" size={24} width={3.4} />
      ) : (
        <T w="black" size={21} color={now ? "#f6f5f1" : "ink"}>
          {n}
        </T>
      )}
    </View>
  );
  return (
    <View style={state === "next" ? { opacity: 0.6 } : undefined}>
      <Panel tone={now ? "quantum" : undefined} title={title} before={number}>
        {now ? children : null}
      </Panel>
    </View>
  );
}

/** A box to tick, with what is being said by ticking it. */
function Tick({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: string }) {
  const g = useGround();
  return (
    <Tap feel="choose" scale={0.985} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={children} onPress={() => onChange(!on)} style={{ marginTop: 16, borderRadius: 20, padding: 16, flexDirection: "row", gap: 14, backgroundColor: g.field }}>
      <View style={{ width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: on ? g.ink : g.border }}>{on ? <Glyph name="check" size={18} width={4} color={g.onInk} /> : null}</View>
      <T w="bold" size={16} lh={1.35} style={{ flex: 1 }}>
        {children}
      </T>
    </Tap>
  );
}

function PreviewMark() {
  const g = useGround();
  return (
    <View style={{ height: 32, borderRadius: 16, paddingHorizontal: 12, justifyContent: "center", backgroundColor: g.muted }}>
      <T w="bold" size={13.5} maxFontSizeMultiplier={1.1}>
        Preview
      </T>
    </View>
  );
}

/**
 * "Quantum-safe signing", on the phone: a second key, made from the passkey
 * itself, that signs every transaction together with it. The same steps and the
 * same words as the web wallet's screen (/settings/quantum); the rules are
 * `passkey` in @umbra/core.
 */
export default function Quantum() {
  const room = useRoom();
  const qc = useQueryClient();
  const { address, passkeyWallet } = useAuth();
  const { status, list, key, loading, refetch } = useQuantumStatus(passkeyWallet ? address : null);
  const [checking, setChecking] = useState(false);
  const [checkProblem, setCheckProblem] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);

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

  if (!address || !passkeyWallet || !walletClient) {
    return (
      <SignedOut tone="quantum" title="Quantum-safe" words="Quantum-safe signing" note="A preview. Your wallet works the same without it.">
        Open your wallet to give it a second key.
      </SignedOut>
    );
  }
  if (!loading && !list) {
    return (
      <JobStuck tone="quantum" title="Quantum-safe" onRetry={() => void refetch()} body="Nothing was changed. Check your connection and try again.">
        Couldn&apos;t read this wallet&apos;s keys.
      </JobStuck>
    );
  }

  const steps = list && key ? passkey.quantumStepsLeft(list, key.hybridAddress) : [];
  const next = steps[0];
  const on = status !== "off";
  /** which of the three steps to switch it on comes next */
  const at = !key ? 1 : next === "enable" ? 2 : 3;
  const stateOf = (n: number) => (n < at ? "done" : n === at ? "now" : "next");

  const ask = (
    <View style={{ gap: 12, marginTop: 16 }}>
      {checkProblem ? <Wrong>{checkProblem}</Wrong> : null}
      <Main label={checking ? "Waiting for your passkey…" : "Check for a second key"} busy={checking} onPress={() => void check()} />
    </View>
  );

  return (
    <Job
      tone="quantum"
      title="Quantum-safe"
      right={<PreviewMark />}
      held={busy}
      top={
        <>
          <Keys both={on} width={Math.min(190, room * 0.5)} />
          <View accessibilityLiveRegion="polite" style={{ marginTop: 14 }}>
            {loading ? <Bone width="62%" height={132} radius={34} /> : <Big text={on ? "On" : "Off"} max={210} />}
          </View>
          <T w="bold" size={19} lh={1.22} track={-0.015} style={{ marginTop: 8 }}>
            {loading ? "Reading this wallet's keys…" : status === "on" ? "Every transaction needs both keys." : status === "both" ? "Both keys sign. The old key still works on its own." : "Your passkey signs alone."}
          </T>
        </>
      }
    >
      <T w="bold" size={18} lh={1.3} track={-0.01}>
        Your passkey signs with a kind of key that a large enough quantum computer could one day break.
      </T>
      <T size={16} lh={1.38} color="soft" style={{ marginTop: 8 }}>
        This adds a second, quantum-safe key that signs every transaction together with it. The second key is made by your passkey each time you approve, so there is nothing new to store or write down, and it is still one prompt.
      </T>

      <View style={{ gap: 10, marginTop: 22 }}>
        {/* ---- 1. can this passkey do it?  2, 3. switch it on ---- */}
        {status === "off" && !loading ? (
          <>
            <Step n={1} title="Check your passkey" state={stateOf(1)}>
              <Say>Not every passkey can make a second key. This asks yours once. It moves nothing and changes nothing.</Say>
              {ask}
            </Step>
            <Step n={2} title="Let this wallet have more than one key" state={stateOf(2)}>
              <Say>Your passkey can make a second key. First the wallet is told it may have more than one signer. Nothing else changes yet.</Say>
              <Change key="enable" owner={passkeyWallet} signs="passkey" cta="Continue" build={() => buildEnableAliasesTx()} onDone={changed} onBusy={setBusy} />
            </Step>
            <Step n={3} title="Add the two-key signer" state={stateOf(3)}>
              <Say>This lists the two-key signer on your wallet. From then on ReeF signs with both keys. Your passkey on its own keeps working too, until you choose to retire it.</Say>
              {key ? <Change key="add" owner={passkeyWallet} signs="passkey" cta="Turn on" build={() => buildAddAliasTx(address, key.hybridAddress)} onDone={changed} onBusy={setBusy} /> : null}
            </Step>
          </>
        ) : null}

        {/* ---- on, on a phone that has never asked this passkey ---- */}
        {!key && on ? (
          <Panel tone="quantum" title="Check your passkey">
            <Say>This wallet already signs with two keys. Check the passkey once here so this phone knows its second key.</Say>
            {ask}
          </Panel>
        ) : null}

        {/* ---- on, with the old key still listed ---- */}
        {key && status === "both" ? (
          <>
            <Panel tone="quantum" title="Both keys sign everything you do">
              <Say>Sending, swapping and the rest work as before, with one prompt. Try a small payment before going further. Your address has not changed.</Say>
            </Panel>
            <Panel title="Last step, if you want it: retire the old key">
              <Say soft>
                Until this is done, the old kind of signature is still accepted, so the wallet is not yet quantum-safe. After it, every transaction needs both keys. If your passkey ever stops giving the same second key (for example after moving it to a different password manager), the wallet could not be opened. You can bring the old key back at any time while both keys still work.
              </Say>
              <Tick on={sure} onChange={setSure}>
                I have made a payment with both keys and it went through.
              </Tick>
              {sure ? <Change owner={passkeyWallet} signs="hybrid" danger cta="Retire the old key" build={() => buildRemoveAliasTx(address, address)} onDone={changed} onBusy={setBusy} /> : null}
            </Panel>
            <Fold title="Turn it off" open={more} onToggle={() => setMore((v) => !v)}>
              <T size={16} lh={1.38} color="soft">
                Takes the two-key signer off your wallet. Your passkey signs alone again, as before.
              </T>
              <Change owner={passkeyWallet} signs="hybrid" cta="Turn off" build={() => buildRemoveAliasTx(address, key.hybridAddress)} onDone={changed} onBusy={setBusy} />
            </Fold>
          </>
        ) : null}

        {/* ---- fully on ---- */}
        {status === "on" ? (
          <>
            <Panel tone={key ? "quantum" : undefined} title="Every transaction needs both keys">
              <Say>The passkey-only signature is no longer accepted for this wallet. Your address is the same. Keep your passkey in the same password manager.</Say>
            </Panel>
            {key ? (
              <Fold title="Bring the old key back" open={more} onToggle={() => setMore((v) => !v)}>
                <T size={16} lh={1.38} color="soft">
                  Lists the passkey on its own again, so either way of signing is accepted. Do this before moving your passkey to another password manager.
                </T>
                <Change owner={passkeyWallet} signs="hybrid" cta="Bring it back" build={() => buildAddAliasTx(address, address)} onDone={changed} onBusy={setBusy} />
              </Fold>
            ) : null}
          </>
        ) : null}
      </View>

      <View style={{ marginTop: 14, paddingHorizontal: 4 }}>
        <Fact label="Wallet">
          <T w="mono" size={15}>
            {short(address)}
          </T>
        </Fact>
        <Fact label="Network" last={!key && !list}>
          {walletConfig?.network === "testnet" ? "Sui testnet" : "Sui"}
        </Fact>
        {key ? (
          <Fact label="Two-key signer" last={!list}>
            <T w="mono" size={15}>
              {short(key.hybridAddress)}
            </T>
          </Fact>
        ) : null}
        {list ? (
          <Fact label="Keys that can sign" last>
            {list.aliases.length}
          </Fact>
        ) : null}
      </View>
      <View style={{ marginTop: 12 }}>
        <Notice>This is not a backup: both keys come from the one passkey. Sui&apos;s quantum-safe signatures are new and have no published audit yet.</Notice>
      </View>
    </Job>
  );
}
