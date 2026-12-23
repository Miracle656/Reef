"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { cashout, onramp, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { activeOnrampOrder, OnrampApiError, OnrampLockedError, useOnrampApi, useOnrampInfo, type OnrampInfo } from "@/lib/onramp";
import { sendErrorMessage, useWalletOwner } from "@/lib/wallet";
import { AppShell } from "./app-shell";
import { CopyButton } from "./copy-button";
import { FormSkeleton } from "./skeleton";
import { Button, Card, Input, Spinner } from "./ui";
import { noteJustNow } from "./wallet-done";

type LiveInfo = Extract<OnrampInfo, { available: true }>;
type Order = onramp.OnrampOrderView;
type Step =
  | { name: "amount" }
  /** the provider needs to know who is paying: name, email, phone */
  | { name: "details" }
  /** and to check their NIN, once */
  | { name: "check" }
  /** the bank details are on screen */
  | { name: "pay"; order: Order }
  /** the person says they have paid (or the provider has seen it) */
  | { name: "status"; order: Order };

const POLL_MS = 6_000;
const formatNgn = cashout.formatNgn;
const dollars = (cents: bigint) => `$${cashout.fromHundredths(cents)}`;
const usd = (order: Order) => `$${wallet.formatAmount(BigInt(order.amountStable), 6)}`;
const errorText = (e: unknown) => (e instanceof OnrampApiError ? e.message : sendErrorMessage(e).replace("Nothing was sent.", "").trim());

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <span className="shrink-0 text-sm text-ink-soft">{label}</span>
      <span className="min-w-0 text-right text-sm font-semibold text-ink">{children}</span>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="mt-4 block">
      <span className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink-faint">
        <span>{label}</span>
        {hint ? <span className="normal-case tracking-normal">{hint}</span> : null}
      </span>
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

const STATUS_TEXT: Record<onramp.OnrampStatus, { title: string; body: string }> = {
  awaiting_payment: { title: "Waiting for your transfer", body: "Bank transfers usually land within a few minutes. You can leave this page; the dollars arrive by themselves." },
  processing: { title: "Transfer received", body: "Your naira arrived. The dollars are on their way to this wallet." },
  delivered: { title: "Money added", body: "The dollars are in your wallet." },
  failed: { title: "This didn't go through", body: "If you made the transfer, our payment partner sends it back to your bank account. If it isn't back within a day, contact support." },
  expired: { title: "This order ran out of time", body: "No transfer arrived in time. If you paid after the deadline, our payment partner sends it back to your bank account." },
};

/** /wallet/add: the page, with its back button. */
export function WalletAddMoney() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { address, viewOnly } = useWalletOwner();
  useEffect(() => {
    if (mounted && (!walletConfig || !address)) router.replace("/wallet");
  }, [mounted, address, router]);
  const info = useOnrampInfo(address);
  const keep = mounted && viewOnly ? window.location.search : "";

  let body: React.ReactNode;
  if (!mounted || !walletConfig || !address || info.isLoading) body = <FormSkeleton />;
  else if (!info.data?.available) {
    body = (
      <Card className="p-5">
        <h2 className="text-[20px] font-black leading-tight tracking-tight">Adding money by bank transfer isn&apos;t available yet</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">{info.data?.reason ?? "Try again later."} Until then, anyone can pay you in dollars at your address.</p>
        <Link href={`/wallet/receive${keep}`} className="mt-4 inline-block text-sm font-bold text-accent underline-offset-4 hover:underline">
          Show my address
        </Link>
      </Card>
    );
  } else body = <AddMoney address={address} info={info.data} viewOnly={viewOnly} onHome={() => router.push(`/wallet${keep}`)} />;

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-4 pb-4">
        <div className="relative flex h-11 items-center justify-center">
          <Link href={`/wallet${keep}`} aria-label="Back to wallet" className="absolute left-0 grid h-11 w-11 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
          </Link>
          <h1 className="text-[17px] font-bold">Add money</h1>
        </div>
        <div className="reef-rise">{body}</div>
      </div>
    </AppShell>
  );
}

/**
 * "Add money": naira by bank transfer -> USDC in this wallet.
 * amount -> (first time: your details, then a one-time NIN check) -> bank
 * details to pay -> status. The transfer goes to the payment partner's account
 * for this one order and the dollars come straight to the wallet; ReeF never
 * holds either, and keeps none of the personal details typed here.
 */
function AddMoney({ address, info, viewOnly, onHome }: { address: string; info: LiveInfo; viewOnly: boolean; onHome: () => void }) {
  const api = useOnrampApi();
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>({ name: "amount" });
  const [amount, setAmount] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [nin, setNin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resumable, setResumable] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [paused, setPaused] = useState(false);
  /** one id per distinct request, so a retry after a dropped connection can't make a second order */
  const pendingId = useRef<string | null>(null);

  useEffect(() => setResumable(activeOnrampOrder.get(address)), [address]);

  const min = BigInt(info.minCents);
  const max = BigInt(info.maxCents);
  let cents: bigint | null = null;
  try {
    cents = amount.trim() ? cashout.toHundredths(amount.trim()) : null;
  } catch {
    cents = null;
  }
  const amountOk = cents !== null && cents >= min && cents <= max;
  const estimate = cents !== null && cents > 0n && info.rate ? formatNgn(cashout.fromHundredths(cashout.koboForCents(cents, info.rate))) : null;

  const order = step.name === "pay" || step.name === "status" ? step.order : null;
  const live = order !== null && !onramp.isOnrampTerminal(order.status);

  // The countdown, and following the order while it is open.
  useEffect(() => {
    if (!live) return;
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [live]);
  const orderId = order?.id ?? null;
  useEffect(() => {
    if (!orderId || !live || paused) return;
    const timer = setInterval(async () => {
      try {
        const r = await api(address, { action: "get", orderId }, { quiet: true });
        setStep((s) => (s.name === "pay" || s.name === "status" ? (r.order.status === "awaiting_payment" ? { ...s, order: r.order } : { name: "status", order: r.order }) : s));
      } catch (e) {
        // The half-hour confirmation ran out: a passkey prompt needs a tap, so stop and ask.
        if (e instanceof OnrampLockedError || (e instanceof OnrampApiError && e.status === 401)) setPaused(true);
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [orderId, live, paused, address, api]);

  // Finished: nothing to come back to, and the wallet's numbers have changed.
  const status = order?.status ?? null;
  useEffect(() => {
    if (!status || !onramp.isOnrampTerminal(status)) return;
    activeOnrampOrder.set(address, null);
    if (status === "delivered") {
      void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
      void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
    }
  }, [status, address, qc]);

  async function run(work: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function makeOrder() {
    pendingId.current ??= crypto.randomUUID();
    const r = await api(address, { action: "create", orderId: pendingId.current, amount: cashout.fromHundredths(cents!) });
    pendingId.current = null;
    activeOnrampOrder.set(address, r.order.id);
    setNowMs(Date.now());
    setStep({ name: "pay", order: r.order });
  }

  /** After the amount: go to whatever this wallet still owes the provider, or straight to the bank details. */
  const start = () =>
    run(async () => {
      const me = await api(address, { action: "me" });
      if (me.customer === "none") return setStep({ name: "details" });
      if (me.customer === "unverified") return setStep({ name: "check" });
      await makeOrder();
    });

  const saveDetails = () =>
    run(async () => {
      const tidy = onramp.tidyPhone(phone);
      if (!tidy) throw new OnrampApiError("Enter a Nigerian mobile number, like 0803 123 4567.", "bad_request", 400);
      const r = await api(address, { action: "profile", firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim().toLowerCase(), phone: tidy });
      if (r.customer === "verified") return makeOrder();
      setStep({ name: "check" });
    });

  const check = () =>
    run(async () => {
      await api(address, { action: "kyc", nin });
      // It is passed on and kept nowhere, this field included.
      setNin("");
      await makeOrder();
    });

  const resume = () =>
    run(async () => {
      try {
        const r = await api(address, { action: "get", orderId: resumable! });
        setPaused(false);
        setNowMs(Date.now());
        setStep(r.order.status === "awaiting_payment" ? { name: "pay", order: r.order } : { name: "status", order: r.order });
      } catch (e) {
        if (e instanceof OnrampApiError && e.status === 404) {
          activeOnrampOrder.set(address, null);
          setResumable(null);
        }
        throw e;
      }
    });

  const again = () => {
    setAmount("");
    setError(null);
    setResumable(null);
    setStep({ name: "amount" });
  };

  const rehearsal =
    info.mode === "mock" ? (
      <p className="mb-4 rounded-2xl bg-surface-muted px-3.5 py-2.5 text-[13px] font-semibold text-ink">Rehearsal: these bank details are made up. Don&apos;t send money to them.</p>
    ) : null;

  // ---- status ----
  if (step.name === "status") {
    const o = step.order;
    const text = STATUS_TEXT[o.status];
    const done = o.status === "delivered";
    return (
      <Card className="p-6 text-center">
        {rehearsal}
        {done ? (
          <span className="reef-tick mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#16c784] text-white">
            <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M20 6 9 17l-5-5" pathLength={1} />
            </svg>
          </span>
        ) : onramp.isOnrampTerminal(o.status) ? null : (
          <Spinner className="mx-auto h-8 w-8 text-accent" />
        )}
        <h2 aria-live="polite" className="mt-4 text-[22px] font-black leading-tight tracking-tight">
          {done ? `${usd(o)} added` : text.title}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{text.body}</p>
        <div className="mt-4 divide-y divide-[color:var(--glass-border)] text-left">
          <Row label="You transfer">{formatNgn(o.amountNgn)}</Row>
          <Row label="You get">{usd(o)} USDC</Row>
          {onramp.isOnrampTerminal(o.status) ? null : (
            <Row label="To">
              {o.bankName} · <span className="font-mono">{o.accountNumber}</span>
            </Row>
          )}
        </div>
        {paused ? (
          <Button variant="outline" className="mt-4 w-full" disabled={busy} onClick={() => run(async () => void (await api(address, { action: "get", orderId: o.id }).then((r) => (setPaused(false), setStep({ name: "status", order: r.order })))))}>
            Confirm it&apos;s you to keep following this
          </Button>
        ) : null}
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <div className="mt-5 space-y-2">
          <Button
            size="lg"
            className="w-full"
            onClick={() => {
              if (done) noteJustNow(`Added ${usd(o)} just now`);
              onHome();
            }}
          >
            {done ? "Done" : "Back to wallet"}
          </Button>
          {o.status === "awaiting_payment" ? (
            <button type="button" className="text-sm font-semibold text-ink-soft underline underline-offset-4" onClick={() => setStep({ name: "pay", order: o })}>
              Show the bank details again
            </button>
          ) : onramp.isOnrampTerminal(o.status) ? (
            <button type="button" className="text-sm font-semibold text-accent underline-offset-4 hover:underline" onClick={again}>
              Add more
            </button>
          ) : null}
        </div>
      </Card>
    );
  }

  // ---- the bank details ----
  if (step.name === "pay") {
    const o = step.order;
    const left = o.expiresAtMs - nowMs;
    const late = left <= 0;
    return (
      <Card className="p-5">
        {rehearsal}
        <p className="text-center font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Transfer exactly</p>
        <p className="mt-1 flex items-center justify-center gap-2 text-[38px] font-black leading-none tracking-tight">
          {formatNgn(o.amountNgn)}
          <CopyButton value={o.amountNgn} />
        </p>
        <p className="mt-2 text-center text-sm text-ink-soft">
          from your banking app, and <b className="text-ink">{usd(o)} USDC</b> lands in this wallet.
        </p>

        <div className="mt-4 rounded-2xl bg-surface-muted px-4 py-1">
          <div className="divide-y divide-[color:var(--glass-border)]">
            <Row label="Bank">{o.bankName}</Row>
            <Row label="Account number">
              <span className="inline-flex items-center gap-2">
                <span className="font-mono text-[17px] tracking-wide">{o.accountNumber}</span>
                <CopyButton value={o.accountNumber} />
              </span>
            </Row>
            <Row label="Account name">{o.accountName}</Row>
          </div>
        </div>

        <div className="mt-3 divide-y divide-[color:var(--glass-border)]">
          <Row label="Rate">$1 = {formatNgn(Number(o.rate).toFixed(2))}</Row>
          {Number(o.feeNgn) > 0 ? <Row label="Fee, included">{formatNgn(o.feeNgn)}</Row> : null}
          <Row label={late ? "Time left" : "Pay within"}>
            <span className={late || left < 120_000 ? "text-danger" : ""}>{late ? "Ran out" : clock(left)}</span>
          </Row>
        </div>

        <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
          {late
            ? "This order has run out of time. Don't pay it now: start a new one."
            : "Send the exact amount, once, before the time runs out. This account is for this order only: don't save it or reuse it."}
        </p>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <Button size="lg" className="mt-4 w-full" disabled={late} onClick={() => setStep({ name: "status", order: o })}>
          I&apos;ve made the transfer
        </Button>
        <button type="button" className="mt-3 block w-full text-center text-sm font-semibold text-ink-soft underline underline-offset-4" onClick={() => (activeOnrampOrder.set(address, null), again())}>
          {late ? "Start a new one" : "Cancel, I haven't paid"}
        </button>
      </Card>
    );
  }

  // ---- your details (first time only) ----
  if (step.name === "details") {
    const ready = firstName.trim().length >= 2 && lastName.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(email.trim()) && onramp.tidyPhone(phone) !== null;
    return (
      <Card className="p-5">
        <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Step 1 of 2 · once only</p>
        <h2 className="mt-1.5 text-[22px] font-black leading-tight tracking-tight">Who is paying?</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">Our payment partner has to know who a bank transfer comes from. ReeF passes these on and doesn&apos;t keep them.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <Input autoComplete="given-name" value={firstName} maxLength={60} onChange={(e) => (setFirstName(e.target.value), setError(null))} />
          </Field>
          <Field label="Last name">
            <Input autoComplete="family-name" value={lastName} maxLength={60} onChange={(e) => (setLastName(e.target.value), setError(null))} />
          </Field>
        </div>
        <Field label="Email">
          <Input type="email" autoComplete="email" autoCapitalize="off" placeholder="you@example.com" value={email} maxLength={120} onChange={(e) => (setEmail(e.target.value), setError(null))} />
        </Field>
        <Field label="Phone number">
          <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" value={phone} maxLength={20} onChange={(e) => (setPhone(e.target.value), setError(null))} />
        </Field>
        <p className="mt-3 text-[13px] text-ink-soft">Use the names on your NIN, as the next step checks it.</p>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <Button size="lg" className="mt-4 w-full" disabled={busy || viewOnly || !ready} onClick={saveDetails}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {busy ? "Saving…" : "Continue"}
        </Button>
        <button type="button" className="mt-3 block w-full text-center text-sm font-semibold text-ink-soft underline underline-offset-4" disabled={busy} onClick={again}>
          Back
        </button>
      </Card>
    );
  }

  // ---- the identity check (first time only) ----
  if (step.name === "check") {
    return (
      <Card className="p-5">
        <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Step 2 of 2 · once only</p>
        <h2 className="mt-1.5 text-[22px] font-black leading-tight tracking-tight">Confirm it&apos;s you</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
          Enter your National Identification Number (NIN). Our payment partner checks it once, as the rules for bank transfers require. ReeF doesn&apos;t store it.
        </p>
        <Field label="NIN" hint="11 digits">
          <Input
            inputMode="numeric"
            autoComplete="off"
            placeholder="00000000000"
            value={nin}
            maxLength={11}
            onChange={(e) => (setNin(e.target.value.replace(/\D/g, "")), setError(null))}
            className="font-mono tracking-widest"
          />
        </Field>
        <p className="mt-3 text-[13px] text-ink-soft">Dial *346# on the phone line linked to your NIN to see it. A NIN works for one account only.</p>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <Button size="lg" className="mt-4 w-full" disabled={busy || viewOnly || !onramp.isNin(nin)} onClick={check}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {busy ? "Checking, this can take half a minute…" : "Check and continue"}
        </Button>
        <button type="button" className="mt-3 block w-full text-center text-sm font-semibold text-ink-soft underline underline-offset-4" disabled={busy} onClick={again}>
          Back
        </button>
      </Card>
    );
  }

  // ---- the amount ----
  const quick = [10n, 20n, 50n, 100n].map((n) => n * 100n).filter((c) => c >= min && c <= max);
  return (
    <Card className="p-5">
      {rehearsal}
      <h2 className="text-[22px] font-black leading-tight tracking-tight">Add money from your bank</h2>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">Pay naira by bank transfer and get dollars (USDC) in this wallet, usually within minutes.</p>

      {resumable ? (
        <button type="button" disabled={busy} onClick={resume} className="mt-4 flex w-full items-center justify-between gap-3 rounded-2xl border border-[color:var(--glass-border)] bg-surface-muted px-4 py-3 text-left">
          <span>
            <span className="block text-sm font-bold text-ink">You have a transfer in progress</span>
            <span className="block text-[13px] text-ink-soft">See its bank details and where it is.</span>
          </span>
          {busy ? <Spinner /> : <span className="text-sm font-bold text-accent">Open</span>}
        </button>
      ) : null}

      <Field label="Dollars to add" hint={`${dollars(min)} to ${dollars(max)}`}>
        <span className="relative block">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[22px] font-black text-ink-soft">$</span>
          <Input inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} onChange={(e) => (setAmount(e.target.value), setError(null))} className="h-14 pl-9 font-mono text-[22px] font-bold" />
        </span>
      </Field>
      {quick.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {quick.map((c) => {
            const on = cents === c;
            return (
              <button
                key={c.toString()}
                type="button"
                aria-pressed={on}
                onClick={() => (setAmount(cashout.fromHundredths(c)), setError(null))}
                className={`rounded-full px-3.5 py-1.5 text-[13px] font-bold transition-[background-color,color,transform] active:scale-95 ${on ? "bg-ink text-on-ink" : "bg-surface-muted text-ink"}`}
              >
                ${(c / 100n).toString()}
              </button>
            );
          })}
        </div>
      ) : null}

      <p className="mt-3 min-h-5 text-sm text-ink-soft">
        {cents !== null && cents > 0n && cents < min
          ? `The smallest amount is ${dollars(min)}.`
          : cents !== null && cents > max
            ? `The most you can add at once is ${dollars(max)}.`
            : estimate
              ? `About ${estimate} to transfer, plus a small fee. The exact amount is on the next screen.`
              : info.rate
                ? `Today: $1 costs about ${formatNgn(info.rate.toFixed(2))}.`
                : ""}
      </p>

      {viewOnly ? <p className="mt-3 text-sm font-medium text-ink-soft">Preview only: sign in on the live site to add money.</p> : null}
      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
      <Button size="lg" className="mt-4 w-full" disabled={busy || viewOnly || !amountOk} onClick={start}>
        {busy ? <Spinner className="border-on-ink" /> : null}
        {busy ? "One moment…" : amountOk ? `Add ${dollars(cents!)}` : "Continue"}
      </Button>
      <ol className="mt-5 space-y-2 text-[13px] leading-snug text-ink-soft">
        <li>1. The first time, you give your name and NIN. Once only.</li>
        <li>2. You get a bank account to transfer to, good for that one payment.</li>
        <li>3. The dollars arrive in this wallet by themselves.</li>
      </ol>
    </Card>
  );
}
