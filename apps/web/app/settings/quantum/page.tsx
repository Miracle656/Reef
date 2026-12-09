"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import type { Transaction } from "@mysten/sui/transactions";
import { buildAddAliasTx, buildEnableAliasesTx, buildRemoveAliasTx, passkey, wallet as walletLib } from "@umbra/core";
import { AppShell } from "@/components/app-shell";
import { PasskeySignIn } from "@/components/passkey-sign-in";
import { Button } from "@/components/ui";
import { usePasskeyWallet, walletPasskeyProvider } from "@/lib/passkey-wallet";
import { aliasListKey, quantumKeys, quantumPasskeyProvider, useQuantumStatus } from "@/lib/quantum";
import { walletClient } from "@/lib/wallet";
import { walletConfig } from "@/lib/config";

const card = "wtile rounded-[26px] border border-[color:var(--glass-border)] bg-surface p-5";
const eyebrow = "font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint";
const icon = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.1, strokeLinecap: "round", strokeLinejoin: "round" } as const;

type Signs = "passkey" | "hybrid";

/** Turn anything one of these steps can throw into a sentence. */
function say(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (e instanceof passkey.PasskeyError) return e.message;
  const name = (e as { name?: string } | null)?.name ?? "";
  if (["NotAllowedError", "AbortError", "SecurityError", "NotSupportedError"].includes(name)) return passkey.describePasskeyError(e, "confirm").message;
  if (/insufficient\s*gas|gas\s*balance|no valid gas|unable to (?:find|select|perform)[^.]*gas|insufficient|not enough/i.test(raw)) {
    return "This needs a little SUI in your wallet for the network fee (about 0.02 SUI is plenty).";
  }
  if (/signature|Required Signature/i.test(raw)) return "The network didn't accept that signature. Nothing was changed.";
  return raw.length > 180 ? "That couldn't be done. Nothing was changed." : raw;
}

interface Ready {
  bytes: Uint8Array;
  /** network fee in SUI, formatted */
  fee: string;
}

/**
 * One change to the wallet's alias list: built and tried out as soon as it is
 * shown, so the tap goes straight to the passkey prompt and signs exactly what
 * was tried.
 */
function Change({
  address,
  build,
  signs,
  cta,
  danger,
  onDone,
}: {
  address: string;
  build: () => Transaction;
  signs: Signs;
  cta: string;
  danger?: boolean;
  onDone: () => void;
}) {
  const stored = usePasskeyWallet();
  const [ready, setReady] = useState<Ready | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const buildRef = useRef(build);
  buildRef.current = build;
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setReady(null);
    setProblem(null);
    (async () => {
      try {
        const tx = buildRef.current();
        tx.setSender(address);
        const bytes = await tx.build({ client: walletClient! });
        const sim = await walletClient!.core.simulateTransaction({ transaction: bytes, include: { effects: true } });
        const effects = (sim.Transaction ?? sim.FailedTransaction)?.effects;
        if (sim.$kind !== "Transaction" || !effects?.status.success) throw new Error(effects?.status.error?.message ?? "The network refused this when it was tried out.");
        const g = effects.gasUsed;
        const fee = BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate);
        if (live) setReady({ bytes, fee: walletLib.formatAmount(fee > 0n ? fee : 0n, 9, 6, 0) });
      } catch (e) {
        if (live) setProblem(say(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [address, attempt]);

  const go = async () => {
    if (!ready || !stored) return;
    setBusy(true);
    setProblem(null);
    try {
      const signature =
        signs === "hybrid"
          ? (await passkey.signTransactionHybrid(stored, quantumPasskeyProvider(), ready.bytes)).signature
          : await passkey.signTransactionWithPasskey(stored, walletPasskeyProvider(), ready.bytes);
      const res = await walletClient!.core.executeTransaction({ transaction: ready.bytes, signatures: [signature], include: { effects: true } });
      const done = res.Transaction ?? res.FailedTransaction;
      if (done?.digest) await walletClient!.core.waitForTransaction({ digest: done.digest }).catch(() => {});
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

  return (
    <div className="mt-4">
      {problem ? (
        <p role="alert" className="mb-3 rounded-2xl border border-[color:var(--glass-border)] bg-surface-muted px-4 py-3 text-sm leading-relaxed">
          {problem}{" "}
          {/SUI in your wallet/.test(problem) ? (
            <Link href="/wallet/receive" className="font-bold underline">
              Add SUI
            </Link>
          ) : null}
        </p>
      ) : null}
      <Button variant={danger ? "danger" : "primary"} size="lg" className="w-full" disabled={!ready || busy} onClick={go}>
        {busy ? "Waiting for your passkey…" : ready || problem ? cta : "Getting ready…"}
      </Button>
      <p className="mt-2 text-center text-xs text-ink-soft">{ready ? `Network fee about ${ready.fee} SUI. One passkey prompt.` : problem ? "" : "Checking with the network…"}</p>
      {problem && !ready ? (
        <button type="button" className="mx-auto mt-1 block text-xs font-bold underline" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[color:var(--glass-border)] py-3 text-sm last:border-b-0">
      <span className="text-ink-soft">{label}</span>
      <span className="text-right font-bold">{children}</span>
    </div>
  );
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/**
 * Quantum-safe signing for the wallet: a second key, made from the passkey
 * itself, that signs every transaction together with it. A preview: reached by
 * its address, not from the profile list.
 */
export default function QuantumPage() {
  const stored = usePasskeyWallet();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const qc = useQueryClient();
  const address = stored?.address ?? null;
  const { status, list, key, loading, refetch } = useQuantumStatus(walletClient, address);
  const [checking, setChecking] = useState(false);
  const [checkProblem, setCheckProblem] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [more, setMore] = useState(false);

  const changed = useCallback(async () => {
    setSure(false);
    setMore(false);
    await qc.invalidateQueries({ queryKey: aliasListKey(address) });
    await refetch();
    await qc.invalidateQueries({ queryKey: ["wallet-balances"] });
  }, [qc, address, refetch]);

  const check = async () => {
    if (!stored) return;
    setChecking(true);
    setCheckProblem(null);
    try {
      quantumKeys.remember(stored.address, await passkey.learnQuantumKey(stored, quantumPasskeyProvider()));
    } catch (e) {
      setCheckProblem(e instanceof passkey.PasskeyError ? e.message : passkey.describePasskeyError(e, "check").message);
    } finally {
      setChecking(false);
    }
  };

  const header = (
    <div className="relative flex h-11 items-center justify-center">
      <Link href="/settings" aria-label="Back to profile" className="absolute left-0 grid h-11 w-11 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink">
        <svg className="h-5 w-5" {...icon} strokeWidth={2.2}>
          <path d="M19 12H5M11 18l-6-6 6-6" />
        </svg>
      </Link>
      <h1 className="text-[17px] font-bold">Quantum-safe signing</h1>
    </div>
  );

  if (!mounted) return <AppShell bare>{null}</AppShell>;
  if (!stored || !address || !walletClient) {
    return (
      <AppShell bare>
        <div className="mx-auto max-w-xl space-y-4 pb-4">
          {header}
          <div className={card}>
            <p className="mb-4 text-sm text-ink-soft">Open your wallet first.</p>
            <PasskeySignIn />
          </div>
        </div>
      </AppShell>
    );
  }

  const steps = list && key ? passkey.quantumStepsLeft(list, key.hybridAddress) : [];
  const next = steps[0];
  const state = status === "on" ? "On" : status === "both" ? "On, old key still works" : "Off";

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-4 pb-4">
        {header}

        <div className={`reef-rise ${card}`}>
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-surface-muted">
              <svg className="h-5 w-5" {...icon}>
                <path d="M12 3l7 3v5.5c0 4.2-2.9 7.9-7 9.5-4.1-1.6-7-5.3-7-9.5V6l7-3z" />
                <path d="M9 12l2.2 2.2L15 10.4" />
              </svg>
            </span>
            <div>
              <p className={eyebrow}>Preview</p>
              <p className="text-[20px] font-black leading-tight tracking-tight">{loading ? "Checking…" : state}</p>
            </div>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">
            Your passkey signs with a kind of key that a large enough quantum computer could one day break. This adds a second, quantum-safe key that signs every
            transaction together with it. The second key is made by your passkey each time you approve, so there is nothing new to store or write down, and it is
            still one prompt.
          </p>
          <div className="mt-3">
            <Fact label="Wallet">
              <span className="font-mono">{short(address)}</span>
            </Fact>
            <Fact label="Network">{walletConfig?.network === "testnet" ? "Sui testnet" : "Sui"}</Fact>
            {key ? (
              <Fact label="Two-key signer">
                <span className="font-mono">{short(key.hybridAddress)}</span>
              </Fact>
            ) : null}
            {list ? <Fact label="Keys that can sign">{list.aliases.length}</Fact> : null}
          </div>
        </div>

        {/* ---- 1. can this passkey do it? ---- */}
        {!key ? (
          <div className={`reef-rise ${card}`}>
            <p className={eyebrow}>{status === "on" ? "This browser" : "Step 1"}</p>
            <p className="mt-1 text-[17px] font-bold">Check your passkey</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              {status === "on"
                ? "This wallet already signs with two keys. Check the passkey once here so this browser knows its second key."
                : "Not every passkey can make a second key. This asks yours once. It moves nothing and changes nothing."}
            </p>
            {checkProblem ? (
              <p role="alert" className="mt-3 rounded-2xl border border-[color:var(--glass-border)] bg-surface-muted px-4 py-3 text-sm leading-relaxed">
                {checkProblem}
              </p>
            ) : null}
            <Button size="lg" className="mt-4 w-full" disabled={checking} onClick={check}>
              {checking ? "Waiting for your passkey…" : "Check for a second key"}
            </Button>
          </div>
        ) : null}

        {/* ---- 2. switch it on ---- */}
        {key && status === "off" && list && next ? (
          <div className={`reef-rise ${card}`}>
            <p className={eyebrow}>{`Step ${3 - steps.length} of 2`}</p>
            <p className="mt-1 text-[17px] font-bold">{next === "enable" ? "Let this wallet have more than one key" : "Add the two-key signer"}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              {next === "enable"
                ? "Your passkey can make a second key. First the wallet is told it may have more than one signer. Nothing else changes yet."
                : "This lists the two-key signer on your wallet. From then on ReeF signs with both keys. Your passkey on its own keeps working too, until you choose to retire it."}
            </p>
            <Change
              key={next}
              address={address}
              signs="passkey"
              cta={next === "enable" ? "Continue" : "Turn on"}
              build={() => (next === "enable" ? buildEnableAliasesTx() : buildAddAliasTx(address, key.hybridAddress))}
              onDone={changed}
            />
          </div>
        ) : null}

        {/* ---- 3. on, with the old key still listed ---- */}
        {key && status === "both" ? (
          <>
            <div className={`reef-rise ${card}`}>
              <p className={eyebrow}>Now</p>
              <p className="mt-1 text-[17px] font-bold">Both keys sign everything you do</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                Sending, swapping and the rest work as before, with one prompt. Try a small payment before going further. Your address has not changed.
              </p>
            </div>
            <div className={`reef-rise ${card}`}>
              <p className={eyebrow}>Last step, optional</p>
              <p className="mt-1 text-[17px] font-bold">Retire the passkey-only key</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                Until this is done, the old kind of signature is still accepted, so the wallet is not yet quantum-safe. After it, every transaction needs both
                keys. If your passkey ever stops giving the same second key (for example after moving it to a different password manager), the wallet could not be
                opened. You can bring the old key back at any time while both keys still work.
              </p>
              <label className="mt-3 flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1 h-4 w-4" checked={sure} onChange={(e) => setSure(e.target.checked)} />
                <span>I have made a payment with both keys and it went through.</span>
              </label>
              {sure ? <Change address={address} signs="hybrid" danger cta="Retire the old key" build={() => buildRemoveAliasTx(address, address)} onDone={changed} /> : null}
            </div>
            <div className={`reef-rise ${card}`}>
              <button type="button" className="flex w-full items-center justify-between text-left text-sm font-bold" aria-expanded={more} onClick={() => setMore((v) => !v)}>
                Turn it off
                <svg className={`h-4 w-4 transition-transform ${more ? "rotate-180" : ""}`} {...icon}>
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {more ? (
                <>
                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">Takes the two-key signer off your wallet. Your passkey signs alone again, as before.</p>
                  <Change address={address} signs="hybrid" cta="Turn off" build={() => buildRemoveAliasTx(address, key.hybridAddress)} onDone={changed} />
                </>
              ) : null}
            </div>
          </>
        ) : null}

        {/* ---- 4. fully on ---- */}
        {status === "on" ? (
          <>
            <div className={`reef-rise ${card}`}>
              <p className={eyebrow}>Now</p>
              <p className="mt-1 text-[17px] font-bold">Every transaction needs both keys</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                The passkey-only signature is no longer accepted for this wallet. Your address is the same. Keep your passkey in the same password manager.
              </p>
            </div>
            {key ? (
              <div className={`reef-rise ${card}`}>
                <button type="button" className="flex w-full items-center justify-between text-left text-sm font-bold" aria-expanded={more} onClick={() => setMore((v) => !v)}>
                  Bring the old key back
                  <svg className={`h-4 w-4 transition-transform ${more ? "rotate-180" : ""}`} {...icon}>
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                {more ? (
                  <>
                    <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                      Lists the passkey on its own again, so either way of signing is accepted. Do this before moving your passkey to another password manager.
                    </p>
                    <Change address={address} signs="hybrid" cta="Bring it back" build={() => buildAddAliasTx(address, address)} onDone={changed} />
                  </>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}

        <p className="px-2 text-center text-xs leading-relaxed text-ink-faint">
          This is not a backup: both keys come from the one passkey. Sui&apos;s quantum-safe signatures are new and have no published audit yet.
        </p>
      </div>
    </AppShell>
  );
}
