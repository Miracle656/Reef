"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeStructTag } from "@mysten/sui/utils";
import { cashout, wallet } from "@umbra/core";
import { activeOrder, CashoutApiError, CashoutLockedError, formatNgn, useCashoutApi, type CashoutInfo } from "@/lib/cashout";
import { TONE } from "@/lib/tones";
import { isPromptFailure, sendErrorMessage, useWalletSend, type PreparedSend } from "@/lib/wallet";
import { coinInLink } from "@/lib/wallet-nav";
import { toast } from "./toaster";
import { BankBadge, BankPicker } from "./bank-picker";
import { CashoutReceipt } from "./cashout-receipt";
import { CoinIcon } from "./coin-icon";
import { Big, BigInput, BigTick, Choice, Fact, GLYPH, Glyph, Job, JobEnd, JobStuck, Name, Notice, Pill, Wrong, bigNaira } from "./job";
import { Bone } from "./skeleton";
import { Button, Input, Spinner } from "./ui";

type LiveInfo = Extract<CashoutInfo, { available: true }>;
type Order = cashout.CashoutOrderView;

type Step =
  | { name: "form" }
  /** the order exists and its rate is locked; nothing has been sent yet */
  | { name: "review"; order: Order }
  /** the dollars were sent (or the order is being followed after a reload) */
  | { name: "status"; order: Order };

/** Stop offering "send" this close to the deadline: a transfer that lands late isn't paid out. */
const SAFETY_MARGIN_MS = 45_000;
const POLL_MS = 5_000;

const errorText = (e: unknown) => (e instanceof CashoutApiError ? e.message : sendErrorMessage(e));
const dollars = (cents: bigint) => `$${cashout.fromHundredths(cents)}`;
const STRANDS = "That would leave less than $0.01 in your wallet, which the network doesn't allow. Change it by a cent.";
/** What the server says now. The transfer this browser made is remembered: the note about it may not have got there. */
const newer = (was: Order, now: Order): Order => ({ ...now, depositDigest: now.depositDigest ?? was.depositDigest });

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
}

const STATUS_TEXT: Record<cashout.CashoutStatus, { title: string; body: string }> = {
  awaiting_deposit: { title: "Waiting for your dollars to arrive", body: "This usually takes under a minute." },
  processing: { title: "Paying your bank", body: "Your dollars arrived. The naira is on its way to your account." },
  paid: { title: "Paid", body: "The naira has been sent to your bank account." },
  failed: { title: "The bank payout failed", body: "The payout provider returns your dollars to this wallet. If they aren't back within an hour, contact support." },
  expired: { title: "This cash-out ran out of time", body: "No dollars arrived within 10 minutes, so nothing was paid." },
};

/**
 * "Cash out": dollars in this wallet -> naira in a Nigerian bank account.
 * form -> review (rate locked, 10 minutes to send) -> status.
 * The dollars go straight from the wallet to the payout provider's one-time
 * address; ReeF never holds them.
 */
export function WalletCashout({
  address,
  config,
  balances,
  info,
  viewOnly,
  onSwap,
}: {
  address: string;
  config: wallet.WalletConfig;
  balances: wallet.WalletBalance[];
  info: LiveInfo;
  viewOnly: boolean;
  /** open the swap screen, when the wallet holds SUI it could turn into dollars first */
  onSwap?: () => void;
}) {
  const api = useCashoutApi();
  const { prepare, send, canSign } = useWalletSend();

  // Only the coins the provider takes, e.g. not SUI.
  const sellable = balances.filter((b) => {
    const c = cashout.cashoutCoinFor(b.coin.symbol);
    return c !== null && info.coins.includes(c);
  });

  const [symbol, setSymbol] = useState(() => coinInLink(sellable.map((b) => b.coin.symbol)) ?? (sellable.find((b) => b.total > 0n) ?? sellable[0])?.coin.symbol ?? "");
  const [kind, setKind] = useState<"ngn" | "stable">("ngn");
  const [amount, setAmount] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [account, setAccount] = useState<(cashout.BankAccountName & { accountNumber: string }) | null>(null);
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState<null | "create" | "send" | "resume" | "list">(null);
  /** the bank account is looked up by itself as soon as it is complete */
  const [checking, setChecking] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [lookupAgain, setLookupAgain] = useState(0);
  const lookupSeq = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<Order[] | null>(null);
  const [resumable, setResumable] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  /** following an order has stopped until the wallet confirms again (a passkey prompt needs a tap) */
  const [paused, setPaused] = useState(false);
  /** one id per distinct request, so a retry after a dropped connection can't make a second order */
  const pendingOrderId = useRef<string | null>(null);
  /** the transfer of the order under review, once it has been built and tried out. It is kept: the same bytes can only ever run once */
  const [transfer, setTransfer] = useState<PreparedSend | null>(null);
  const [round, setRound] = useState(0);
  /** its dollars may have gone: nobody can say yet */
  const [maybe, setMaybe] = useState(false);

  useEffect(() => setResumable(activeOrder.get(address)), [address]);

  // Look the account up once the bank and all ten digits are in. No tap and no
  // passkey prompt: the name on a bank account says nothing about a wallet.
  useEffect(() => {
    if (!bankCode || !cashout.isAccountNumber(accountNumber)) {
      setChecking(false);
      setAccountError(null);
      return;
    }
    if (account && account.bankCode === bankCode && account.accountNumber === accountNumber) return;
    const seq = ++lookupSeq.current;
    setChecking(true);
    setAccountError(null);
    // A short pause, so a pasted or corrected number is looked up once.
    const wait = setTimeout(async () => {
      try {
        const { account: found } = await api(address, { action: "verify-bank", bankCode, accountNumber });
        if (lookupSeq.current === seq) setAccount({ ...found, accountNumber });
      } catch (e) {
        if (lookupSeq.current === seq) setAccountError(errorText(e));
      } finally {
        if (lookupSeq.current === seq) setChecking(false);
      }
    }, 450);
    return () => clearTimeout(wait);
  }, [bankCode, accountNumber, account, address, api, lookupAgain]);

  // A ticking clock for the deadline, only while it matters.
  useEffect(() => {
    if (step.name !== "review") return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step.name]);

  // Follow the order until it is finished. This runs on a timer, so it may only
  // reuse a confirmation the wallet already gave (`quiet`), never ask for one.
  const following = step.name === "status" && !cashout.isTerminal(step.order.status) && !paused ? step.order.id : null;
  useEffect(() => {
    if (!following) return;
    let stopped = false;
    const t = setInterval(async () => {
      try {
        const { order } = await api(address, { action: "get", orderId: following }, { quiet: true });
        if (stopped) return;
        setStep((s) => (s.name === "status" && s.order.id === order.id ? { name: "status", order: newer(s.order, order) } : s));
        if (cashout.isTerminal(order.status)) activeOrder.set(address, null);
      } catch (e) {
        // The confirmation ran out: stop and offer a button. Anything else:
        // keep the last known state; the next tick tries again.
        if (e instanceof CashoutLockedError && !stopped) setPaused(true);
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [following, address, api]);

  const selected = sellable.find((b) => b.coin.symbol === symbol) ?? sellable[0];

  // Built as soon as there is an order, so the fee that is shown is the real one, the button signs exactly what was tried and the passkey prompt follows the tap at once.
  const reviewing = step.name === "review" ? step.order : null;
  useEffect(() => {
    setTransfer(null);
    if (!reviewing || !selected) return;
    let stale = false;
    prepare(address, { coin: selected.coin, amount: BigInt(reviewing.amountStable), recipient: reviewing.depositAddress }).then(
      (built) => !stale && setTransfer(built),
      (e) => !stale && setError(errorText(e)),
    );
    return () => {
      stale = true;
    };
    // The balances are read again and again: only another order, or another try at it, is a reason to build again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewing?.id, round]);

  if (!selected) {
    return (
      <JobStuck tone="cashout" title="Cash out">
        You need USDC or USDSUI in this wallet to cash out to naira.
      </JobStuck>
    );
  }
  const coin = selected.coin;
  const coinKey = cashout.cashoutCoinFor(coin.symbol)!;
  const minCents = BigInt(info.minCents);
  const maxCents = BigInt(info.maxCents);
  const centsUnit = 10n ** BigInt(coin.decimals - 2);
  const haveCents = selected.total / centsUnit;
  const mostCents = cashout.centsToSpend(selected, maxCents);
  const hasSui = balances.some((b) => b.coin.symbol === "SUI" && b.total > 0n);
  /** Part of a cent would be stranded, and there is no SUI to pay an ordinary fee with instead. */
  const strands = (base: bigint) => !hasSui && wallet.crumbsLeft(selected, base) > 0n;
  const amountOf = (base: bigint) => `${wallet.formatAmount(base, coin.decimals, coin.decimals)} ${coin.symbol}`;

  // What the typed amount means in the other currency, at today's (not yet locked) rate.
  let cents: bigint | null = null;
  let kobo: bigint | null = null;
  let typed: bigint | null = null;
  try {
    typed = amount.trim() ? cashout.toHundredths(amount.trim().replace(/,/g, "")) : null;
  } catch {
    typed = null;
  }
  if (typed !== null && typed > 0n) {
    if (kind === "ngn") {
      kobo = typed;
      cents = info.rate ? cashout.centsForNgn(typed, info.rate) : null;
    } else {
      cents = typed;
      kobo = info.rate ? cashout.koboForCents(typed, info.rate) : null;
    }
  }

  const accountMatches = account !== null && account.bankCode === bankCode && account.accountNumber === accountNumber;
  const blocked = viewOnly || !canSign;

  // Both sides of the amount are shown; whichever was typed last is the one the order is made from.
  const sendValue = kind === "stable" ? amount : cents !== null ? cashout.fromHundredths(cents) : "";
  // Worked out rather than typed, so it can have its commas; typing over it takes them back out.
  const getValue = kind === "ngn" ? amount : kobo !== null ? formatNgn(cashout.fromHundredths(kobo)).slice(1) : "";
  // What still stands in the way of Continue, in the order a person would fix it.
  const todo =
    typed === null || typed <= 0n
      ? null
      : cents !== null && cents < minCents
        ? `The smallest cash-out is ${dollars(minCents)}.`
        : cents !== null && cents > maxCents
          ? `The most you can cash out at once is ${dollars(maxCents)}.`
          : cents !== null && cents > haveCents
            ? `You only have ${amountOf(selected.total)}.`
            : kind === "stable" && strands(typed * centsUnit)
              ? STRANDS
              : !accountMatches
                ? "Add the bank account to pay."
                : null;

  function changed() {
    setError(null);
    pendingOrderId.current = null;
  }

  async function create() {
    setError(null);
    if (typed === null || typed <= 0n) return setError("Enter an amount like 2000 or 2000.50");
    if (cents !== null) {
      if (cents < minCents) return setError(`The smallest cash-out is ${dollars(minCents)}.`);
      if (cents > maxCents) return setError(`The most you can cash out at once is ${dollars(maxCents)}.`);
      if (cents > haveCents) return setError(`You only have ${amountOf(selected!.total)}.`);
    }
    if (!accountMatches) return setError("Check the bank account first.");

    setBusy("create");
    try {
      pendingOrderId.current ??= crypto.randomUUID();
      const { order } = await api(address, {
        action: "create",
        orderId: pendingOrderId.current,
        coin: coinKey,
        amountKind: kind,
        amount: cashout.fromHundredths(typed),
        bankCode,
        accountNumber,
      });
      // The server has checked the provider's answer; check again here before any money moves.
      if (normalizeStructTag(order.coinType) !== normalizeStructTag(coin.type)) throw new Error("This order asks for a different coin. Nothing was sent.");
      if (BigInt(order.amountStable) > selected!.total) {
        throw new Error(`This cash-out needs ${amountOf(BigInt(order.amountStable))} and you have ${amountOf(selected!.total)}. Try a smaller amount.`);
      }
      // Naira are turned into cents by the server, so this is only known now.
      if (strands(BigInt(order.amountStable))) throw new Error(STRANDS);
      activeOrder.set(address, order.id);
      setResumable(null);
      setMaybe(false);
      setNowMs(Date.now());
      setStep({ name: "review", order });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function sendDollars(order: Order, transfer: PreparedSend) {
    setError(null);
    setBusy("send");
    try {
      const { digest } = await send(transfer, `cashout:${order.id}`, cashout.sendBy(order));
      toast(`Sent ${amountOf(transfer.amount)} ✓`);
      setMaybe(false);
      setPaused(false);
      setStep({ name: "status", order: { ...order, depositDigest: digest } });
      // The server is told, and nobody waits for it: the transfer is what counts, and the status is asked for again anyway.
      // `quiet`: the tap was spent on the transfer, so this must not prompt.
      void api(address, { action: "deposit", orderId: order.id, digest }, { quiet: true }).then(
        ({ order: now }) => setStep((s) => (s.name === "status" && s.order.id === now.id ? { name: "status", order: newer(s.order, now) } : s)),
        () => undefined,
      );
    } catch (e) {
      setError(errorText(e));
      if (wallet.mayArrive(transfer.bytes)) {
        // A prompt closed on a second try says nothing about the first.
        if (e instanceof wallet.MaybeSentError) setMaybe(true);
        else if (e instanceof wallet.NotArrivedError) setMaybe(false);
      } else {
        // Nothing will come of it: what was built may be spent or out of date now.
        setMaybe(false);
        setRound((n) => n + 1);
      }
    } finally {
      setBusy(null);
    }
  }

  async function open(orderId: string, why: "resume" | "list") {
    setError(null);
    setBusy(why);
    try {
      const { order } = await api(address, { action: "get", orderId });
      if (cashout.isTerminal(order.status)) activeOrder.set(address, null);
      setResumable(null);
      setPaused(false);
      setStep((s) => ({ name: "status", order: s.name !== "form" && s.order.id === order.id ? newer(s.order, order) : order }));
    } catch (e) {
      // An order we can no longer read isn't worth offering again.
      if (e instanceof CashoutApiError && e.status === 404) {
        activeOrder.set(address, null);
        setResumable(null);
      }
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  async function loadRecent() {
    setError(null);
    setBusy("list");
    try {
      setRecent((await api(address, { action: "list" })).orders);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  function startOver() {
    setStep({ name: "form" });
    setAmount("");
    setError(null);
    setRecent(null);
    pendingOrderId.current = null;
  }

  /** Leaves an order. One nothing was sent for simply runs out on its own; one whose dollars may have gone can still be followed. */
  function cancel(id: string) {
    startOver();
    setMaybe(false);
    if (maybe) setResumable(id);
    else activeOrder.set(address, null);
  }

  const rehearsal =
    info.mode === "mock" ? (
      <Notice>
        {config.network === "mainnet"
          ? "Rehearsal mode: no bank is paid and no naira moves. The dollars you send are real and go to ReeF's test address."
          : "Rehearsal mode: no bank is paid and no naira moves. Test money only."}
      </Notice>
    ) : null;

  // ---- status ----------------------------------------------------------------
  if (step.name === "status") {
    const o = step.order;
    const s = STATUS_TEXT[o.status];
    const done = cashout.isTerminal(o.status);
    return (
      <Job
        tone="cashout"
        title="Cash out"
        step={`status-${o.id}`}
        top={
          <div className="my-auto grid gap-5 @3xl:gap-6 @3xl:grid-cols-[minmax(0,1fr)_390px] @3xl:items-center @3xl:gap-12">
            <div aria-live="polite">
              <div className="flex items-center gap-4 @3xl:block">
                {o.status === "paid" ? <BigTick className="h-16 w-16 @3xl:mb-6 @3xl:h-[168px] @3xl:w-[168px]" /> : null}
                <h2 className="text-[44px] font-black leading-none tracking-[-0.03em] [text-wrap:balance] @3xl:text-[84px]">{s.title}</h2>
              </div>
              {o.status === "failed" ? <p className="mt-3 text-[17px] font-medium leading-snug">{s.body}</p> : null}
              {!done ? <p className="mt-3 text-[17px] font-medium leading-snug">You can close this page. Come back to Cash out to see where it is.</p> : null}
              {!done && paused ? (
                <div className="mt-5 rounded-[22px] bg-black/10 p-4">
                  <p className="text-[16px] font-bold leading-snug">Confirm it&apos;s you to keep following this cash-out.</p>
                  <Button className="mt-3" disabled={busy !== null} onClick={() => open(o.id, "resume")}>
                    {busy === "resume" ? <Spinner className="border-on-ink" /> : null} Check again
                  </Button>
                </div>
              ) : null}
              {!done && error ? <p className="mt-3 text-[15px] font-bold text-danger">{error}</p> : null}
              {rehearsal ? <div className="mt-5">{rehearsal}</div> : null}
            </div>
            <div>
              <CashoutReceipt key={o.id} order={o} network={config.network} />
              {done ? (
                <div className="mx-auto mt-3 w-full max-w-[390px]">
                  <Button size="lg" variant="outline" className="w-full" onClick={startOver}>
                    Done
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        }
      />
    );
  }

  // ---- review ----------------------------------------------------------------
  if (step.name === "review") {
    const o = step.order;
    const left = o.expiresAtMs - nowMs;
    const sending = busy === "send";
    // While it is being sent nobody can say that nothing was.
    const tooLate = !sending && left <= SAFETY_MARGIN_MS;
    const share = Math.max(0, Math.min(1, left / Math.max(1, o.expiresAtMs - o.createdAtMs)));
    const bank = cashout.BANKS.find((b) => b.code === bankCode);
    return (
      <Job
        tone="cashout"
        title="Check and cash out"
        step="review"
        onBack={busy !== null ? undefined : () => cancel(o.id)}
        top={
          <>
            <p className="text-[17px] font-bold">Bank receives</p>
            <Big {...bigNaira(o.amountNgn)} max={190} className="mt-1" />
            <p className="mt-3 flex items-center gap-2 text-[17px] font-bold">
              <CoinIcon symbol={coin.symbol} size={26} /> You send {amountOf(BigInt(o.amountStable))}
            </p>
            {/* the time that is left, running out */}
            <div className={`relative mt-6 h-12 overflow-hidden rounded-full ${tooLate ? "bg-[#86150b] text-[#f6f5f1]" : "bg-black/10"}`}>
              {tooLate ? null : <span aria-hidden className="absolute inset-y-0 left-0 bg-black/15 transition-[width] duration-1000 ease-linear motion-reduce:transition-none" style={{ width: `${(share * 100).toFixed(1)}%` }} />}
              <span className="relative flex h-full items-center px-5 text-[16px] font-black">{sending ? "Sending…" : tooLate ? "Time is up" : `Rate held for ${clock(left)}`}</span>
            </div>
          </>
        }
      >
        <Name>To</Name>
        <div className="flex items-center gap-4 rounded-[22px] bg-[color:var(--field)] p-4">
          {bank ? <BankBadge bank={bank} size={56} /> : null}
          <div className="min-w-0">
            <p className="break-words text-[22px] font-black leading-[1.08] tracking-[-0.03em]">{o.accountName}</p>
            <p className="mt-1 text-[15px] font-medium text-ink-soft">
              {o.bankName} {o.accountNumberMasked}
            </p>
          </div>
        </div>
        <dl className="mt-3">
          <Fact label="Rate">{formatNgn(Number(o.rate).toFixed(2))} per $1</Fact>
          <Fact label="Network fee">{!transfer ? "Checking…" : transfer.fee ? `${wallet.formatAmount(transfer.fee, 9, 6)} SUI` : "None"}</Fact>
        </dl>
        {maybe ? null : (
          <p className={`text-[15px] leading-snug ${tooLate ? "font-bold text-danger" : "text-ink-soft"}`}>
            {tooLate
              ? "There isn't enough time left to send safely. Start again to get a fresh rate; nothing has been sent."
              : "Check the account name. Once the dollars are sent this can't be undone."}
          </p>
        )}
        <JobEnd>
          {rehearsal}
          {viewOnly ? <p className="text-[15px] font-bold">Preview only: sign in on the live site to cash out.</p> : null}
          {error ? <Wrong>{error}</Wrong> : null}
          {maybe && tooLate ? null : (
            <Button
              size="lg"
              className="w-full"
              disabled={busy !== null || blocked || tooLate || (!transfer && !error)}
              onClick={() => {
                if (transfer) return void sendDollars(o, transfer);
                setError(null);
                setRound((n) => n + 1);
              }}
            >
              {sending ? <Spinner className="border-on-ink" /> : null}
              {sending ? "Sending…" : error ? "Try again" : transfer ? `Send ${amountOf(BigInt(o.amountStable))}` : "Getting ready…"}
            </Button>
          )}
          {maybe ? (
            <Button size="lg" variant="outline" className="w-full" disabled={busy !== null || blocked} onClick={() => open(o.id, "resume")}>
              {busy === "resume" ? <Spinner /> : null} See where it is
            </Button>
          ) : (
            <Button size="lg" variant="outline" className="w-full" disabled={busy !== null} onClick={() => cancel(o.id)}>
              {tooLate ? "Start again" : "Cancel"}
            </Button>
          )}
        </JobEnd>
      </Job>
    );
  }

  // ---- form ------------------------------------------------------------------
  const useAll = () => {
    setKind("stable");
    setAmount(cashout.fromHundredths(mostCents));
    changed();
  };
  return (
    <Job
      tone="cashout"
      title="Cash out to your bank"
      step="form"
      top={
        <>
          <div className="flex min-h-11 items-center justify-between gap-3">
            <p className="text-[17px] font-bold">You send</p>
            {sellable.length > 1 ? (
              <Choice
                label="Coin to cash out"
                value={coin.symbol}
                options={sellable.map((b) => ({
                  value: b.coin.symbol,
                  show: (
                    <>
                      <span className="-ml-2">
                        <CoinIcon symbol={b.coin.symbol} size={26} />
                      </span>
                      {b.coin.symbol}
                    </>
                  ),
                }))}
                onChange={(v) => {
                  setSymbol(v);
                  changed();
                }}
              />
            ) : (
              <span className="flex items-center gap-2 text-[15px] font-bold">
                <CoinIcon symbol={coin.symbol} size={26} /> {coin.symbol}
              </span>
            )}
          </div>
          <BigInput
            label={`${coin.symbol} to send`}
            prefix="$"
            max={170}
            value={sendValue}
            onValue={(v) => {
              setKind("stable");
              setAmount(v);
              changed();
            }}
          />
          <Pill disabled={haveCents <= 0n} onClick={useAll} className="mt-3 px-4">
            Use all {amountOf(selected.total)}
          </Pill>
          <p className="mt-6 text-[17px] font-bold">You get</p>
          <BigInput
            label="Naira to receive"
            first={false}
            prefix="₦"
            max={170}
            value={getValue}
            onValue={(v) => {
              setKind("ngn");
              setAmount(v);
              changed();
            }}
          />
          <p className="mt-3 text-[15px] font-bold leading-snug">{info.rate ? `${formatNgn(info.rate.toFixed(2))} per $1 today. The exact rate is set on the next step.` : "Today's rate isn't available right now."}</p>
        </>
      }
    >
      {rehearsal || resumable || selected.total === 0n ? (
        <div className="mb-6 space-y-3">
          {rehearsal}
          {resumable ? (
            <div className="on-tint flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4" style={{ background: TONE.cashout }}>
              <p className="text-[16px] font-black tracking-[-0.015em]">You have a cash-out in progress.</p>
              <Button disabled={busy !== null || blocked} onClick={() => open(resumable, "resume")}>
                {busy === "resume" ? <Spinner className="border-on-ink" /> : null} See where it is
              </Button>
            </div>
          ) : null}
          {selected.total === 0n ? (
            <div className="on-tint rounded-[22px] p-4" style={{ background: TONE.swap }}>
              <p className="text-[18px] font-black tracking-[-0.02em]">You have no {coin.symbol} to cash out yet.</p>
              <p className="mt-1 text-[15px] font-medium leading-snug">
                {onSwap ? "Swap some of your SUI for USDC first, or get paid in dollars." : "Get paid in USDC or USDSUI first."} You can still check your bank details below.
              </p>
              {onSwap ? (
                <Button className="mt-3" onClick={onSwap}>
                  Swap SUI to USDC
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* ---- where to ---- */}
      <Name>Pay to</Name>
      <BankPicker
        value={bankCode}
        onChange={(code) => {
          setBankCode(code);
          setAccount(null);
          changed();
        }}
      />
      <Input
        inputMode="numeric"
        autoComplete="off"
        maxLength={10}
        aria-label="Account number"
        placeholder="Account number (10 digits)"
        value={accountNumber}
        onChange={(e) => {
          setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10));
          setAccount(null);
          changed();
        }}
        className={`mt-2 ${accountNumber ? "font-mono text-[22px] font-bold tracking-[0.12em]" : ""}`}
      />

      <div className="mt-3" aria-live="polite">
        {accountMatches ? (
          <div className="on-tint flex items-center gap-3.5 rounded-[22px] p-4" style={{ background: TONE.safe }}>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#15151a] text-[#a5e6b2]">
              <Glyph d={GLYPH.check} width={3.2} />
            </span>
            <span className="min-w-0">
              <span className="block break-words text-[20px] font-black leading-[1.1] tracking-[-0.025em]">{account!.accountName}</span>
              <span className="mt-0.5 block text-[14px] font-medium">
                {account!.bankName} {cashout.maskAccountNumber(accountNumber)}
              </span>
            </span>
          </div>
        ) : checking ? (
          <div role="status" aria-label="Checking the account" className="flex items-center gap-3.5 rounded-[22px] bg-[color:var(--field)] p-4">
            <Bone className="h-11 w-11 shrink-0 rounded-full" />
            <span className="flex-1 space-y-2">
              <Bone className="h-4 w-3/5" />
              <Bone className="h-3 w-1/3" />
            </span>
          </div>
        ) : accountError ? (
          <p className="text-[15px] font-bold text-danger">
            {accountError}{" "}
            <button type="button" className="underline underline-offset-2" onClick={() => setLookupAgain((n) => n + 1)}>
              Try again
            </button>
          </p>
        ) : (
          <p className="text-[15px] leading-snug text-ink-soft">Choose the bank and enter the account number. The name on the account shows here to confirm it.</p>
        )}
      </div>

      <JobEnd>
        {viewOnly ? <p className="text-[15px] font-bold">Preview only: sign in on the live site to cash out.</p> : null}
        {todo && !error ? <p className="text-[16px] font-bold leading-snug">{todo}</p> : null}
        {error ? <Wrong>{error}</Wrong> : null}
        <Button size="lg" className="w-full" disabled={busy !== null || blocked || typed === null || typed <= 0n || todo !== null} onClick={create}>
          {busy === "create" ? <Spinner className="border-on-ink" /> : null}
          {busy === "create" ? "Getting your rate…" : "Continue"}
        </Button>
        <p className="text-[14px] leading-snug text-ink-soft">Next you confirm it&apos;s you, then see the exact rate. Nothing is sent until you approve it there.</p>
        <button type="button" disabled={busy !== null || blocked} onClick={loadRecent} className="flex h-11 items-center text-[15px] font-bold underline underline-offset-4 disabled:opacity-50">
          {busy === "list" ? "Loading…" : recent ? "Refresh recent cash-outs" : "See recent cash-outs"}
        </button>
        {recent ? (
          recent.length === 0 ? (
            <p className="text-[15px] text-ink-soft">No cash-outs yet.</p>
          ) : (
            <div className="space-y-2">
              {recent.slice(0, 8).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setStep({ name: "status", order: o })}
                  className="flex w-full items-center justify-between gap-3 rounded-[20px] bg-[color:var(--field)] px-4 py-3 text-left transition-transform active:scale-[0.985]"
                >
                  <span className="min-w-0">
                    <span className="block text-[18px] font-black tracking-[-0.02em]">{formatNgn(o.amountNgn)}</span>
                    <span className="block truncate text-[14px] text-ink-soft">
                      {o.bankName} {o.accountNumberMasked} · {new Date(o.createdAtMs).toLocaleDateString()}
                    </span>
                  </span>
                  <span className="max-w-[42%] shrink-0 text-right text-[14px] font-bold leading-tight">{STATUS_TEXT[o.status].title}</span>
                </button>
              ))}
            </div>
          )
        ) : null}
      </JobEnd>
    </Job>
  );
}
