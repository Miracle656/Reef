import { useEffect, useRef, useState, type ReactNode } from "react";
import { Keyboard, View, useWindowDimensions } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { normalizeStructTag } from "@mysten/sui/utils";
import { cashout, wallet } from "@umbra/core";
import { BankBadge, BankByName } from "@/components/bank-badge";
import { BankPicker } from "@/components/bank-picker";
import { Side } from "@/components/cashout-amount";
import { ReceiptSheet } from "@/components/cashout-receipt";
import { EarlierCashouts } from "@/components/earlier-cashouts";
import { Big, Bone, Choice, CoinIcon, EVEN, FAMILY, Fact, Field, Finished, Found, Glyph, Job, JobSkeleton, JobStuck, Main, Name, Notice, OnTone, Pad, Pill, Quiet, Round, Sentence, StepIn, T, Tap, Way, Wrong, bigNaira, paintOf, useGround, useHome, useShort, useTiny } from "@/components/kit";
import { SharePicture } from "@/components/share-picture";
import { ToWelcome } from "@/components/to-welcome";
import { activeCashout } from "@/lib/active-cashout";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { noteJustNow } from "@/lib/just-now";
import { useKeptReceipts } from "@/lib/kept-receipts";
import { touch } from "@/lib/touch";
import { CashoutApiError, CashoutLockedError, cashoutCall, formatNgn, newOrderId, prepareTransfer, problemText, signAndRun, useCashoutInfo, type CashoutInfo, type PreparedTransfer } from "@/lib/wallet-actions";
import { useBalances } from "@/lib/wallet-data";

const TITLE = "Cash out";

type LiveInfo = Extract<CashoutInfo, { available: true }>;
type Order = cashout.CashoutOrderView;
/** what an amount is in: the naira the bank gets, or the dollars that are sent */
type Kind = "ngn" | "stable";
type Step =
  | { name: "amount" }
  /** which bank, and the account in it */
  | { name: "bank" }
  /** the order exists and its rate is held; nothing has been sent yet */
  | { name: "review"; order: Order }
  /** the dollars were sent, or an earlier cash-out is being followed */
  | { name: "status"; order: Order };
type Lookup = { state: "checking" } | { state: "found"; account: cashout.BankAccountName; number: string } | { state: "problem"; text: string; again: boolean } | null;

/** Stop offering to send this close to the deadline: a transfer that lands late isn't paid out. */
const SAFETY_MARGIN_MS = 45_000;
const POLL_MS = 6_000;
/** an account number, and not a part of a longer one */
const TEN = /(?<!\d)\d{10}(?!\d)/;
/** A tap fills one in, in naira. */
const QUICK = [5_000n, 10_000n, 20_000n, 50_000n];

const dollars = (cents: bigint) => `$${cashout.fromHundredths(cents)}`;
const STRANDS = "That would leave less than $0.01 in your wallet, which the network doesn't allow. Change it by a cent.";
/** What the server says now. The transfer this phone made is remembered: the note about it may not have got there. */
const newer = (was: Order, now: Order): Order => ({ ...now, depositDigest: now.depositDigest ?? was.depositDigest });

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
}

const STATUS_TEXT: Record<Exclude<cashout.CashoutStatus, "paid">, { title: string; body: string }> = {
  awaiting_deposit: { title: "Waiting for your dollars to arrive", body: "This usually takes under a minute." },
  processing: { title: "Paying your bank", body: "Your dollars arrived. The naira is on its way to your account." },
  failed: { title: "The bank payout failed", body: "The payout provider returns your dollars to this wallet. If they aren't back within an hour, contact support." },
  expired: { title: "This cash-out ran out of time", body: "No dollars arrived within 10 minutes, so nothing was paid." },
};

export default function CashoutScreen() {
  const router = useRouter();
  const { address } = useAuth();
  const balances = useBalances(address);
  const info = useCashoutInfo(address);
  // Once it was there, an answer that goes missing doesn't take the screen from somebody half-way through.
  const live = useRef<LiveInfo | null>(null);
  if (info.data?.available) live.current = info.data;
  if (!address || !walletConfig) return <ToWelcome />;
  if (balances.isLoading || (info.isLoading && !live.current)) return <JobSkeleton tone="cashout" title={TITLE} />;
  if (!balances.data) {
    return (
      <JobStuck tone="cashout" title={TITLE} body="Your money isn't affected." onRetry={() => void balances.refetch()}>
        Couldn&apos;t load your wallet
      </JobStuck>
    );
  }
  if (!live.current) {
    return (
      <JobStuck tone="cashout" title={TITLE} body="Try again in a minute. Your money isn't affected." onRetry={() => void info.refetch()}>
        Cash-out isn&apos;t available for this wallet right now
      </JobStuck>
    );
  }
  // Only the coins the payout takes, so not SUI.
  const { coins } = live.current;
  const held = balances.data.filter((b) => {
    const coin = cashout.cashoutCoinFor(b.coin.symbol);
    return coin !== null && coins.includes(coin);
  });
  if (held.length === 0) {
    return (
      <JobStuck tone="cashout" title={TITLE} body="Get paid in either of them at your address." action={<Main label="Show my address" icon="down" onPress={() => router.replace("/receive" as never)} />}>
        You need USDC or USDSUI in this wallet to cash out to naira
      </JobStuck>
    );
  }
  return <CashOut key={address} address={address} info={live.current} held={held} sui={balances.data.some((b) => b.coin.symbol === "SUI" && b.total > 0n)} />;
}

/**
 * "Cash out": dollars in this wallet -> naira in a Nigerian bank account, as on
 * the web (apps/web/components/wallet-cashout.tsx).
 * amount -> bank -> review (the rate is held, 10 minutes to send) -> status.
 * The dollars go straight from the wallet to the payout provider's one-time
 * address for this order; ReeF never holds them.
 */
function CashOut({ address, info, held, sui }: { address: string; info: LiveInfo; held: wallet.WalletBalance[]; /** there is some SUI as well */ sui: boolean }) {
  const router = useRouter();
  const goHome = useHome();
  const qc = useQueryClient();
  const g = useGround();
  const { height } = useWindowDimensions();
  const short = useShort();
  const tiny = useTiny();
  const { passkeyWallet } = useAuth();
  const kept = useKeptReceipts(address);
  const { coin: asked } = useLocalSearchParams<{ coin?: string }>();

  const [symbol, setSymbol] = useState(() => (held.find((b) => b.coin.symbol === asked) ?? held.find((b) => b.total > 0n) ?? held[0]!).coin.symbol);
  /** what was typed, and in what: the order is made from this */
  const [kind, setKind] = useState<Kind>("ngn");
  const [amount, setAmount] = useState("");
  /** where the next figure goes: a tap on the other side moves it there, and changes nothing until something is typed */
  const [side, setSide] = useState<Kind>("ngn");
  const [bank, setBank] = useState<cashout.Bank | null>(null);
  const [changing, setChanging] = useState(false);
  const [number, setNumber] = useState("");
  const [lookup, setLookup] = useState<Lookup>(null);
  const [tries, setTries] = useState(0);
  const [step, setStep] = useState<Step>({ name: "amount" });
  const [doing, setDoing] = useState<null | "make" | "send" | "follow">(null);
  const busy = doing !== null;
  const [error, setError] = useState<string | null>(null);
  const [resumable, setResumable] = useState(() => activeCashout.get(address));
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [paused, setPaused] = useState(false);
  /** the dollars may have gone: nobody can say yet */
  const [maybe, setMaybe] = useState(false);
  const [sheet, setSheet] = useState<null | "earlier" | "receipt" | "share">(null);
  /** one id per distinct request, so a retry after a dropped connection can't make a second order */
  const pendingId = useRef<string | null>(null);
  /** the transfer of the order under review, once it has been built and tried out. It is kept: the same bytes can only ever run once */
  const [transfer, setTransfer] = useState<(PreparedTransfer & { id: string }) | null>(null);
  const [round, setRound] = useState(0);

  // The name on the account, looked up by itself once the bank and all ten digits are in. No
  // prompt for this: the name on a bank account says nothing about a wallet.
  useEffect(() => {
    if (!bank || !cashout.isAccountNumber(number)) return setLookup(null);
    let stale = false;
    setLookup({ state: "checking" });
    // A short pause, so a pasted or corrected number is looked up once.
    const wait = setTimeout(async () => {
      try {
        const { account } = await cashoutCall(null, address, { action: "verify-bank", bankCode: bank.code, accountNumber: number });
        if (!stale) setLookup({ state: "found", account, number });
      } catch (e) {
        // Asking again only helps when it wasn't the account that was wrong.
        if (!stale) setLookup({ state: "problem", text: problemText(e, "cash-out"), again: !(e instanceof CashoutApiError && e.status === 400) });
      }
    }, 450);
    return () => {
      stale = true;
      clearTimeout(wait);
    };
  }, [address, bank, number, tries]);

  // The time the rate is held for, only while it matters.
  useEffect(() => {
    if (step.name !== "review") return;
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [step.name]);

  // Follow an order until it is paid, failed or out of time. Never prompts: if the confirmation ran out it pauses.
  const order = step.name === "status" ? step.order : null;
  const over = order !== null && cashout.isTerminal(order.status);
  const orderId = order?.id ?? null;
  useEffect(() => {
    if (!orderId || over || paused) return;
    const timer = setInterval(async () => {
      try {
        const r = await cashoutCall(passkeyWallet, address, { action: "get", orderId }, { quiet: true });
        setStep((s) => (s.name === "status" && s.order.id === r.order.id ? { name: "status", order: newer(s.order, r.order) } : s));
      } catch (e) {
        if (e instanceof CashoutLockedError) setPaused(true);
        // anything else: keep what is on the screen and try again on the next tick
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [orderId, over, paused, address, passkeyWallet]);

  // Over: nothing to come back to, and the wallet's numbers have changed.
  useEffect(() => {
    if (!orderId || !over) return;
    if (activeCashout.get(address) === orderId) activeCashout.set(address, null);
    setResumable((id) => (id === orderId ? null : id));
    void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
    void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
  }, [orderId, over, address, qc]);

  const selected = held.find((b) => b.coin.symbol === symbol) ?? held[0]!;
  const coin = selected.coin;
  const amountOf = (base: bigint) => `${wallet.formatAmount(base, coin.decimals, coin.decimals)} ${coin.symbol}`;
  const min = BigInt(info.minCents);
  const max = BigInt(info.maxCents);
  const have = selected.total / 10n ** BigInt(coin.decimals - 2);
  const most = cashout.centsToSpend(selected, max);
  /** Part of a cent would be stranded, and there is no SUI to pay an ordinary fee with instead. */
  const strands = (base: bigint) => !sui && wallet.crumbsLeft(selected, base) > 0n;

  // What was typed means this much on the other side, at today's rate, which isn't held yet.
  let typed: bigint | null = null;
  try {
    typed = amount ? cashout.toHundredths(amount.replace(/\.$/, "")) : null;
  } catch {
    typed = null;
  }
  if (typed === 0n) typed = null;
  const cents = typed === null ? null : kind === "stable" ? typed : info.rate ? cashout.centsForNgn(typed, info.rate) : null;
  const kobo = typed === null ? null : kind === "ngn" ? typed : info.rate ? cashout.koboForCents(typed, info.rate) : null;
  const little = cents !== null && cents < min;
  const problem = cents === null ? null : little ? `The smallest cash-out is ${dollars(min)}.` : cents > max ? `The most you can cash out at once is ${dollars(max)}.` : cents > have ? `You only have ${amountOf(selected.total)}.` : kind === "stable" && strands(cents * 10n ** BigInt(coin.decimals - 2)) ? STRANDS : null;
  const ready = typed !== null && problem === null;
  const account = lookup?.state === "found" && lookup.number === number && lookup.account.bankCode === bank?.code ? lookup.account : null;

  /** Something else is being asked for now. */
  const changed = () => {
    setError(null);
    pendingId.current = null;
  };
  const set = (what: Kind, v: string) => {
    setKind(what);
    setAmount(v);
    changed();
  };

  async function run(what: NonNullable<typeof doing>, work: () => Promise<void>) {
    setError(null);
    setDoing(what);
    try {
      await work();
    } catch (e) {
      touch.wrong();
      setError(problemText(e, "cash-out"));
    } finally {
      setDoing(null);
    }
  }

  const create = () =>
    run("make", async () => {
      if (!bank || !account || typed === null || problem) throw new Error(problem ?? "Check the bank account first.");
      const r = await cashoutCall(passkeyWallet, address, {
        action: "create",
        orderId: (pendingId.current ??= newOrderId()),
        coin: cashout.cashoutCoinFor(coin.symbol)!,
        amountKind: kind,
        amount: cashout.fromHundredths(typed),
        bankCode: bank.code,
        accountNumber: number,
      });
      // The server has checked the provider's answer; check again here before any money moves.
      if (normalizeStructTag(r.order.coinType) !== normalizeStructTag(coin.type)) throw new Error("This order asks for a different coin. Nothing was sent.");
      if (BigInt(r.order.amountStable) > selected.total) throw new Error(`This cash-out needs ${amountOf(BigInt(r.order.amountStable))} and you have ${amountOf(selected.total)}. Try a smaller amount.`);
      // Naira are turned into cents by the server, so this is only known now.
      if (strands(BigInt(r.order.amountStable))) throw new Error(STRANDS);
      activeCashout.set(address, r.order.id);
      setResumable(null);
      setMaybe(false);
      setNowMs(Date.now());
      setStep({ name: "review", order: r.order });
    });
  /** The time ran out before anything was sent: the same again, at the rate there is now. */
  const renew = () => {
    changed();
    return create();
  };

  // Built as soon as there is an order, so the fee that is shown is the real one, the button signs exactly what was tried and the passkey prompt follows the tap at once.
  const reviewing = step.name === "review" ? step.order : null;
  useEffect(() => {
    if (!reviewing) return;
    // The same order again, after a look back at the bank: what may still arrive is kept.
    if (transfer?.id === reviewing.id && wallet.mayArrive(transfer.bytes)) return;
    let stale = false;
    setTransfer(null);
    prepareTransfer(address, coin, BigInt(reviewing.amountStable), reviewing.depositAddress).then(
      (built) => !stale && setTransfer({ ...built, id: reviewing.id }),
      (e) => !stale && setError(problemText(e, "cash-out")),
    );
    return () => {
      stale = true;
    };
    // The balances are read again and again: only another order, or another try at it, is a reason to build again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewing?.id, round]);

  const sendDollars = (o: Order, { bytes }: PreparedTransfer) =>
    run("send", async () => {
      if (!passkeyWallet) return;
      let digest: string;
      try {
        ({ digest } = await signAndRun(passkeyWallet, bytes, "send", "The transfer failed on the network. Nothing was sent.", `cashout:${o.id}`, cashout.sendBy(o)));
      } catch (e) {
        if (wallet.mayArrive(bytes)) {
          // A prompt closed on a second try says nothing about the first.
          if (e instanceof wallet.MaybeSentError) setMaybe(true);
          else if (e instanceof wallet.NotArrivedError) setMaybe(false);
        } else {
          // Nothing will come of it: what was built may be spent or out of date now.
          setMaybe(false);
          setRound((n) => n + 1);
        }
        throw e;
      } finally {
        // Whatever came of it: a failed transfer still pays its fee, and a lost answer may hide one that worked.
        void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
        void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
      }
      pendingId.current = null;
      setMaybe(false);
      setPaused(false);
      setStep({ name: "status", order: { ...o, depositDigest: digest } });
      // The server is told, and nobody waits for it: the transfer is what counts, and the status is asked for again anyway.
      // The tap was spent on the transfer, so this must not prompt.
      void cashoutCall(passkeyWallet, address, { action: "deposit", orderId: o.id, digest }, { quiet: true }).then(
        (r) => setStep((s) => (s.name === "status" && s.order.id === r.order.id ? { name: "status", order: newer(s.order, r.order) } : s)),
        () => undefined,
      );
    });

  const follow = (id: string) =>
    run("follow", async () => {
      try {
        const r = await cashoutCall(passkeyWallet, address, { action: "get", orderId: id });
        setPaused(false);
        setStep((s) => ({ name: "status", order: "order" in s ? newer(s.order, r.order) : r.order }));
      } catch (e) {
        // One that can no longer be read isn't worth offering again.
        if (e instanceof CashoutApiError && e.status === 404) {
          activeCashout.set(address, null);
          setResumable(null);
        }
        throw e;
      }
    });

  const home = () => {
    if (order && !over && (order.depositDigest || order.status === "processing")) noteJustNow(`${formatNgn(order.amountNgn)} is on its way to your bank`);
    goHome();
  };
  /** From the start, to the same account. */
  const again = () => {
    set("ngn", "");
    setSide("ngn");
    setStep({ name: "amount" });
  };
  /** Back to the bank, with everything typed still there. Nothing was sent for this order: it simply runs out. */
  const drop = () => {
    // One whose time is up isn't offered again.
    if (step.name === "review" && step.order.expiresAtMs - Date.now() <= SAFETY_MARGIN_MS) pendingId.current = null;
    activeCashout.set(address, null);
    setError(null);
    setStep({ name: "bank" });
  };

  const rehearsal = info.mode === "mock" ? <Notice>{walletConfig!.network === "mainnet" ? "Rehearsal mode: no bank is paid and no naira moves. The dollars you send are real and go to ReeF's test address." : "Rehearsal mode: no bank is paid and no naira moves. Test money only."}</Notice> : null;
  const preview = passkeyWallet ? null : (
    <T w="bold" size={15}>
      Preview only: open your wallet with its passkey to cash out.
    </T>
  );
  const earlier = <Pill label="Earlier ones" onPress={() => setSheet("earlier")} />;
  /** The bank's own sign: the one that was picked, for a provider may call it something else. */
  const sign = (o: Order, size: number) => (bank && cashout.isAccountNumber(number) && o.accountNumberMasked.endsWith(number.slice(-4)) ? <BankBadge bank={bank} size={size} /> : <BankByName name={o.bankName} size={size} />);

  // Each step is drawn in the same place, so that the next one comes in where the last one was.
  const screen = (): ReactNode => {
    if (step.name === "status") {
      const o = step.order;
      const r = cashout.receiptOf(o);

      // ---- it was paid ----
      if (o.status === "paid") {
        return (
          <Finished
            tone="cashout"
            word="Paid"
            amount={bigNaira(r.naira)}
            title={`${r.naira} paid to your bank`}
            detail={
              <>
                <T size={17} lh={1.35}>
                  to{" "}
                  <T w="black" size={17}>
                    {r.name}
                  </T>
                  {` at ${r.bank}${r.took ? `, in ${r.took.long}` : ""}.`}
                </T>
                {rehearsal ? <View style={{ marginTop: 16 }}>{rehearsal}</View> : null}
              </>
            }
            justNow={`${r.naira} sent to your bank just now`}
            extra={
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Quiet icon="receipt" label="Receipt" onPress={() => setSheet("receipt")} style={{ flex: 1 }} />
                <Quiet icon="share" label="Share" onPress={() => setSheet("share")} style={{ flex: 1 }} />
              </View>
            }
          />
        );
      }

      // ---- on its way, or not ----
      const text = STATUS_TEXT[o.status];
      const sent = o.depositDigest !== null || o.status === "processing";
      const body = over
        ? (o.status === "expired" && sent && r.note) || text.body
        : sent
          ? `${text.body} You can leave this screen: come back to Cash out to see where it is.`
          : "If your dollars left this wallet, this moves on by itself. If they didn't, nothing is taken and it simply runs out.";
      return (
        <Job
          tone="cashout"
          title={TITLE}
          step={`status-${o.id}-${over}`}
          onBack={home}
          top={
            <View style={{ flexGrow: 1, justifyContent: "center", paddingBottom: 8 }}>
              {over ? null : (
                <>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 20 }}>
                    <CoinIcon symbol={o.coin.toUpperCase()} size={76} />
                    <Way fast={o.status === "processing"} />
                    {sign(o, 76)}
                  </View>
                  <Big text={r.nairaWhole} small={r.nairaKobo} max={150} />
                </>
              )}
              <StepIn id={o.status} style={over ? undefined : { marginTop: 10 }}>
                <Sentence size={over ? 46 : 32}>{text.title}</Sentence>
                <T size={17} lh={1.35} accessibilityLiveRegion="polite" style={{ marginTop: 12 }}>
                  {body}
                </T>
              </StepIn>
              <View style={{ marginTop: 14 }}>
                <Fact label="To" note={`${r.bank} ${r.account}`}>
                  {r.name}
                </Fact>
                <Fact label={r.paidLabel} last={!over}>
                  {r.dollars}
                </Fact>
                {over ? (
                  <Fact label="Reference" last>
                    <T w="monoBold" size={16} selectable>
                      {r.reference}
                    </T>
                  </Fact>
                ) : null}
              </View>
              {rehearsal ? <View style={{ marginTop: 10 }}>{rehearsal}</View> : null}
            </View>
          }
          foot={
            <>
              {error ? <Wrong>{error}</Wrong> : null}
              {paused && !over ? <Quiet label="Confirm it's you to keep following this" disabled={busy} onPress={() => void follow(o.id)} /> : null}
              <Main label="Back to wallet" onPress={home} />
              {over ? <Quiet label={sent ? "Cash out again" : "Start again"} onPress={again} /> : null}
            </>
          }
        />
      );
    }

    // ---- check it, and send ----
    if (step.name === "review") {
      const o = step.order;
      const left = o.expiresAtMs - nowMs;
      const sending = doing === "send";
      // While it is being sent nobody can say that nothing was.
      const late = !sending && left <= SAFETY_MARGIN_MS;
      const time = sending ? "Sending…" : late ? "Time is up" : `Rate held for ${clock(left)}`;
      const built = transfer?.id === o.id ? transfer : null;
      const share = Math.max(0, Math.min(1, left / Math.max(1, o.expiresAtMs - o.createdAtMs)));
      const cost = amountOf(BigInt(o.amountStable));
      return (
        <Job
          tone="cashout"
          title="Check and cash out"
          step="review"
          onBack={maybe ? home : drop}
          held={busy}
          top={
            <>
              <T w="bold" size={17}>
                Your bank gets
              </T>
              <Big {...bigNaira(formatNgn(o.amountNgn))} max={190} style={{ marginTop: 2 }} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 9, marginTop: 8 }}>
                <CoinIcon symbol={coin.symbol} size={26} />
                <T w="bold" size={17}>{`You send ${cost}`}</T>
              </View>
              {/* the time that is left, running out */}
              <View accessible accessibilityRole="timer" accessibilityLabel={time} style={{ marginTop: 16, height: 48, borderRadius: 24, overflow: "hidden", justifyContent: "center", backgroundColor: late ? "#86150b" : "rgba(21,21,26,0.10)" }}>
                {late ? null : <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: `${share * 100}%`, backgroundColor: "rgba(21,21,26,0.15)" }} />}
                <T w="black" size={16.5} color={late ? "onInk" : "ink"} style={{ paddingHorizontal: 20 }}>
                  {time}
                </T>
              </View>
            </>
          }
          foot={
            <>
              {preview}
              {error ? <Wrong>{error}</Wrong> : null}
              {late ? (
                maybe ? null : <Main label={doing === "make" ? "Getting your rate…" : "Start again"} busy={doing === "make"} disabled={!passkeyWallet || busy} onPress={() => void renew()} />
              ) : (
                <Main
                  label={sending ? "Sending…" : error ? "Try again" : built ? `Send ${cost}` : "Getting ready…"}
                  busy={sending || !(built || error)}
                  disabled={!passkeyWallet || busy}
                  onPress={() => {
                    if (built) return void sendDollars(o, built);
                    setError(null);
                    setRound((n) => n + 1);
                  }}
                />
              )}
              {maybe ? <Quiet label="See where it is" disabled={busy} onPress={() => void follow(o.id)} /> : null}
            </>
          }
        >
          <Name>To</Name>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 22, padding: 16, backgroundColor: g.field }}>
            {sign(o, 56)}
            <View style={{ flex: 1 }}>
              <T w="black" size={22} lh={1.1}>
                {o.accountName}
              </T>
              <T size={15} color="soft" style={{ marginTop: 3 }}>{`${o.bankName} •••• ${o.accountNumberMasked.slice(-4)}`}</T>
            </View>
          </View>
          <View style={{ marginTop: 8 }}>
            <Fact label="Rate">{`${formatNgn(Number(o.rate).toFixed(2))} per $1`}</Fact>
            <Fact label="Network fee" last>
              {!built ? "Checking…" : built.fee ? `${wallet.formatAmount(built.fee, 9, 6)} SUI` : "None"}
            </Fact>
          </View>
          {maybe ? null : (
            <T w={late ? "bold" : "medium"} size={15} color={late ? "danger" : "soft"}>
              {late ? "There isn't enough time left to send safely. Start again to get a fresh rate; nothing has been sent." : "Check the account name. Once the dollars are sent this can't be undone."}
            </T>
          )}
          {rehearsal ? <View style={{ marginTop: 14 }}>{rehearsal}</View> : null}
        </Job>
      );
    }

    // ---- which bank, and the account in it ----
    if (step.name === "bank") {
      const choosing = !bank || changing;
      const gets = kobo === null ? null : bigNaira(formatNgn(cashout.fromHundredths(kobo)));
      return (
        <Job
          tone="cashout"
          title={TITLE}
          step="bank"
          held={busy}
          onBack={() => {
            setError(null);
            if (bank && changing) setChanging(false);
            else setStep({ name: "amount" });
          }}
          top={
            <>
              <T w="bold" size={17}>
                {gets ? (kind === "ngn" ? "Your bank gets" : "Your bank gets about") : "You send"}
              </T>
              <Big {...(gets ?? { text: `$${amount}` })} max={tiny ? 76 : 104} style={{ marginTop: 2 }} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 9, marginTop: 6 }}>
                <CoinIcon symbol={coin.symbol} size={26} />
                <T w="bold" size={17} style={{ flex: 1 }}>
                  {cents === null ? "You see what that takes before anything is sent." : gets ? `You send ${kind === "ngn" ? "about " : ""}${cashout.fromHundredths(cents)} ${coin.symbol}` : "You see the rate before anything is sent."}
                </T>
              </View>
            </>
          }
          foot={
            choosing ? undefined : (
              <>
                {preview}
                {error || problem ? <Wrong>{(error ?? problem)!}</Wrong> : null}
                <Main label={busy ? "Getting your rate…" : "Continue"} busy={busy} disabled={!passkeyWallet || !ready || !account} onPress={() => void create()} />
              </>
            )
          }
        >
          <StepIn id={choosing ? "list" : "number"}>
            {choosing ? (
              <>
                <Name>Which bank?</Name>
                <BankPicker
                  onPick={(b) => {
                    if (b.code !== bank?.code) changed();
                    setBank(b);
                    setChanging(false);
                  }}
                />
              </>
            ) : (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: g.field }}>
                  <BankBadge bank={bank} size={50} />
                  <T w="black" size={21} style={{ flex: 1 }}>
                    {bank.name}
                  </T>
                  <Pill label="Change" disabled={busy} onPress={() => setChanging(true)} />
                </View>
                <Name aside="10 digits" style={{ marginTop: 18 }}>
                  Account number
                </Name>
                <Field
                  mono
                  autoFocus={!number}
                  editable={!busy}
                  accessibilityLabel="Account number, 10 digits"
                  keyboardType="number-pad"
                  autoComplete="off"
                  importantForAutofill="no"
                  placeholder="0000000000"
                  value={number}
                  onChangeText={(v) => {
                    const digits = v.replace(/\D/g, "").slice(0, 10);
                    setNumber(digits);
                    changed();
                    // All ten: the keyboard makes way for the name on the account.
                    if (digits.length === 10 && digits !== number) Keyboard.dismiss();
                  }}
                  style={{ fontFamily: number ? FAMILY.monoBold : FAMILY.mono, fontSize: 24, letterSpacing: 2.6 }}
                  right={
                    number ? undefined : (
                      <Round
                        icon="paste"
                        label="Paste"
                        onPress={() =>
                          void Clipboard.getStringAsync().then((v) => {
                            // Out of a whole message, too: "0123456789 GTBank, Ada Obi", or "012 345 6789".
                            const found = (TEN.exec(v) ?? TEN.exec(v.replace(/(\d)[ -](?=\d)/g, "$1")))?.[0];
                            if (!found) return setError("There is no 10-digit account number in what you copied.");
                            Keyboard.dismiss();
                            setNumber(found);
                            changed();
                          })
                        }
                      />
                    )
                  }
                />
                {account ? (
                  <StepIn id={`${account.bankCode}-${number}`} always style={{ marginTop: 12 }}>
                    <OnTone tone="safe">
                      <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 22, padding: 16, backgroundColor: paintOf("safe") }}>
                        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#15151a", alignItems: "center", justifyContent: "center" }}>
                          <Glyph name="check" size={22} width={3.2} color={paintOf("safe")} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <T w="black" size={20} lh={1.12}>
                            {account.accountName}
                          </T>
                          <T size={14.5} style={{ marginTop: 2 }}>{`${account.bankName} •••• ${number.slice(-4)}`}</T>
                        </View>
                      </View>
                    </OnTone>
                  </StepIn>
                ) : lookup?.state === "checking" ? (
                  <View accessible accessibilityLabel="Checking the account" style={{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 22, padding: 16, marginTop: 12, backgroundColor: g.field }}>
                    <Bone width={44} height={44} radius={22} />
                    <View style={{ flex: 1, gap: 8 }}>
                      <Bone width="64%" height={18} radius={9} />
                      <Bone width="40%" height={13} />
                    </View>
                  </View>
                ) : lookup?.state === "problem" ? (
                  <>
                    <Found bad>{lookup.text}</Found>
                    {lookup.again ? <Pill label="Try again" onPress={() => setTries((n) => n + 1)} style={{ alignSelf: "flex-start", marginTop: 10 }} /> : null}
                  </>
                ) : (
                  <Found>The name on the account shows here to confirm it.</Found>
                )}
                {account ? (
                  <T size={15} color="soft" style={{ marginTop: 12 }}>
                    Next you confirm it&apos;s you, then see the exact rate. Nothing is sent until you approve it there.
                  </T>
                ) : null}
                {rehearsal ? <View style={{ marginTop: 14 }}>{rehearsal}</View> : null}
              </>
            )}
          </StepIn>
        </Job>
      );
    }

    // One left half-way, unless this phone has since heard how it ended.
    const left = Object.values(kept).find((o) => o.id === resumable);
    const waiting = resumable && !(left && cashout.isTerminal(left.status)) ? resumable : null;
    const about = left ? `${formatNgn(left.amountNgn)} to ${cashout.receiptOf(left).name}` : null;

    // ---- nothing to cash out ----
    const swaps = sui && walletConfig!.network === wallet.SWAP_NETWORK;
    if (held.every((b) => b.total === 0n)) {
      return (
        <Job
          tone="cashout"
          title={TITLE}
          step="none"
          right={earlier}
          top={
            <View style={{ flexGrow: 1, justifyContent: "flex-end", paddingBottom: 8 }}>
              <Sentence size={46}>{waiting ? "You have a cash-out in progress" : "You have no dollars to cash out yet"}</Sentence>
              <T size={17} lh={1.35} style={{ marginTop: 14 }}>
                {waiting ? (about ?? "See where your naira is.") : `${swaps ? "Swap some of your SUI for USDC first, or get paid in dollars." : "Get paid in USDC or USDSUI first."}${info.rate ? ` Today ${formatNgn(info.rate.toFixed(2))} reaches your bank for every $1.` : ""}`}
              </T>
            </View>
          }
          foot={
            <>
              {error ? <Wrong>{error}</Wrong> : null}
              {waiting ? <Main label="See where it is" busy={busy} disabled={!passkeyWallet} onPress={() => void follow(waiting)} /> : swaps ? <Main label="Swap SUI to USDC" icon="swap" onPress={() => router.push("/swap" as never)} /> : null}
              {swaps || waiting ? <Quiet label="Get paid in dollars" icon="down" onPress={() => router.push("/receive" as never)} /> : <Main label="Get paid in dollars" icon="down" onPress={() => router.push("/receive" as never)} />}
            </>
          }
        />
      );
    }

    // ---- the amount, in naira or in dollars ----
    const naira = kind === "ngn" ? amount : kobo !== null ? cashout.fromHundredths(kobo) : typed ? null : "";
    const sends = kind === "stable" ? amount : cents !== null ? cashout.fromHundredths(cents) : typed ? null : "";
    /** the figure at the caret wasn't typed: the first key starts it afresh, or clears it */
    const workedOut = side !== kind && typed !== null;
    /** no room on the smallest screens for a line of its own */
    const beside = tiny && held.length === 1;
    const all = () => set("stable", cashout.fromHundredths(most));
    const quick = info.rate ? QUICK.map((n) => n * 100n).filter((k) => cashout.centsForNgn(k, info.rate!) >= min && cashout.centsForNgn(k, info.rate!) <= most) : [];
    return (
      <Job
        tone="cashout"
        title={TITLE}
        step="amount"
        right={earlier}
        top={
          <>
            <T w="bold" size={17}>
              You get
            </T>
            <Side label="Naira to receive" sign="₦" value={naira} on={side === "ngn"} max={tiny ? 76 : short ? 96 : 112} onPress={() => setSide("ngn")} />
            <View style={{ flexDirection: "row", gap: 12, marginTop: 10 }}>
              <T w="bold" size={15} color={problem && !little ? "danger" : "ink"} accessibilityLiveRegion="polite" style={{ flex: 1 }}>
                {problem ?? (info.rate ? `${formatNgn(info.rate.toFixed(2))} per $1 today` : "Today's rate isn't available right now.")}
              </T>
              {tiny && most >= min ? (
                <Tap feel="choose" hitSlop={14} accessibilityLabel="Max" onPress={all}>
                  <T w="bold" size={15} style={{ textDecorationLine: "underline" }}>
                    Max
                  </T>
                </Tap>
              ) : null}
            </View>
            {tiny || (waiting && height < 850) ? null : (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                {quick.slice(-3).map((k) => (
                  <Pill
                    key={k.toString()}
                    on={kobo === k && kind === "ngn"}
                    label={formatNgn(cashout.fromHundredths(k)).slice(0, -3)}
                    onPress={() => {
                      set("ngn", (k / 100n).toString());
                      setSide("ngn");
                    }}
                    style={EVEN}
                  />
                ))}
                {most >= min ? <Pill on={cents === most && kind === "stable"} label="Max" onPress={all} style={EVEN} /> : null}
              </View>
            )}
          </>
        }
        foot={
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            <Pad value={workedOut ? "1" : side === kind ? amount : ""} onValue={(v) => set(side, workedOut ? v.slice(1).replace(/^\./, "0.") : v)} disabled={busy} />
            <Main label={ready ? "Next: your bank" : "Continue"} disabled={!ready || busy} onPress={() => setStep({ name: "bank" })} />
          </>
        }
      >
        {waiting ? (
          <OnTone tone="cashout">
            <Tap scale={0.98} disabled={busy} onPress={() => void follow(waiting)} style={{ borderRadius: 22, paddingHorizontal: 16, paddingVertical: tiny ? 11 : 16, marginBottom: 14, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: paintOf("cashout") }}>
              <View style={{ flex: 1 }}>
                <T w="black" size={17} track={-0.02} lh={1.2}>
                  You have a cash-out in progress
                </T>
                {tiny ? null : (
                  <T size={15} numberOfLines={1}>
                    {about ?? "See where it is."}
                  </T>
                )}
              </View>
              <Glyph name="go" size={22} />
            </Tap>
          </OnTone>
        ) : null}
        {beside ? null : (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 2 }}>
            <T w="bold" size={16}>
              You send
            </T>
            {held.length > 1 ? (
              <Choice
                label="Coin to cash out"
                value={coin.symbol}
                options={held.map((b) => ({ value: b.coin.symbol, show: b.coin.symbol, icon: <CoinIcon symbol={b.coin.symbol} size={26} ring={b.coin.symbol === coin.symbol ? g.ink : g.muted} /> }))}
                onChange={(v) => {
                  setSymbol(v);
                  changed();
                }}
              />
            ) : (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <CoinIcon symbol={coin.symbol} size={24} />
                <T w="bold" size={15}>
                  {coin.symbol}
                </T>
              </View>
            )}
          </View>
        )}
        <Side label={`${coin.symbol} to send`} sign="$" value={sends} on={side === "stable"} max={tiny ? 36 : height < 850 || waiting ? 44 : 62} aside={`${beside ? "You send\n" : ""}You have ${amountOf(selected.total)}`} onPress={() => setSide("stable")} />
      </Job>
    );
  };

  const paid = order?.status === "paid" ? order : null;
  return (
    <>
      {screen()}
      <EarlierCashouts
        address={address}
        open={sheet === "earlier"}
        onClose={() => setSheet(null)}
        onFollow={(o) => {
          setSheet(null);
          setPaused(false);
          setStep({ name: "status", order: o });
        }}
      />
      <ReceiptSheet order={sheet === "receipt" ? paid : null} onClose={() => setSheet(null)} />
      {paid ? <SharePicture order={paid} open={sheet === "share"} onClose={() => setSheet(null)} /> : null}
    </>
  );
}
