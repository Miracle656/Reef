"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { payRequest, shop, wallet } from "@umbra/core";
import { useNewestActivity } from "@/lib/pay-request";
import { createOrder, orderAction, useMyShop, useOrder } from "@/lib/shop";
import { sendErrorMessage, walletClient } from "@/lib/wallet";
import { CoinIcon } from "./coin-icon";
import { CopyWide } from "./copy-button";
import { Big, BigInput, BigTick, Choice, GLYPH, Glyph, Job, JobEnd, Name, Tabs, ToneLink, Wrong, bigCoin } from "./job";
import { ReefMark } from "./reef-mark";
import { Button, Input, Spinner } from "./ui";

type Mode = "address" | "request";
const MODES = [
  { value: "address", show: "My address" },
  { value: "request", show: "Request an amount" },
] as const;

/** A code as large as the colour allows. Always dark on white, whatever the theme, so every scanner reads it. */
function Code({ value, label, small = false }: { value: string; label: string; /** leaves more of a phone's screen for what is under it */ small?: boolean }) {
  return (
    <div className={`relative mx-auto w-full rounded-[32px] bg-white p-5 md:p-6 ${small ? "max-w-[296px] @3xl:max-w-[380px]" : "max-w-[380px]"}`}>
      <QRCodeSVG value={value} size={320} bgColor="#ffffff" fgColor="#15151a" level="Q" aria-label={label} className="block h-auto w-full" />
      {/* Small enough that the code's own spare parts stand in for what it covers. */}
      <span aria-hidden className="absolute left-1/2 top-1/2 grid w-[19%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[26%] bg-white p-[2.2%] text-[#15151a]">
        <ReefMark tone="current" size={100} className="h-auto w-full" />
      </span>
    </div>
  );
}

/**
 * "Receive": the account's address as text and as a QR code, or a request for
 * an exact amount, which is what a shop shows a customer.
 */
export function WalletReceive({ address, config }: { address: string; config: wallet.WalletConfig }) {
  const [mode, setMode] = useState<Mode>("address");
  const [switched, setSwitched] = useState(false);
  const pick = (m: Mode) => {
    setSwitched(true);
    setMode(m);
  };
  const modes = <Tabs label="How to get paid" options={MODES} value={mode} onChange={pick} hold={switched} />;
  return mode === "address" ? <AddressPanel address={address} config={config} modes={modes} /> : <RequestPanel address={address} config={config} modes={modes} />;
}

function AddressPanel({ address, config, modes }: { address: string; config: wallet.WalletConfig; modes: ReactNode }) {
  const symbols = config.coins.map((c) => c.symbol);
  const coins = symbols.length > 1 ? `${symbols.slice(0, -1).join(", ")} or ${symbols[symbols.length - 1]}` : symbols[0];
  const test = config.network === "testnet";
  // Four at a time, the way anyone reads out a long number. Copying it gives the plain address.
  const [first = "", ...rest] = address.slice(2).match(/.{1,4}/g) ?? [];
  const parts = [`0x${first}`, ...rest];
  return (
    <Job
      tone="receive"
      title="Receive"
      step="address"
      top={
        <>
          {modes}
          <div className="mt-4">
            <Code small value={address} label="Your wallet address as a QR code" />
          </div>
          <div className="mt-4 flex">
            <CopyWide value={address}>Copy my address</CopyWide>
          </div>
        </>
      }
    >
      <p className="text-[19px] font-black leading-[1.15] tracking-[-0.025em]">
        Share this address to get paid in {coins}
        {test ? " on Sui testnet" : " on Sui"}.
      </p>
      <p className="mt-2 text-[16px] leading-snug text-ink-soft">
        {test
          ? "This is test money. Send only Sui testnet coins here."
          : "Use the Sui network only. Money sent to this address on another network (Ethereum, Base, BNB, Solana) can't be recovered."}
      </p>
      <div className="mt-7">
        <Name>Your address</Name>
      </div>
      <p aria-label={address} className="flex flex-wrap gap-x-2.5 gap-y-1 font-mono text-[17px] font-bold leading-snug">
        {parts.map((part, i) => (
          <span key={i} aria-hidden className={i === 0 || i === parts.length - 1 ? "" : "opacity-60"}>
            {part}
          </span>
        ))}
      </p>
    </Job>
  );
}

/** A request on the screen: what was asked, and what this wallet held of that coin when it went up. */
type Asked = {
  req: payRequest.PayRequest;
  since: number;
  before: bigint;
  /** the order kept on ReeF's server for this request; null when it couldn't be made and the link itself carries the request */
  orderId: string | null;
};
type Step = { name: "form" } | ({ name: "waiting" } & Asked) | ({ name: "paid"; at: number } & Asked);

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/**
 * Ask for an exact amount: type it, show the code, and the screen says "Paid"
 * when the money lands. The code is a link to ReeF's pay page with the amount
 * filled in; the customer still checks and approves it on their own phone.
 */
function RequestPanel({ address, config, modes }: { address: string; config: wallet.WalletConfig; modes: ReactNode }) {
  const qc = useQueryClient();
  const myShop = useMyShop(address);
  // Dollars first: that is what a price is in.
  const coins = [...config.coins].sort((a, b) => Number(b.stable) - Number(a.stable));
  const [symbol, setSymbol] = useState(coins[0]?.symbol ?? "");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const coin = coins.find((c) => c.symbol === symbol) ?? coins[0];
  const waiting = step.name === "waiting" ? step : null;
  const paid = step.name === "paid" ? step : null;

  const held = async (c: wallet.WalletCoin) => (await wallet.getWalletBalances(walletClient!, address, [c]))[0]?.total ?? 0n;

  // While the code is up, look at the balance every couple of seconds: that is the quickest way to know.
  const watch = useQuery({
    queryKey: ["pay-request-watch", address, waiting?.req.coin.symbol, waiting?.since],
    enabled: Boolean(waiting && walletClient),
    refetchInterval: 2_500,
    gcTime: 0,
    queryFn: () => held(waiting!.req.coin),
  });
  /** what the balance says since the code went up: this payment, more money than it, or nothing yet */
  const came = waiting && watch.data !== undefined ? payRequest.balanceSays(waiting.before, watch.data, waiting.req.amount) : null;
  useEffect(() => {
    // Without an order, exactly this amount arriving is all there is to go by. With one, "paid" is the order being paid.
    if (!waiting || waiting.orderId || came !== "paid") return;
    setStep({ ...waiting, name: "paid", at: Date.now() });
    void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
    void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
  }, [waiting, came, qc]);

  // The order itself: a ReeF payer's wallet marks it paid the moment it pays.
  const order = useOrder(waiting?.orderId ?? null, waiting ? 2_000 : false);
  /** money came in, and whether it is this payment is being looked up */
  const [checking, setChecking] = useState(false);
  const total = watch.data?.toString();
  useEffect(() => {
    // Money came in, from anybody. A payment from another wallet says nothing to ReeF, so ask the server to
    // find it, or the history when there is no order. Again from the start each time the balance changes.
    if (!came || !waiting) return;
    const id = waiting.orderId;
    let stopped = false;
    let tries = 0;
    let next: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      // Two minutes on it was somebody else's money. The code is still up, so go on looking, less often.
      const slowly = tries++ >= 40;
      setChecking(!slowly);
      if (id) {
        const now = await orderAction(id, "check").catch(() => null);
        if (stopped) return;
        if (now && now.status !== "open") return void qc.setQueryData(["shop", "order", id], now);
      } else await qc.refetchQueries({ queryKey: ["wallet-activity-newest"], type: "active" });
      if (!stopped) next = setTimeout(look, slowly ? 12_000 : 3_000);
    };
    void look();
    return () => {
      stopped = true;
      clearTimeout(next);
      setChecking(false);
    };
  }, [came, total, waiting?.orderId, waiting?.since, qc]);
  useEffect(() => {
    if (!waiting?.orderId || order.data?.id !== waiting.orderId || order.data.status !== "paid") return;
    setPayment({ for: waiting.since, digest: order.data.payDigest!, from: order.data.payer });
    setStep({ ...waiting, name: "paid", at: Date.now() });
    void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
    void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
    void qc.invalidateQueries({ queryKey: ["shop", "sales"] });
  }, [waiting, order.data, qc]);

  // The history says who paid and gives the receipt; it trails the balance by a few seconds.
  const [payment, setPayment] = useState<{ for: number; digest: string; from: string | null } | null>(null);
  const found = paid && payment?.for === paid.since ? payment : null;
  const newest = useNewestActivity(address, paid && !found ? 4_000 : 45_000);
  useEffect(() => {
    const ask = paid ?? (waiting && !waiting.orderId && came ? waiting : null);
    if (!ask || found || !newest.data) return;
    const hit = payRequest.findPayment(newest.data.items, ask.req, ask.since);
    if (!hit) return;
    setPayment({ for: ask.since, digest: hit.digest, from: hit.counterparty });
    if (paid) return;
    setStep({ ...ask, name: "paid", at: Date.now() });
    void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
  }, [paid, waiting, came, found, newest.data, qc]);

  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const today = newest.data ? payRequest.takings(newest.data.items, config.coins, midnight.getTime()) : null;
  // The newest page may not reach back to this morning on a busy day.
  const oldest = newest.data?.items[newest.data.items.length - 1]?.at ?? null;
  const todayPartial = Boolean(newest.data?.more && oldest !== null && oldest >= midnight.getTime());

  if (!coin) return null;

  async function create() {
    setError(null);
    let value: bigint;
    try {
      value = payRequest.requestAmount(amount, coin!);
    } catch (e) {
      return setError(sendErrorMessage(e));
    }
    if (!walletClient) return setError("The wallet isn't available here");
    setBusy(true);
    try {
      const before = await held(coin!);
      const tidy = payRequest.tidyNote(note);
      // Kept on ReeF's server so this payment is told apart from every other. If that can't be done, the link alone still works.
      const made = await createOrder({ owner: address, coin: coin!.symbol, amount: value, ...(tidy ? { note: tidy } : {}) }).catch(() => null);
      // A little before now: the network's clock and this device's don't agree to the second.
      setStep({ name: "waiting", req: { to: address, coin: coin!, amount: value, note: tidy }, since: Date.now() - 30_000, before, orderId: made?.id ?? null });
    } catch {
      setError("Couldn't reach the network. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function again() {
    // Nobody is going to pay it now: take it off the list of orders waiting for this amount.
    if (waiting?.orderId) void orderAction(waiting.orderId, "cancel").catch(() => {});
    setAmount("");
    setNote("");
    setError(null);
    setStep({ name: "form" });
  }

  const takingsLine =
    today && today.count > 0 ? (
      <Link href="/wallet/activity" className="flex min-h-14 items-center justify-between gap-3 rounded-[20px] bg-surface-muted px-4 py-3 text-left text-[15px]">
        <span className="font-medium text-ink-soft">Received today</span>
        <span className="font-black text-ink">
          ${wallet.formatAmount(today.total, 6)}
          {todayPartial ? "+" : ""}{" "}
          <span className="font-medium text-ink-soft">
            · {today.count}
            {todayPartial ? "+" : ""} {today.count === 1 ? "payment" : "payments"}
          </span>
        </span>
      </Link>
    ) : null;
  const big = (c: wallet.WalletCoin, v: bigint) => bigCoin(c.stable, c.symbol, wallet.formatAmount(v, c.decimals, c.decimals));

  if (paid) {
    const got = payRequest.requestAmountText(paid.req.coin, paid.req.amount);
    return (
      <Job
        tone="receive"
        title={`Paid ${got}`}
        quiet
        step="paid"
        top={
          <>
            <div className="my-auto py-6" aria-live="polite">
              <BigTick />
              <p className="mt-6 text-[34px] font-black leading-none tracking-[-0.04em] md:text-[48px]">Paid</p>
              <Big {...big(paid.req.coin, paid.req.amount)} max={210} className="mt-1" />
              <p className="mt-4 text-[17px] font-medium leading-snug">
                {paid.req.note ? `${paid.req.note} · ` : ""}
                {paid.req.coin.stable ? `${paid.req.coin.symbol} is in your wallet.` : "It is in your wallet."}
              </p>
              <p className="mt-2 min-h-6 text-[15px] font-medium">
                {found ? (
                  <>
                    {found.from ? <span className="font-mono text-[14px]">From {short(found.from)} · </span> : null}
                    <a href={wallet.explorerTxUrl(config.network, found.digest)} target="_blank" rel="noreferrer" className="font-bold underline underline-offset-4">
                      View receipt
                    </a>
                  </>
                ) : Date.now() - paid.at < 90_000 ? (
                  "Finding the receipt…"
                ) : (
                  <Link href="/wallet/activity" className="font-bold underline underline-offset-4">
                    See it in your activity
                  </Link>
                )}
              </p>
            </div>
            <div className="space-y-3 md:max-w-[460px]">
              {takingsLine}
              <Button size="lg" className="w-full" onClick={again}>
                New request
              </Button>
            </div>
          </>
        }
      />
    );
  }

  if (waiting) {
    const url = waiting.orderId ? `${window.location.origin}${shop.orderPayPath(waiting.orderId)}` : payRequest.payRequestUrl(window.location.origin, waiting.req);
    const asks = payRequest.requestAmountText(waiting.req.coin, waiting.req.amount);
    const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
    return (
      <Job
        tone="receive"
        title="Show this code"
        step="waiting"
        top={
          <>
            <Big {...big(waiting.req.coin, waiting.req.amount)} max={150} />
            <p className="mt-1 text-[16px] font-bold">
              {waiting.req.coin.stable ? `in ${waiting.req.coin.symbol}` : "on Sui"}
              {waiting.req.note ? ` · ${waiting.req.note}` : ""}
            </p>
            <div className="mt-4">
              <Code value={url} label={`A code to pay ${asks}`} />
            </div>
          </>
        }
      >
        <p role="status" className="flex items-center gap-3 text-[22px] font-black leading-tight tracking-[-0.03em]">
          <span className="relative grid h-4 w-4 shrink-0 place-items-center">
            <span className="absolute h-4 w-4 animate-ping rounded-full bg-[#16c784] opacity-60 motion-reduce:hidden" />
            <span className="h-3.5 w-3.5 rounded-full bg-[#16c784]" />
          </span>
          {checking ? "Money came in. Checking it's this payment…" : "Waiting for payment"}
        </p>
        <p className="mt-2 text-[15px] leading-snug text-ink-soft">
          The customer scans this with their phone camera or their ReeF wallet. This screen changes when the money lands.
        </p>
        <JobEnd>
          <div className="flex gap-3">
            {canShare ? (
              <Button
                size="lg"
                className="flex-1"
                onClick={() => {
                  void navigator.share({ title: `Pay ${asks}`, text: `Pay ${asks}${waiting.req.note ? ` for ${waiting.req.note}` : ""} with ReeF`, url }).catch(() => {});
                }}
              >
                Share link
              </Button>
            ) : null}
            <CopyWide value={url} variant={canShare ? "outline" : undefined}>
              Copy link
            </CopyWide>
          </div>
          <Button size="lg" variant="ghost" className="w-full" onClick={again}>
            Cancel this request
          </Button>
        </JobEnd>
      </Job>
    );
  }

  let asking: bigint | null = null;
  try {
    asking = payRequest.requestAmount(amount, coin);
  } catch {
    asking = null;
  }

  return (
    <Job
      tone="receive"
      title="Receive"
      step="request"
      top={
        <>
          {modes}
          <div className="mt-6">
            <BigInput
              label={coin.stable ? "Amount in dollars" : `Amount in ${coin.symbol}`}
              prefix={coin.stable ? "$" : ""}
              suffix={coin.stable ? "" : coin.symbol}
              max={190}
              value={amount}
              onValue={(v) => {
                setAmount(v);
                setError(null);
              }}
            />
          </div>
          <Choice
            label="Coin"
            className="mt-4"
            value={coin.symbol}
            options={coins.map((c) => ({
              value: c.symbol,
              show: (
                <>
                  <span className="-ml-2">
                    <CoinIcon symbol={c.symbol} size={26} />
                  </span>
                  {c.symbol}
                </>
              ),
            }))}
            onChange={(v) => {
              setSymbol(v);
              setError(null);
            }}
          />
        </>
      }
    >
      <label className="block">
        <Name aside="Optional">What is it for?</Name>
        <Input autoComplete="off" placeholder="Blue dress, size M" maxLength={payRequest.PAY_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="mt-4 space-y-3">
        {error ? <Wrong>{error}</Wrong> : null}
        <Button size="lg" className="w-full" disabled={busy || asking === null} onClick={create}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {asking !== null ? `Request ${payRequest.requestAmountText(coin, asking)}` : "Request"}
        </Button>
      </div>
      <p className="mt-4 text-[15px] leading-snug text-ink-soft">Type what you are owed. The customer scans the code, checks it and pays, with no network fee on dollars.</p>
      <div className="mt-6 space-y-3">
        {takingsLine}
        <ToneLink tone="shop" icon="shop" href="/wallet/shop" line={myShop.data ? "Your price list, your sales and refunds." : "A page with your prices that customers pay from, and a list of every sale."}>
          {myShop.data ? myShop.data.name : "Open a shop"}
        </ToneLink>
      </div>
    </Job>
  );
}
