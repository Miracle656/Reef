"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { cashout, onramp, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { activeOnrampOrder, OnrampApiError, OnrampLockedError, useOnrampApi, useOnrampInfo, type OnrampInfo } from "@/lib/onramp";
import { TONE } from "@/lib/tones";
import { sendErrorMessage, useWalletOwner } from "@/lib/wallet";
import { BankBadge } from "./bank-picker";
import { CoinIcon } from "./coin-icon";
import { CopyPill } from "./copy-button";
import { Big, BigInput, BigTick, Fact, GoLink, Job, JobEnd, JobPage, JobSkeleton, JobStuck, Name, Notice, Numbered, Pill, Wrong, bigNaira } from "./job";
import { Door } from "./signed-out";
import { Button, Input, Spinner } from "./ui";
import { noteJustNow } from "./wallet-done";

const TITLE = "Add money";
/** A sentence as large as a number. */
const SAID = "font-black leading-none tracking-[-0.03em] [text-wrap:balance]";

type LiveInfo = Extract<OnrampInfo, { available: true }>;
type Order = onramp.OnrampOrderView;
type Step =
  | { name: "amount" }
  /** the provider needs to know who is paying: name, email, phone */
  | { name: "details" }
  /** and to check their NIN, once */
  | { name: "check" }
  /** they are checked, and the order that comes after it didn't start */
  | { name: "confirmed" }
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
    if (!walletConfig) router.replace("/wallet");
  }, [router]);
  const info = useOnrampInfo(address);
  // Switched off while somebody is paying: the bank details they were given stay in front of them.
  const live = useRef<LiveInfo | null>(null);
  if (info.data?.available) live.current = info.data;
  const keep = mounted && viewOnly ? window.location.search : "";

  if (mounted && walletConfig && !address) return <Door to="add" />;
  return (
    <JobPage href={`/wallet${keep}`}>
      {!mounted || !walletConfig || !address || info.isLoading ? (
        <JobSkeleton tone="add" title={TITLE} />
      ) : !live.current ? (
        <JobStuck
          tone="add"
          title={TITLE}
          body={`${(info.data && !info.data.available && info.data.reason) || "Try again later."} Until then, anyone can pay you in dollars at your address.`}
          action={<GoLink href={`/wallet/receive${keep}`}>Show my address</GoLink>}
        >
          Adding money by bank transfer isn&apos;t available yet
        </JobStuck>
      ) : (
        <AddMoney address={address} info={live.current} viewOnly={viewOnly} onHome={() => router.push(`/wallet${keep}`)} />
      )}
    </JobPage>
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
  const pending = useRef<{ id: string; amount: string } | null>(null);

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
  const estimate = cents !== null && cents > 0n && cents <= max && info.rate ? cashout.fromHundredths(cashout.koboForCents(cents, info.rate)) : null;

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
    const wanted = cashout.fromHundredths(cents!);
    // Another amount is another request.
    if (pending.current?.amount !== wanted) pending.current = { id: crypto.randomUUID(), amount: wanted };
    const r = await api(address, { action: "create", orderId: pending.current.id, amount: wanted });
    pending.current = null;
    activeOnrampOrder.set(address, r.order.id);
    setNowMs(Date.now());
    // A retry can bring back an order that is over by now: nobody should be shown where to pay that one.
    setStep(r.order.status === "awaiting_payment" ? { name: "pay", order: r.order } : { name: "status", order: r.order });
  }

  /**
   * The order, right after the identity part. That part is over for good by then. If the order doesn't start,
   * say both on a page of their own: under an emptied NIN field it reads as if the NIN had been refused.
   */
  async function orderAfterCheck() {
    try {
      await makeOrder();
    } catch (e) {
      setStep({ name: "confirmed" });
      throw e;
    }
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
      if (r.customer === "verified") return orderAfterCheck();
      setStep({ name: "check" });
    });

  const check = () =>
    run(async () => {
      await api(address, { action: "kyc", nin });
      // It is passed on and kept nowhere, this field included.
      setNin("");
      await orderAfterCheck();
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

  const set = (v: string) => {
    setAmount(v);
    setError(null);
  };

  const again = () => {
    setAmount("");
    setError(null);
    setResumable(null);
    setStep({ name: "amount" });
  };

  /** A step back, with what was typed still there, all but the NIN. */
  const back = () => {
    setError(null);
    setNin("");
    setStep({ name: "amount" });
  };

  const rehearsal = info.mode === "mock" ? <Notice>Rehearsal: these bank details are made up. Don&apos;t send money to them.</Notice> : null;

  // ---- status ----
  if (step.name === "status") {
    const o = step.order;
    const text = STATUS_TEXT[o.status];
    const done = o.status === "delivered";
    const over = onramp.isOnrampTerminal(o.status);
    return (
      <Job
        tone="add"
        title={TITLE}
        step={`status-${o.id}`}
        top={
          <div className="my-auto grid gap-8 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] @3xl:items-center @3xl:gap-14">
            <div aria-live="polite">
              {done ? <BigTick className="mb-6 h-24 w-24 @3xl:h-[168px] @3xl:w-[168px]" /> : over ? null : <OnItsWay bank={o.bankName} arrived={o.status === "processing"} />}
              <h2 className={`${SAID} text-[44px] @3xl:text-[76px]`}>{done ? `${usd(o)} added` : text.title}</h2>
              <p className="mt-3 max-w-[520px] text-[17px] font-medium leading-snug">{text.body}</p>
            </div>
            <div>
              {rehearsal}
              <dl className={rehearsal ? "mt-2" : ""}>
                <Fact label="You transfer">{formatNgn(o.amountNgn)}</Fact>
                <Fact label="You get">{usd(o)} USDC</Fact>
                {over ? null : (
                  <Fact label="To" note={o.bankName}>
                    <span className="font-mono">{o.accountNumber}</span>
                  </Fact>
                )}
              </dl>
              <div className="mt-5 space-y-3">
                {paused ? (
                  <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={() => run(async () => void (await api(address, { action: "get", orderId: o.id }).then((r) => (setPaused(false), setStep({ name: "status", order: r.order })))))}>
                    Confirm it&apos;s you to keep following this
                  </Button>
                ) : null}
                {error ? <Wrong>{error}</Wrong> : null}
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
                  <Button size="lg" variant="outline" className="w-full" onClick={() => setStep({ name: "pay", order: o })}>
                    Show the bank details again
                  </Button>
                ) : over ? (
                  <Button size="lg" variant="outline" className="w-full" onClick={again}>
                    Add more
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        }
      />
    );
  }

  // ---- the bank details ----
  if (step.name === "pay") {
    const o = step.order;
    const left = o.expiresAtMs - nowMs;
    const late = left <= 0;
    const share = Math.max(0, Math.min(1, left / Math.max(1, o.expiresAtMs - o.createdAtMs)));
    const giveUp = () => (activeOnrampOrder.set(address, null), again());
    return (
      <Job
        tone="add"
        title={TITLE}
        step="pay"
        top={
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[17px] font-bold">Transfer exactly</p>
              <CopyPill value={o.amountNgn} label="Copy the amount" />
            </div>
            <Big {...bigNaira(o.amountNgn)} max={190} className="mt-2" />
            <p className="mt-3 text-[17px] font-medium leading-snug">
              from your banking app, and <b className="font-black">{usd(o)} USDC</b> lands in this wallet.
            </p>
            {/* the time that is left, running out */}
            <div role="timer" className={`relative mt-5 h-12 overflow-hidden rounded-full ${late || left < 120_000 ? "bg-[#86150b] text-[#f6f5f1]" : "bg-black/10"}`}>
              {late ? null : <span aria-hidden className="absolute inset-y-0 left-0 bg-black/15 transition-[width] duration-1000 ease-linear motion-reduce:transition-none" style={{ width: `${(share * 100).toFixed(1)}%` }} />}
              <span className="relative flex h-full items-center px-5 text-[16px] font-black tabular-nums">{late ? "Time ran out" : `Pay within ${clock(left)}`}</span>
            </div>
          </>
        }
      >
        <Name>To this account</Name>
        <div className="rounded-[24px] bg-[color:var(--field)] p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 text-[clamp(26px,8.6vw,38px)] font-black leading-none tracking-[-0.02em]">{o.accountNumber}</p>
            <CopyPill value={o.accountNumber} label="Copy the account number" />
          </div>
          <div className="mt-4 flex items-center gap-3">
            <Bank name={o.bankName} size={44} />
            <div className="min-w-0">
              <p className="break-words text-[17px] font-black leading-tight tracking-[-0.02em]">{o.accountName}</p>
              <p className="mt-0.5 text-[15px] leading-snug text-ink-soft">{o.bankName}</p>
            </div>
          </div>
        </div>
        <p className={`mt-3 text-[15px] leading-snug ${late ? "font-bold text-danger" : "text-ink-soft"}`}>
          {late
            ? "This order has run out of time. Don't pay it now: start a new one."
            : "Send the exact amount, once, before the time runs out. This account is for this order only: don't save it or reuse it."}
        </p>
        <JobEnd>
          {rehearsal}
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={late} onClick={() => setStep({ name: "status", order: o })}>
            I&apos;ve made the transfer
          </Button>
          <Button size="lg" variant="outline" className="w-full" onClick={giveUp}>
            {late ? "Start a new one" : "Cancel, I haven't paid"}
          </Button>
        </JobEnd>
        <dl className="mt-4">
          <Fact label="Rate">{formatNgn(Number(o.rate).toFixed(2))} per $1</Fact>
          {Number(o.feeNgn) > 0 ? <Fact label="Fee, included">{formatNgn(o.feeNgn)}</Fact> : null}
        </dl>
      </Job>
    );
  }

  // ---- your details (first time only) ----
  if (step.name === "details") {
    const ready = firstName.trim().length >= 2 && lastName.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(email.trim()) && onramp.tidyPhone(phone) !== null;
    return (
      <Job
        tone="add"
        title={TITLE}
        step="details"
        onBack={busy ? undefined : back}
        right={<Once step={1} />}
        top={
          <>
            <h2 className={`${SAID} text-[56px] md:text-[88px]`}>Who is paying?</h2>
            <p className="mt-3 max-w-[520px] text-[17px] font-medium leading-snug">Our payment partner has to know who a bank transfer comes from. ReeF passes these on and doesn&apos;t keep them.</p>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="block min-w-0">
            <Name>First name</Name>
            <Input autoComplete="given-name" value={firstName} maxLength={60} onChange={(e) => (setFirstName(e.target.value), setError(null))} />
          </label>
          <label className="block min-w-0">
            <Name>Last name</Name>
            <Input autoComplete="family-name" value={lastName} maxLength={60} onChange={(e) => (setLastName(e.target.value), setError(null))} />
          </label>
        </div>
        <p className="mt-2.5 text-[15px] leading-snug text-ink-soft">Use the names on your NIN, as the next step checks it.</p>
        <label className="mt-5 block">
          <Name>Email</Name>
          <Input type="email" autoComplete="email" autoCapitalize="off" placeholder="you@example.com" value={email} maxLength={120} onChange={(e) => (setEmail(e.target.value), setError(null))} />
        </label>
        <label className="mt-5 block">
          <Name>Phone number</Name>
          <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" value={phone} maxLength={20} onChange={(e) => (setPhone(e.target.value), setError(null))} />
        </label>
        <JobEnd>
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={busy || viewOnly || !ready} onClick={saveDetails}>
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "Saving…" : "Continue"}
          </Button>
          <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={back}>
            Back
          </Button>
        </JobEnd>
      </Job>
    );
  }

  // ---- the identity check (first time only) ----
  if (step.name === "check") {
    return (
      <Job
        tone="add"
        title={TITLE}
        step="check"
        onBack={busy ? undefined : back}
        right={<Once step={2} />}
        top={
          <>
            <h2 className={`${SAID} text-[56px] md:text-[88px]`}>Confirm it&apos;s you</h2>
            <p className="mt-3 max-w-[520px] text-[17px] font-medium leading-snug">
              Enter your National Identification Number (NIN). Our payment partner checks it once, as the rules for bank transfers require. ReeF doesn&apos;t store it.
            </p>
          </>
        }
      >
        <label className="block">
          <Name aside="11 digits">NIN</Name>
          <Input
            inputMode="numeric"
            autoComplete="off"
            placeholder="00000000000"
            value={nin}
            maxLength={11}
            onChange={(e) => (setNin(e.target.value.replace(/\D/g, "")), setError(null))}
            className="font-mono text-[22px] font-bold tracking-[0.12em]"
          />
        </label>
        <p className="mt-2.5 text-[15px] leading-snug text-ink-soft">Dial *346# on the phone line linked to your NIN to see it. A NIN works for one account only.</p>
        <JobEnd>
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={busy || viewOnly || !onramp.isNin(nin)} onClick={check}>
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "Checking, up to half a minute…" : "Check and continue"}
          </Button>
          <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={back}>
            Back
          </Button>
        </JobEnd>
      </Job>
    );
  }

  // ---- checked, but no order yet ----
  if (step.name === "confirmed") {
    return (
      <Job
        tone="add"
        title={TITLE}
        step="confirmed"
        onBack={busy ? undefined : back}
        top={
          <>
            <h2 className={`${SAID} text-[56px] md:text-[88px]`}>You&apos;re confirmed</h2>
            <p className="mt-3 max-w-[520px] text-[17px] font-medium leading-snug">That part is done. You won&apos;t be asked for your details or your NIN again.</p>
          </>
        }
      >
        <JobEnd>
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={busy || viewOnly || !amountOk} onClick={() => run(makeOrder)}>
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "One moment…" : "Try again"}
          </Button>
          <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={back}>
            Change the amount
          </Button>
        </JobEnd>
      </Job>
    );
  }

  // ---- the amount ----
  const quick = [10n, 20n, 50n, 100n].map((n) => n * 100n).filter((c) => c >= min && c <= max);
  const wrong = cents !== null && cents > 0n && cents < min ? `The smallest amount is ${dollars(min)}.` : cents !== null && cents > max ? `The most you can add at once is ${dollars(max)}.` : null;
  return (
    <Job
      tone="add"
      title={TITLE}
      step="amount"
      top={
        <>
          <p className="text-[17px] font-bold">You get</p>
          <BigInput label="Dollars to add" prefix="$" max={170} value={amount} onValue={set} />
          <p aria-live="polite" className="mt-3 text-[15px] font-bold">
            {wrong ? <span className="text-danger">{wrong}</span> : `From ${dollars(min)} to ${dollars(max)}, as USDC in this wallet`}
          </p>
          {quick.length ? (
            <div className="mt-3 flex gap-2">
              {quick.map((c) => (
                <Pill key={c.toString()} on={cents === c} aria-pressed={cents === c} onClick={() => set(cashout.fromHundredths(c))} className="min-w-0 flex-1">
                  ${(c / 100n).toString()}
                </Pill>
              ))}
            </div>
          ) : null}
          {info.rate ? (
            <div aria-live="polite">
              <p className="mt-6 text-[17px] font-bold">{estimate ? "You transfer about" : "Today, $1 costs about"}</p>
              <Big {...bigNaira(estimate ?? info.rate.toFixed(2))} max={150} />
              <p className="mt-2 text-[15px] font-medium leading-snug">{estimate ? "Plus a small fee. The exact amount is on the next screen." : "Pay naira by bank transfer. The dollars usually land within minutes."}</p>
            </div>
          ) : null}
        </>
      }
    >
      {rehearsal || resumable ? (
        <div className="mb-6 space-y-3">
          {rehearsal}
          {resumable ? (
            <div className="on-tint flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4" style={{ background: TONE.add }}>
              <div>
                <p className="text-[17px] font-black leading-tight tracking-[-0.015em]">You have a transfer in progress</p>
                <p className="mt-0.5 text-[15px] leading-snug">See its bank details and where it is.</p>
              </div>
              <Button disabled={busy} onClick={resume}>
                {busy ? <Spinner className="border-on-ink" /> : null} Open
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="@max-3xl:order-last @max-3xl:mt-8">
        <Numbered
          tone="add"
          items={[
            ["Say who you are", "The first time, you give your name and NIN. Once only."],
            ["Transfer the naira", "You get a bank account to transfer to, good for that one payment."],
            ["That's it", "The dollars arrive in this wallet by themselves."],
          ]}
        />
      </div>
      <JobEnd className="@max-3xl:mt-0">
        {viewOnly ? <p className="text-[15px] font-bold">Preview only: sign in on the live site to add money.</p> : null}
        {error ? <Wrong>{error}</Wrong> : null}
        <Button size="lg" className="w-full" disabled={busy || viewOnly || !amountOk} onClick={start}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {busy ? "One moment…" : amountOk ? `Add ${dollars(cents!)}` : "Continue"}
        </Button>
      </JobEnd>
    </Job>
  );
}

/** Which of the two first-time steps this is. */
const Once = ({ step }: { step: 1 | 2 }) => <span className="inline-flex h-11 items-center rounded-full bg-black/10 px-4 text-[15px] font-bold">{step} of 2, once only</span>;

/** A bank by its own sign when it is one ReeF knows, or a plain one. */
function Bank({ name, size }: { name: string; size: number }) {
  const is = name.toLowerCase();
  const bank = cashout.BANKS.find((b) => is.includes(b.name.toLowerCase()));
  if (bank) return <BankBadge bank={bank} size={size} />;
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-[#15151a] text-[#f6f5f1]" style={{ width: size, height: size }}>
      <svg className="h-1/2 w-1/2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9.500 12 4l9 5.500H3zM5.500 9.500V17M10 9.500V17M14 9.500V17M18.500 9.500V17M3.500 20h17" />
      </svg>
    </span>
  );
}

/** Naira on its way to being dollars: the bank, the coin, and what is moving between them. */
const OnItsWay = ({ bank, arrived }: { bank: string; arrived: boolean }) => (
  <span aria-hidden className="mb-7 flex w-full max-w-[340px] items-center gap-3">
    <Bank name={bank} size={72} />
    <span className={`way flex-1 ${arrived ? "way-fast" : ""}`} />
    <CoinIcon symbol="USDC" size={72} />
  </span>
);
