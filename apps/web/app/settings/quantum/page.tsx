"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import type { Transaction } from "@mysten/sui/transactions";
import { buildAddAliasTx, buildEnableAliasesTx, buildRemoveAliasTx, passkey, wallet as walletLib } from "@umbra/core";
import { Big, Fact, GLYPH, Glyph, Job, JobPage, JobSkeleton, JobStuck, Notice, Pill, Wrong } from "@/components/job";
import { SignedOut } from "@/components/signed-out";
import { Bone } from "@/components/skeleton";
import { Button } from "@/components/ui";
import { usePasskeyWallet, walletPasskeyProvider } from "@/lib/passkey-wallet";
import { aliasListKey, quantumKeys, quantumPasskeyProvider, useQuantumStatus } from "@/lib/quantum";
import { TONE } from "@/lib/tones";
import { walletClient } from "@/lib/wallet";
import { walletConfig } from "@/lib/config";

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
    // What went wrong the last time stays up while the next try is made ready.
    setReady(null);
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
        <div role="alert" className="mb-4 text-[15px] font-bold leading-snug text-danger">
          {problem}{" "}
          {/SUI in your wallet/.test(problem) ? (
            <Link href="/wallet/receive" className="underline underline-offset-4">
              Add SUI
            </Link>
          ) : null}
        </div>
      ) : null}
      <Button variant={danger ? "danger" : "primary"} size="lg" className="w-full" disabled={!ready || busy} onClick={go}>
        {busy ? "Waiting for your passkey…" : ready || problem ? cta : "Getting ready…"}
      </Button>
      {problem && !ready ? (
        <Pill
          className="mt-2.5 w-full"
          onClick={() => {
            setProblem(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </Pill>
      ) : (
        <p className="mt-3 text-[14.5px] font-medium leading-snug">{ready ? `Network fee about ${ready.fee} SUI. One passkey prompt.` : "Checking with the network…"}</p>
      )}
    </div>
  );
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

const KEY =
  "M83 35H204a9 9 0 0 1 0 18H196V70a5 5 0 0 1-5 5H179a5 5 0 0 1-5-5V53H162V64a5 5 0 0 1-5 5H145a5 5 0 0 1-5-5V53H83A40 40 0 1 1 83 35ZM44 29a15 15 0 1 0 0 30 15 15 0 1 0 0-30Z";

/** The wallet's keys: the passkey, and the second one, which is an empty place until it signs too. */
const Keys = ({ both, className }: { both: boolean; className: string }) => (
  <svg aria-hidden viewBox="0 0 217 172" className={className}>
    <path d={KEY} fill="currentColor" fillRule="evenodd" />
    <path
      d={KEY}
      transform="translate(0 84)"
      fillRule="evenodd"
      className={`transition-[fill] duration-700 ${both ? "fill-current" : "fill-transparent"}`}
      stroke="currentColor"
      strokeWidth={both ? 0 : 3}
      strokeDasharray="7 6"
      strokeLinecap="round"
    />
  </svg>
);

/** One of the steps to switch it on: done, the one to do now, or still to come. */
function Step({ n, title, state, children }: { n: number; title: string; state: "done" | "now" | "next"; children: ReactNode }) {
  const now = state === "now";
  return (
    <li className={`rounded-[28px] p-4 md:p-5 ${now ? "on-tint" : "bg-surface-muted"}`} style={now ? { background: TONE.quantum } : undefined} aria-current={now ? "step" : undefined}>
      <h2 className="flex items-center gap-3.5 text-[21px] font-black leading-[1.05] tracking-[-0.03em] md:text-[24px]">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-[20px] ${now ? "bg-ink text-on-ink" : "bg-ink/10"}`}>{state === "done" ? <Glyph d={GLYPH.check} width={3.4} /> : n}</span>
        <span className={state === "next" ? "opacity-60" : ""}>{title}</span>
        {state === "done" ? <span className="sr-only">Done</span> : null}
      </h2>
      {now ? children : null}
    </li>
  );
}

/** A thing that is so, or can be done, once the two keys are in use. */
function Panel({ title, tint = false, children }: { title: string; tint?: boolean; children: ReactNode }) {
  return (
    <section className={`rounded-[28px] p-4 md:p-5 ${tint ? "on-tint" : "bg-surface-muted"}`} style={tint ? { background: TONE.quantum } : undefined}>
      <h2 className="text-[23px] font-black leading-[1.02] tracking-[-0.03em] md:text-[27px]">{title}</h2>
      {children}
    </section>
  );
}

/** The same, folded away until it is asked for. */
function Fold({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="rounded-[28px] bg-surface-muted">
      <h2>
        <button type="button" className="flex min-h-[64px] w-full items-center justify-between gap-4 px-4 text-left text-[19px] font-black tracking-[-0.025em] md:px-5" aria-expanded={open} onClick={onToggle}>
          {title}
          <Glyph d="M6 9l6 6 6-6" className={`h-6 w-6 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} width={2.8} />
        </button>
      </h2>
      {open ? <div className="px-4 pb-4 md:px-5 md:pb-5">{children}</div> : null}
    </section>
  );
}

const SAY = "text-[16px] font-medium leading-snug";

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

  if (!mounted) {
    return (
      <JobPage href="/settings">
        <JobSkeleton tone="quantum" title="Quantum-safe" />
      </JobPage>
    );
  }
  if (!stored || !address || !walletClient) {
    return (
      <SignedOut tone="quantum" title="Quantum-safe signing" words={["Quantum-", "safe"]}>
        Open your wallet to give it a second key.
      </SignedOut>
    );
  }
  if (!loading && !list) {
    return (
      <JobPage href="/settings">
        <JobStuck tone="quantum" title="Quantum-safe" onRetry={() => void refetch()} body="Nothing was changed. Check your connection and try again.">
          Couldn&apos;t read this wallet&apos;s keys.
        </JobStuck>
      </JobPage>
    );
  }

  const steps = list && key ? passkey.quantumStepsLeft(list, key.hybridAddress) : [];
  const next = steps[0];
  const on = status !== "off";
  /** which of the three steps to switch it on comes next */
  const at = !key ? 1 : next === "enable" ? 2 : 3;
  const stateOf = (n: number) => (n < at ? "done" : n === at ? "now" : "next");

  const ask = (
    <>
      {checkProblem ? (
        <div className="mt-3">
          <Wrong>{checkProblem}</Wrong>
        </div>
      ) : null}
      <Button size="lg" className="mt-4 w-full" disabled={checking} onClick={check}>
        {checking ? "Waiting for your passkey…" : "Check for a second key"}
      </Button>
    </>
  );

  return (
    <JobPage href="/settings">
      <Job
        tone="quantum"
        title="Quantum-safe"
        right={<span className="rounded-full bg-black/10 px-3 py-1.5 text-[13px] font-bold">Preview</span>}
        step="quantum"
        top={
          <>
            <Keys both={on} className="h-auto w-[54%] max-w-[330px] @3xl:w-[62%]" />
            <div className="mt-5 @3xl:mt-8" aria-live="polite">
              {loading ? <Bone className="h-[130px] w-[62%] rounded-[34px] @3xl:h-[210px]" /> : <Big text={on ? "On" : "Off"} max={300} />}
            </div>
            <p className="mt-3 max-w-[520px] text-[19px] font-bold leading-[1.2] tracking-[-0.015em] md:text-[24px]">
              {loading ? "Reading this wallet's keys…" : status === "on" ? "Every transaction needs both keys." : status === "both" ? "Both keys sign. The old key still works on its own." : "Your passkey signs alone."}
            </p>
          </>
        }
      >
        <p className="text-[18px] font-bold leading-[1.3] tracking-[-0.01em]">Your passkey signs with a kind of key that a large enough quantum computer could one day break.</p>
        <p className="mt-2 text-[16px] leading-snug text-ink-soft">
          This adds a second, quantum-safe key that signs every transaction together with it. The second key is made by your passkey each time you approve, so there is nothing new to store or write down, and it is
          still one prompt.
        </p>

        <div className="mt-6 space-y-2.5">
          {/* ---- 1. can this passkey do it?  2, 3. switch it on ---- */}
          {status === "off" && !loading ? (
            <ol className="space-y-2.5">
              <Step n={1} title="Check your passkey" state={stateOf(1)}>
                <p className={`mt-3 ${SAY}`}>Not every passkey can make a second key. This asks yours once. It moves nothing and changes nothing.</p>
                {ask}
              </Step>
              <Step n={2} title="Let this wallet have more than one key" state={stateOf(2)}>
                <p className={`mt-3 ${SAY}`}>Your passkey can make a second key. First the wallet is told it may have more than one signer. Nothing else changes yet.</p>
                <Change key="enable" address={address} signs="passkey" cta="Continue" build={() => buildEnableAliasesTx()} onDone={changed} />
              </Step>
              <Step n={3} title="Add the two-key signer" state={stateOf(3)}>
                <p className={`mt-3 ${SAY}`}>
                  This lists the two-key signer on your wallet. From then on ReeF signs with both keys. Your passkey on its own keeps working too, until you choose to retire it.
                </p>
                {key ? <Change key="add" address={address} signs="passkey" cta="Turn on" build={() => buildAddAliasTx(address, key.hybridAddress)} onDone={changed} /> : null}
              </Step>
            </ol>
          ) : null}

          {/* ---- on, in a browser that has never asked this passkey ---- */}
          {!key && status === "on" ? (
            <Panel tint title="Check your passkey">
              <p className={`mt-3 ${SAY}`}>This wallet already signs with two keys. Check the passkey once here so this browser knows its second key.</p>
              {ask}
            </Panel>
          ) : null}

          {/* ---- on, with the old key still listed ---- */}
          {key && status === "both" ? (
            <>
              <Panel tint title="Both keys sign everything you do">
                <p className={`mt-3 ${SAY}`}>Sending, swapping and the rest work as before, with one prompt. Try a small payment before going further. Your address has not changed.</p>
              </Panel>
              <Panel title="Last step, if you want it: retire the old key">
                <p className="mt-3 text-[16px] leading-snug text-ink-soft">
                  Until this is done, the old kind of signature is still accepted, so the wallet is not yet quantum-safe. After it, every transaction needs both keys. If your passkey ever stops giving the same
                  second key (for example after moving it to a different password manager), the wallet could not be opened. You can bring the old key back at any time while both keys still work.
                </p>
                <label className="mt-4 flex cursor-pointer items-start gap-3.5 rounded-[20px] bg-[color:var(--field)] p-4 text-[16px] font-bold leading-snug">
                  <input type="checkbox" className="mt-px h-6 w-6 shrink-0 accent-[color:var(--ink)]" checked={sure} onChange={(e) => setSure(e.target.checked)} />
                  <span>I have made a payment with both keys and it went through.</span>
                </label>
                {sure ? <Change address={address} signs="hybrid" danger cta="Retire the old key" build={() => buildRemoveAliasTx(address, address)} onDone={changed} /> : null}
              </Panel>
              <Fold title="Turn it off" open={more} onToggle={() => setMore((v) => !v)}>
                <p className="text-[16px] leading-snug text-ink-soft">Takes the two-key signer off your wallet. Your passkey signs alone again, as before.</p>
                <Change address={address} signs="hybrid" cta="Turn off" build={() => buildRemoveAliasTx(address, key.hybridAddress)} onDone={changed} />
              </Fold>
            </>
          ) : null}

          {/* ---- fully on ---- */}
          {status === "on" ? (
            <>
              <Panel tint={Boolean(key)} title="Every transaction needs both keys">
                <p className={`mt-3 ${SAY}`}>The passkey-only signature is no longer accepted for this wallet. Your address is the same. Keep your passkey in the same password manager.</p>
              </Panel>
              {key ? (
                <Fold title="Bring the old key back" open={more} onToggle={() => setMore((v) => !v)}>
                  <p className="text-[16px] leading-snug text-ink-soft">Lists the passkey on its own again, so either way of signing is accepted. Do this before moving your passkey to another password manager.</p>
                  <Change address={address} signs="hybrid" cta="Bring it back" build={() => buildAddAliasTx(address, address)} onDone={changed} />
                </Fold>
              ) : null}
            </>
          ) : null}
        </div>

        <dl className="mt-5 px-1">
          <Fact label="Wallet">
            <span className="font-mono text-[15px]">{short(address)}</span>
          </Fact>
          <Fact label="Network">{walletConfig?.network === "testnet" ? "Sui testnet" : "Sui"}</Fact>
          {key ? (
            <Fact label="Two-key signer">
              <span className="font-mono text-[15px]">{short(key.hybridAddress)}</span>
            </Fact>
          ) : null}
          {list ? <Fact label="Keys that can sign">{list.aliases.length}</Fact> : null}
        </dl>
        <div className="mt-4">
          <Notice>
            This is not a backup: both keys come from the one passkey. <span className="font-medium">Sui&apos;s quantum-safe signatures are new and have no published audit yet.</span>
          </Notice>
        </div>
      </Job>
    </JobPage>
  );
}
