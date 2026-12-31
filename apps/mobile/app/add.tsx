import { useEffect, useRef, useState } from "react";
import { View, type TextInput } from "react-native";
import * as Crypto from "expo-crypto";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { cashout, onramp, wallet } from "@umbra/core";
import { BankByName } from "@/components/bank-badge";
import { Amount, Big, CoinIcon, CopyPill, EVEN, Fact, Field, Finished, Glyph, Job, JobSkeleton, JobStuck, Main, Name, Notice, Numbered, OnTone, Pad, Pill, Quiet, Sentence, Sheet, T, Tap, Way, Wrong, bigNaira, paintOf, useGround, useHome, useTiny } from "@/components/kit";
import { ToWelcome } from "@/components/to-welcome";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { OnrampApiError, OnrampLockedError, activeOnrampOrder, onrampCall, useOnrampInfo, type OnrampInfo } from "@/lib/onramp";
import { touch } from "@/lib/touch";
import { problemText } from "@/lib/wallet-actions";

const TITLE = "Add money";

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
const errorText = (e: unknown) => (e instanceof OnrampApiError ? e.message : problemText(e, "order"));

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
}

const STATUS_TEXT: Record<Exclude<onramp.OnrampStatus, "delivered">, { title: string; body: string }> = {
  awaiting_payment: { title: "Waiting for your transfer", body: "Bank transfers usually land within a few minutes. You can leave this screen; the dollars arrive by themselves." },
  processing: { title: "Transfer received", body: "Your naira arrived. The dollars are on their way to this wallet." },
  failed: { title: "This didn't go through", body: "If you made the transfer, our payment partner sends it back to your bank account. If it isn't back within a day, contact support." },
  expired: { title: "This order ran out of time", body: "No transfer arrived in time. If you paid after the deadline, our payment partner sends it back to your bank account." },
};

export default function AddMoneyScreen() {
  const router = useRouter();
  const { address } = useAuth();
  const info = useOnrampInfo(address);
  // Switched off while somebody is paying: the bank details they were given stay in front of them.
  const live = useRef<LiveInfo | null>(null);
  if (info.data?.available) live.current = info.data;
  if (!address || !walletConfig) return <ToWelcome />;
  if (info.isLoading && !live.current) return <JobSkeleton tone="add" title={TITLE} />;
  if (!live.current) {
    return (
      <JobStuck
        tone="add"
        title={TITLE}
        body={`${(info.data && !info.data.available && info.data.reason) || "Try again later."} Until then, anyone can pay you in dollars at your address.`}
        onRetry={info.isError ? () => void info.refetch() : undefined}
        action={<Quiet label="Show my address" icon="down" onPress={() => router.replace("/receive" as never)} />}
      >
        Adding money by bank transfer isn&apos;t available yet
      </JobStuck>
    );
  }
  return <AddMoney address={address} info={live.current} />;
}

/**
 * "Add money": naira by bank transfer -> USDC in this wallet, as on the web
 * (apps/web/components/wallet-add-money.tsx).
 * amount -> (first time: your details, then a one-time NIN check) -> bank
 * details to pay -> status. The transfer goes to the payment partner's account
 * for this one order and the dollars come straight to the wallet; ReeF never
 * holds either, and keeps none of the personal details typed here.
 */
function AddMoney({ address, info }: { address: string; info: LiveInfo }) {
  const home = useHome();
  const tiny = useTiny();
  const qc = useQueryClient();
  const g = useGround();
  const { passkeyWallet } = useAuth();
  const [step, setStep] = useState<Step>({ name: "amount" });
  const [amount, setAmount] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [nin, setNin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resumable, setResumable] = useState(() => activeOnrampOrder.get(address));
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [paused, setPaused] = useState(false);
  const [how, setHow] = useState(false);
  /** one id per distinct request, so a retry after a dropped connection can't make a second order */
  const pending = useRef<{ id: string; amount: string } | null>(null);
  const lastField = useRef<TextInput>(null);
  const emailField = useRef<TextInput>(null);
  const phoneField = useRef<TextInput>(null);

  const api = <D extends Parameters<typeof onrampCall>[2]>(draft: D, opts?: { quiet?: boolean }) => onrampCall(passkeyWallet, address, draft, opts);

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
        const r = await onrampCall(passkeyWallet, address, { action: "get", orderId }, { quiet: true });
        setStep((s) => (s.name === "pay" || s.name === "status" ? (r.order.status === "awaiting_payment" ? { ...s, order: r.order } : { name: "status", order: r.order }) : s));
      } catch (e) {
        // The half-hour confirmation ran out: a passkey prompt needs a tap, so stop and ask.
        if (e instanceof OnrampLockedError || (e instanceof OnrampApiError && e.status === 401)) setPaused(true);
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [orderId, live, paused, address, passkeyWallet]);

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
      touch.wrong();
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function makeOrder() {
    const wanted = cashout.fromHundredths(cents!);
    // Another amount is another request.
    if (pending.current?.amount !== wanted) pending.current = { id: Crypto.randomUUID(), amount: wanted };
    const r = await api({ action: "create", orderId: pending.current.id, amount: wanted });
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
      const me = await api({ action: "me" });
      if (me.customer === "none") return setStep({ name: "details" });
      if (me.customer === "unverified") return setStep({ name: "check" });
      await makeOrder();
    });

  const saveDetails = () =>
    run(async () => {
      const tidy = onramp.tidyPhone(phone);
      if (!tidy) throw new OnrampApiError("Enter a Nigerian mobile number, like 0803 123 4567.", "bad_request", 400);
      const r = await api({ action: "profile", firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim().toLowerCase(), phone: tidy });
      if (r.customer === "verified") return orderAfterCheck();
      setStep({ name: "check" });
    });

  const check = () =>
    run(async () => {
      await api({ action: "kyc", nin });
      // It is passed on and kept nowhere, this field included.
      setNin("");
      await orderAfterCheck();
    });

  const follow = (id: string) =>
    run(async () => {
      try {
        const r = await api({ action: "get", orderId: id });
        setPaused(false);
        setNowMs(Date.now());
        setStep((s) => (r.order.status === "awaiting_payment" && s.name !== "status" ? { name: "pay", order: r.order } : { name: "status", order: r.order }));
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
  /** A step back, with what was typed still there, all but the NIN. */
  const back = () => {
    setError(null);
    setNin("");
    setStep({ name: "amount" });
  };

  const rehearsal = info.mode === "mock" ? <Notice>Rehearsal: these bank details are made up. Don&apos;t send money to them.</Notice> : null;
  const confirm = paused && order ? <Quiet label="Confirm it's you to keep following this" disabled={busy} onPress={() => void follow(order.id)} /> : null;

  // ---- it landed ----
  if (step.name === "status" && step.order.status === "delivered") {
    const [whole, small] = usd(step.order).split(".");
    return <Finished tone="add" word="Added" amount={{ text: whole!, small: `.${small}` }} title={`${usd(step.order)} added`} detail={`for ${formatNgn(step.order.amountNgn)}. The dollars are in your wallet.`} justNow={`Added ${usd(step.order)} just now`} again="Add more" onAgain={again} />;
  }

  // ---- on its way, or not ----
  if (step.name === "status") {
    const o = step.order;
    const text = STATUS_TEXT[o.status as Exclude<onramp.OnrampStatus, "delivered">];
    const over = onramp.isOnrampTerminal(o.status);
    return (
      <Job
        tone="add"
        title={TITLE}
        step={`status-${o.id}-${over}`}
        onBack={home}
        top={
          <View style={{ flexGrow: 1, justifyContent: "center", paddingBottom: 8 }}>
            {over ? null : (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 26 }}>
                <BankByName name={o.bankName} size={76} />
                <Way fast={o.status === "processing"} />
                <CoinIcon symbol="USDC" size={76} />
              </View>
            )}
            <Sentence size={46}>{text.title}</Sentence>
            <T size={17} lh={1.35} style={{ marginTop: 12 }}>
              {text.body}
            </T>
            <View style={{ marginTop: 18 }}>
              <Fact label="You transfer">{formatNgn(o.amountNgn)}</Fact>
              <Fact label="You get" last={over}>{`${usd(o)} USDC`}</Fact>
              {over ? null : (
                <Fact label="To" note={o.bankName} last>
                  <T w="monoBold" size={16}>
                    {o.accountNumber}
                  </T>
                </Fact>
              )}
            </View>
            {rehearsal ? <View style={{ marginTop: 14 }}>{rehearsal}</View> : null}
          </View>
        }
        foot={
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            {confirm}
            <Main label="Back to wallet" onPress={home} />
            {o.status === "awaiting_payment" ? <Quiet label="Show the bank details again" onPress={() => setStep({ name: "pay", order: o })} /> : over ? <Quiet label="Add more" onPress={again} /> : null}
          </>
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
    const red = late || left < 120_000;
    const giveUp = () => {
      activeOnrampOrder.set(address, null);
      again();
    };
    return (
      <Job
        tone="add"
        title={TITLE}
        step="pay"
        onBack={home}
        top={
          <>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <T w="bold" size={17}>
                Transfer exactly
              </T>
              <CopyPill value={o.amountNgn} label="Copy the amount" />
            </View>
            <Big {...bigNaira(formatNgn(o.amountNgn))} max={170} style={{ marginTop: 4 }} />
            <T size={17} style={{ marginTop: 6 }}>
              from your banking app, and <T w="black" size={17}>{`${usd(o)} USDC`}</T> lands in this wallet.
            </T>
            {/* the time that is left, running out */}
            <View accessible accessibilityRole="timer" accessibilityLabel={late ? "Time ran out" : `Pay within ${clock(left)}`} style={{ marginTop: 16, height: 48, borderRadius: 24, overflow: "hidden", justifyContent: "center", backgroundColor: red ? "#86150b" : "rgba(21,21,26,0.10)" }}>
              {late ? null : <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: `${share * 100}%`, backgroundColor: "rgba(21,21,26,0.15)" }} />}
              <T w="black" size={16.5} color={red ? "onInk" : "ink"} style={{ paddingHorizontal: 20 }}>
                {late ? "Time ran out" : `Pay within ${clock(left)}`}
              </T>
            </View>
          </>
        }
        foot={
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            {confirm}
            <Main label="I've made the transfer" disabled={late} onPress={() => setStep({ name: "status", order: o })} />
            <Quiet label={late ? "Start a new one" : "Cancel, I haven't paid"} onPress={giveUp} />
          </>
        }
      >
        <Name>To this account</Name>
        <View style={{ borderRadius: 24, padding: 16, backgroundColor: g.field }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <T w="black" size={33} track={-0.02} selectable style={{ flexShrink: 1 }}>
              {o.accountNumber}
            </T>
            <CopyPill value={o.accountNumber} label="Copy the account number" />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14 }}>
            <BankByName name={o.bankName} size={46} />
            <View style={{ flex: 1 }}>
              <T w="black" size={17} track={-0.02} lh={1.2}>
                {o.accountName}
              </T>
              <T size={15} color="soft">
                {o.bankName}
              </T>
            </View>
          </View>
        </View>
        <T w={late ? "bold" : "medium"} size={15} color={late ? "danger" : "soft"} style={{ marginTop: 10 }}>
          {late ? "This order has run out of time. Don't pay it now: start a new one." : "Send the exact amount, once, before the time runs out. This account is for this order only: don't save it or reuse it."}
        </T>
        {rehearsal ? <View style={{ marginTop: 12 }}>{rehearsal}</View> : null}
        <View style={{ marginTop: 8 }}>
          <Fact label="Rate" last={!(Number(o.feeNgn) > 0)}>{`${formatNgn(Number(o.rate).toFixed(2))} per $1`}</Fact>
          {Number(o.feeNgn) > 0 ? (
            <Fact label="Fee, included" last>
              {formatNgn(o.feeNgn)}
            </Fact>
          ) : null}
        </View>
      </Job>
    );
  }

  // ---- your details (first time only) ----
  if (step.name === "details") {
    const ready = firstName.trim().length >= 2 && lastName.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(email.trim()) && onramp.tidyPhone(phone) !== null;
    const field = (set: (v: string) => void) => (v: string) => {
      set(v);
      setError(null);
    };
    return (
      <Job
        tone="add"
        title={TITLE}
        step="details"
        onBack={back}
        held={busy}
        right={<Once step={1} />}
        top={
          <>
            <Sentence size={50}>Who is paying?</Sentence>
            <T size={16.5} style={{ marginTop: 10 }}>
              Our payment partner has to know who a bank transfer comes from. ReeF passes these on and doesn&apos;t keep them.
            </T>
          </>
        }
        foot={
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            <Main label={busy ? "Saving…" : "Continue"} busy={busy} disabled={!ready} onPress={() => void saveDetails()} />
          </>
        }
      >
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Name>First name</Name>
            <Field next={lastField} accessibilityLabel="First name" autoComplete="given-name" textContentType="givenName" value={firstName} maxLength={60} onChangeText={field(setFirstName)} />
          </View>
          <View style={{ flex: 1 }}>
            <Name>Last name</Name>
            <Field ref={lastField} next={emailField} accessibilityLabel="Last name" autoComplete="family-name" textContentType="familyName" value={lastName} maxLength={60} onChangeText={field(setLastName)} />
          </View>
        </View>
        <T size={15} color="soft" style={{ marginTop: 8 }}>
          Use the names on your NIN, as the next step checks it.
        </T>
        <Name style={{ marginTop: 18 }}>Email</Name>
        <Field ref={emailField} next={phoneField} accessibilityLabel="Email" keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} placeholder="you@example.com" value={email} maxLength={120} onChangeText={field(setEmail)} />
        <Name style={{ marginTop: 18 }}>Phone number</Name>
        <Field ref={phoneField} accessibilityLabel="Phone number" keyboardType="phone-pad" autoComplete="tel" placeholder="0803 123 4567" value={phone} maxLength={20} onChangeText={field(setPhone)} />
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
        onBack={back}
        held={busy}
        right={<Once step={2} />}
        top={
          <>
            <Sentence size={50}>Confirm it&apos;s you</Sentence>
            <T size={16.5} style={{ marginTop: 10 }}>
              Enter your National Identification Number (NIN). Our payment partner checks it once, as the rules for bank transfers require. ReeF doesn&apos;t store it.
            </T>
          </>
        }
        foot={
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            <Main label={busy ? "Checking, up to half a minute…" : "Check and continue"} busy={busy} disabled={!onramp.isNin(nin)} onPress={() => void check()} />
          </>
        }
      >
        <Name aside="11 digits">NIN</Name>
        <Field
          mono
          accessibilityLabel="NIN, 11 digits"
          keyboardType="number-pad"
          autoComplete="off"
          importantForAutofill="no"
          placeholder="00000000000"
          value={nin}
          maxLength={11}
          onChangeText={(v) => {
            setNin(v.replace(/\D/g, ""));
            setError(null);
          }}
          style={{ fontSize: 24, letterSpacing: 2.6 }}
        />
        <T size={15} color="soft" style={{ marginTop: 9 }}>
          Dial *346# on the phone line linked to your NIN to see it. A NIN works for one account only.
        </T>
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
        onBack={back}
        held={busy}
        top={
          <>
            <Sentence size={50}>You&apos;re confirmed</Sentence>
            <T size={16.5} style={{ marginTop: 10 }}>
              That part is done. You won&apos;t be asked for your details or your NIN again.
            </T>
          </>
        }
        foot={
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            <Main label={busy ? "One moment…" : "Try again"} busy={busy} disabled={!amountOk} onPress={() => void run(makeOrder)} />
            <Quiet label="Change the amount" disabled={busy} onPress={back} />
          </>
        }
      />
    );
  }

  // ---- the amount ----
  const quick = [10n, 20n, 50n, 100n].map((n) => n * 100n).filter((c) => c >= min && c <= max);
  const wrong = cents !== null && cents > 0n && cents < min ? `The smallest amount is ${dollars(min)}.` : cents !== null && cents > max ? `The most you can add at once is ${dollars(max)}.` : null;
  const set = (v: string) => {
    setAmount(v);
    setError(null);
  };
  return (
    <>
      <Job
        tone="add"
        title={TITLE}
        step="amount"
        right={<Pill label="How it works" onPress={() => setHow(true)} />}
        top={
          <>
            <T w="bold" size={17}>
              You get
            </T>
            <Amount label="Dollars to add" prefix="$" value={amount} />
            <T w="bold" size={15} color={wrong ? "danger" : "ink"} accessibilityLiveRegion="polite" style={{ marginTop: 10 }}>
              {wrong ?? (tiny && info.rate ? (estimate ? `You transfer about ${formatNgn(estimate)}, plus a small fee` : `Today, $1 costs about ${formatNgn(info.rate.toFixed(2))}`) : `From ${dollars(min)} to ${dollars(max)}, as USDC in this wallet`)}
            </T>
            {tiny ? null : (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                {quick.map((c) => (
                  <Pill key={c.toString()} on={cents === c} label={`$${c / 100n}`} onPress={() => set(cashout.fromHundredths(c))} style={EVEN} />
                ))}
              </View>
            )}
          </>
        }
        foot={
          <>
            {passkeyWallet ? null : (
              <T w="bold" size={15}>
                Preview only: open your wallet with its passkey to add money.
              </T>
            )}
            {error ? <Wrong>{error}</Wrong> : null}
            <Pad value={amount} onValue={set} disabled={busy} />
            <Main label={busy ? "One moment…" : amountOk ? `Add ${dollars(cents!)}` : "Continue"} busy={busy} disabled={!passkeyWallet || !amountOk} onPress={() => void start()} />
          </>
        }
      >
        {resumable ? (
          <OnTone tone="add">
            <Tap scale={0.98} disabled={busy} onPress={() => void follow(resumable)} style={{ borderRadius: 22, padding: 16, marginBottom: 14, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: paintOf("add") }}>
              <View style={{ flex: 1 }}>
                <T w="black" size={17} track={-0.02} lh={1.2}>
                  You have a transfer in progress
                </T>
                <T size={15}>See its bank details and where it is.</T>
              </View>
              <Glyph name="go" size={22} />
            </Tap>
          </OnTone>
        ) : null}
        {info.rate && !tiny ? (
          <View accessibilityLiveRegion="polite">
            <T w="bold" size={16}>
              {estimate ? "You transfer about" : "Today, $1 costs about"}
            </T>
            <Big {...bigNaira(formatNgn(estimate ?? info.rate.toFixed(2)))} max={62} />
            <T size={14.5} color="soft">
              {estimate ? "Plus a small fee. The exact amount is on the next screen." : "Pay naira by bank transfer. The dollars usually land within minutes."}
            </T>
          </View>
        ) : null}
      </Job>
      <Sheet open={how} onClose={() => setHow(false)} tone="add" title="How it works" top={<Sentence size={40} style={{ paddingTop: 4, paddingBottom: 6 }}>Naira in, dollars out</Sentence>} foot={<Main label="Got it" onPress={() => setHow(false)} />}>
        <Numbered
          tone="add"
          items={[
            ["Say who you are", "The first time, you give your name and NIN. Once only."],
            ["Transfer the naira", "You get a bank account to transfer to, good for that one payment."],
            ["That's it", "The dollars arrive in this wallet by themselves."],
          ]}
        />
      </Sheet>
    </>
  );
}

/** Which of the two first-time steps this is. */
const Once = ({ step }: { step: 1 | 2 }) => (
  <View style={{ height: 40, borderRadius: 20, paddingHorizontal: 14, justifyContent: "center", backgroundColor: "rgba(21,21,26,0.10)" }}>
    <T w="bold" size={14}>{`${step} of 2, once only`}</T>
  </View>
);
