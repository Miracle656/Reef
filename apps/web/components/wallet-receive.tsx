"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { payRequest, shop, wallet } from "@umbra/core";
import { useNewestActivity } from "@/lib/pay-request";
import { createOrder, orderAction, useMyShop, useOrder } from "@/lib/shop";
import { sendErrorMessage, walletClient } from "@/lib/wallet";
import { CopyButton } from "./copy-button";
import { Button, Card, Input, Spinner } from "./ui";

type Mode = "address" | "request";

/**
 * "Receive": the account's address as text and as a QR code, or a request for
 * an exact amount, which is what a shop shows a customer.
 */
export function WalletReceive({ address, config }: { address: string; config: wallet.WalletConfig }) {
  const [mode, setMode] = useState<Mode>("address");
  return (
    <Card className="p-5">
      <div className="flex rounded-full bg-surface-muted p-1" role="tablist" aria-label="How to get paid">
        {(
          [
            ["address", "My address"],
            ["request", "Request an amount"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            onClick={() => setMode(key)}
            className={`flex-1 rounded-full px-3 py-2 text-sm font-bold transition-colors ${mode === key ? "bg-ink text-on-ink" : "text-ink-soft hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === "address" ? <AddressPanel address={address} config={config} /> : <RequestPanel address={address} config={config} />}
    </Card>
  );
}

function AddressPanel({ address, config }: { address: string; config: wallet.WalletConfig }) {
  const symbols = config.coins.map((c) => c.symbol);
  const coins = symbols.length > 1 ? `${symbols.slice(0, -1).join(", ")} or ${symbols[symbols.length - 1]}` : symbols[0];
  const test = config.network === "testnet";
  return (
    <>
      <p className="mt-4 text-sm text-ink-soft">
        Share this address to get paid in {coins}
        {test ? " on Sui testnet" : " on Sui"}.
      </p>

      <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        {/* Always dark-on-white, whatever the theme, so every scanner reads it. */}
        <div className="shrink-0 rounded-2xl border border-[color:var(--glass-border)] bg-white p-3">
          <QRCodeSVG value={address} size={156} bgColor="#ffffff" fgColor="#0b0b0f" level="M" aria-label="Your wallet address as a QR code" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Your address</p>
          <div className="mt-1.5 flex items-start gap-2 rounded-2xl border border-[color:var(--glass-border)] bg-surface-muted px-3 py-2.5">
            <code className="min-w-0 flex-1 break-all font-mono text-[13px] leading-relaxed text-ink">{address}</code>
            <CopyButton value={address} className="mt-0.5 shrink-0" />
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
            {test
              ? "This is test money. Send only Sui testnet coins here."
              : "Use the Sui network only. Money sent to this address on another network (Ethereum, Base, BNB, Solana) can't be recovered."}
          </p>
        </div>
      </div>
    </>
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
function RequestPanel({ address, config }: { address: string; config: wallet.WalletConfig }) {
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
  const [copied, setCopied] = useState(false);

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
  useEffect(() => {
    if (!waiting || watch.data === undefined) return;
    if (!payRequest.balancePaid(waiting.before, watch.data, waiting.req.amount)) return;
    // With an order, "paid" is the order being paid: the money is here, now find which payment it was.
    if (waiting.orderId) return setSeen(waiting.orderId);
    setStep({ ...waiting, name: "paid", at: Date.now() });
    void qc.invalidateQueries({ queryKey: ["wallet-balances"] });
    void qc.invalidateQueries({ queryKey: ["wallet-activity"] });
  }, [waiting, watch.data, qc]);

  // The order itself: a ReeF payer's wallet marks it paid the moment it pays.
  const [seen, setSeen] = useState<string | null>(null);
  const order = useOrder(waiting?.orderId ?? null, waiting ? 2_000 : false);
  const landed = Boolean(waiting?.orderId && seen === waiting.orderId);
  useEffect(() => {
    // A payment from another wallet says nothing to ReeF: once the money is seen, ask the server to find it.
    if (!landed || !waiting?.orderId) return;
    const id = waiting.orderId;
    let stopped = false;
    let tries = 0;
    const look = async () => {
      if (stopped || tries++ > 40) return;
      const now = await orderAction(id, "check").catch(() => null);
      if (stopped) return;
      if (now && now.status !== "open") return void qc.setQueryData(["shop", "order", id], now);
      setTimeout(look, 3_000);
    };
    void look();
    return () => {
      stopped = true;
    };
  }, [landed, waiting?.orderId, qc]);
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
    if (!paid || found || !newest.data) return;
    const hit = payRequest.findPayment(newest.data.items, paid.req, paid.since);
    if (hit) setPayment({ for: paid.since, digest: hit.digest, from: hit.counterparty });
  }, [paid, found, newest.data]);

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
      setSeen(null);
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
      <Link href="/wallet/activity" className="mt-4 flex items-center justify-between rounded-2xl bg-surface-muted px-4 py-3 text-left text-sm">
        <span className="text-ink-soft">Received today</span>
        <span className="font-bold text-ink">
          ${wallet.formatAmount(today.total, 6)}
          {todayPartial ? "+" : ""}{" "}
          <span className="font-medium text-ink-soft">
            · {today.count}
            {todayPartial ? "+" : ""} {today.count === 1 ? "payment" : "payments"}
          </span>
        </span>
      </Link>
    ) : null;

  if (paid) {
    const got = payRequest.requestAmountText(paid.req.coin, paid.req.amount);
    return (
      <div className="mt-5 text-center" aria-live="polite">
        <span className="reef-tick mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#16c784] text-white">
          <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M20 6 9 17l-5-5" pathLength={1} />
          </svg>
        </span>
        <h2 className="reef-rise mt-4 text-[22px] font-black leading-tight tracking-tight" style={{ animationDelay: "180ms" }}>
          Paid {got}
        </h2>
        <p className="reef-rise mt-1 text-sm text-ink-soft" style={{ animationDelay: "240ms" }}>
          {paid.req.note ? `${paid.req.note} · ` : ""}
          {paid.req.coin.stable ? `${paid.req.coin.symbol} is in your wallet.` : "It is in your wallet."}
        </p>
        <p className="reef-rise mt-2 min-h-5 text-[13px] text-ink-soft" style={{ animationDelay: "300ms" }}>
          {found ? (
            <>
              {found.from ? <span className="font-mono">From {short(found.from)} · </span> : null}
              <a href={wallet.explorerTxUrl(config.network, found.digest)} target="_blank" rel="noreferrer" className="font-semibold text-accent underline-offset-4 hover:underline">
                View receipt
              </a>
            </>
          ) : Date.now() - paid.at < 90_000 ? (
            "Finding the receipt…"
          ) : (
            <Link href="/wallet/activity" className="font-semibold text-accent underline-offset-4 hover:underline">
              See it in your activity
            </Link>
          )}
        </p>
        <Button size="lg" className="reef-rise mt-5 w-full" style={{ animationDelay: "340ms" }} onClick={again}>
          New request
        </Button>
        {takingsLine}
      </div>
    );
  }

  if (waiting) {
    const url = waiting.orderId ? `${window.location.origin}${shop.orderPayPath(waiting.orderId)}` : payRequest.payRequestUrl(window.location.origin, waiting.req);
    const asks = payRequest.requestAmountText(waiting.req.coin, waiting.req.amount);
    const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
    return (
      <div className="mt-5 text-center">
        <p className="text-[34px] font-black leading-none tracking-tight">{asks}</p>
        <p className="mt-1.5 text-sm text-ink-soft">
          {waiting.req.coin.stable ? `in ${waiting.req.coin.symbol}` : "on Sui"}
          {waiting.req.note ? ` · ${waiting.req.note}` : ""}
        </p>
        {/* Always dark-on-white, whatever the theme, so every scanner reads it. */}
        <div className="mx-auto mt-4 w-fit rounded-2xl border border-[color:var(--glass-border)] bg-white p-3">
          <QRCodeSVG value={url} size={208} bgColor="#ffffff" fgColor="#0b0b0f" level="M" aria-label={`A code to pay ${asks}`} />
        </div>
        <p role="status" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-ink">
          <span className="relative grid h-2.5 w-2.5 place-items-center">
            <span className="absolute h-2.5 w-2.5 animate-ping rounded-full bg-[#16c784] opacity-60 motion-reduce:hidden" />
            <span className="h-2 w-2 rounded-full bg-[#16c784]" />
          </span>
          {landed ? "Money received. Confirming the payment…" : "Waiting for payment"}
        </p>
        <p className="mx-auto mt-1 max-w-xs text-[13px] leading-relaxed text-ink-soft">
          The customer scans this with their phone camera or their ReeF wallet. This screen changes when the money lands.
        </p>
        <div className="mt-4 flex gap-2">
          {canShare ? (
            <Button
              className="flex-1"
              onClick={() => {
                void navigator.share({ title: `Pay ${asks}`, text: `Pay ${asks}${waiting.req.note ? ` for ${waiting.req.note}` : ""} with ReeF`, url }).catch(() => {});
              }}
            >
              Share link
            </Button>
          ) : null}
          <Button
            variant="outline"
            className="flex-1"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                /* clipboard blocked */
              }
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
        <button type="button" className="mt-4 text-sm font-semibold text-ink-soft underline-offset-4 hover:underline" onClick={again}>
          Cancel this request
        </button>
      </div>
    );
  }

  let asking: bigint | null = null;
  try {
    asking = payRequest.requestAmount(amount, coin);
  } catch {
    asking = null;
  }

  return (
    <>
      <p className="mt-4 text-sm text-ink-soft">Type what you are owed. The customer scans the code, checks it and pays, with no network fee on dollars.</p>

      <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Coin">
        {coins.map((c) => {
          const on = c.symbol === coin.symbol;
          return (
            <button
              key={c.symbol}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setSymbol(c.symbol);
                setError(null);
              }}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${on ? "bg-ink text-on-ink" : "border border-[color:var(--glass-border)] text-ink-soft hover:text-ink"}`}
            >
              {c.symbol}
            </button>
          );
        })}
      </div>

      <label className="mt-4 block">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Amount{coin.stable ? " in dollars" : ""}</span>
        <Input
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setError(null);
          }}
          className="mt-1.5 font-mono"
        />
      </label>

      <label className="mt-4 block">
        <span className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink-faint">
          <span>What is it for?</span>
          <span className="normal-case tracking-normal">Optional</span>
        </span>
        <Input autoComplete="off" placeholder="Blue dress, size M" maxLength={payRequest.PAY_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1.5" />
      </label>

      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}

      <Button size="lg" className="mt-5 w-full transition-opacity duration-300" disabled={busy || asking === null} onClick={create}>
        {busy ? <Spinner className="border-on-ink" /> : null}
        {asking !== null ? `Request ${payRequest.requestAmountText(coin, asking)}` : "Request"}
      </Button>
      {takingsLine}
      <Link href="/wallet/shop" className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[color:var(--glass-border)] px-4 py-3 text-left">
        <span>
          <span className="block text-sm font-bold text-ink">{myShop.data ? myShop.data.name : "Open a shop"}</span>
          <span className="block text-[13px] text-ink-soft">{myShop.data ? "Your price list, your sales and refunds." : "A page with your prices that customers pay from, and a list of every sale."}</span>
        </span>
        <svg className="h-5 w-5 shrink-0 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </Link>
    </>
  );
}
