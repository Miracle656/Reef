"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { swap, wallet } from "@umbra/core";
import { useBrought } from "@/lib/invite";
import { isPromptFailure } from "@/lib/wallet";
import { swapErrorMessage, swapMarket, useSwapRules, useWalletSwap } from "@/lib/wallet-swap";
import { CoinIcon } from "./coin-icon";
import { Big, BigInput, Fact, Facts, Glyph, Job, JobEnd, Notice, Pill, Small, Wrong, bigCoin } from "./job";
import { WalletDone } from "./wallet-done";
import { Button, Spinner } from "./ui";

type Step =
  | { name: "form" }
  /** quoted, built and dry-run on the network; nothing has been signed */
  | { name: "review"; prepared: swap.PreparedSwap }
  | { name: "done"; received: bigint; exact: boolean; digest: string };

/** The coin a side of the swap is in: its icon and ticker in a pill. */
function CoinChip({ symbol, onChange, next }: { symbol: string; /** tap to trade the other dollar instead */ onChange?: () => void; next?: string }) {
  const look = "inline-flex h-12 items-center gap-2 rounded-full bg-surface-muted pl-1.5 text-[17px] font-black tracking-[-0.02em]";
  if (!onChange) {
    return (
      <span className={`${look} pr-4`}>
        <CoinIcon symbol={symbol} size={36} />
        {symbol}
      </span>
    );
  }
  return (
    <button type="button" onClick={onChange} aria-label={`${symbol}. Change to ${next}`} className={`${look} pr-3 transition-transform active:scale-95`}>
      <CoinIcon symbol={symbol} size={36} />
      {symbol}
      <Glyph d="M8 9l4-4 4 4M8 15l4 4 4-4" className="h-4 w-4" />
    </button>
  );
}

/** One side's name, its coin, and how much of it the wallet holds. */
function Side({ name, held, children }: { name: string; held?: string; children: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      {children}
      <span className="text-right leading-tight">
        <span className="block text-[15px] font-black">{name}</span>
        {held !== undefined ? <span className="block text-[14px] font-medium text-ink-soft">You have {held}</span> : null}
      </span>
    </div>
  );
}

/**
 * On the line between the two sides, the direction of the swap. Given `onFlip`
 * it is a button that turns the swap round (the two coins change places); on
 * the review screen it only shows the direction.
 */
function Arrow({ onFlip, label }: { onFlip?: () => void; label?: string }) {
  const disc = "grid place-items-center rounded-full bg-[#15151a] text-[#74d3e6]";
  if (!onFlip) {
    return (
      <span className={`${disc} h-12 w-12`} aria-hidden>
        <Glyph d="M12 5v14M6 13l6 6 6-6" className="h-5 w-5 @3xl:-rotate-90" width={2.8} />
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onFlip}
      aria-label={label}
      title={label}
      className={`${disc} h-[60px] w-[60px] transition-transform duration-300 hover:scale-105 active:rotate-180 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ink)]`}
    >
      <Glyph d="M8 4v16M4 16l4 4 4-4M16 20V4M12 8l4-4 4 4" className="h-6 w-6 @3xl:rotate-90" width={2.6} />
    </button>
  );
}

/**
 * "Swap": SUI in this wallet -> USDC in this wallet, on DeepBook, or the other
 * way round: the arrow between the two coins turns the swap round.
 *
 * One screen, the way swaps usually look: what you give on top with quick
 * amounts, an arrow, what you get underneath, filled in from the market as you
 * type. "Review" then dry-runs the exact swap on the network, and the confirm
 * button signs exactly those bytes; the least it may pay out is inside them, so
 * a price that moves too far cancels it.
 */
export function WalletSwap({
  address,
  config,
  balances,
  price,
  viewOnly,
}: {
  address: string;
  config: wallet.WalletConfig;
  balances: wallet.WalletBalance[];
  /** millionths of a dollar per SUI, for the dollar figure under the amount */
  price: bigint | undefined;
  /** development preview of someone else's address: nothing can be signed */
  viewOnly: boolean;
}) {
  const { estimate, prepare, run, canSign } = useWalletSwap();
  /** which way the swap goes, and with which dollar; the arrow turns it round, the dollar's chip changes the dollar */
  const [picked, setMarket] = useState(swapMarket);
  /** somebody invited whoever swaps: 0.5% goes to them. Undefined until that is known, and no price is shown before */
  const brought = useBrought(address);
  const market = useMemo(() => picked && { ...picked, inviters: wallet.invitersFor(brought) }, [picked, brought]);
  const rules = useSwapRules(address, market);
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** what the market says the typed amount would fetch, refreshed as it changes */
  const [quote, setQuote] = useState<swap.SwapEstimate | null>(null);
  const [quoting, setQuoting] = useState(false);
  /** why there is no estimate; `blocks` when the amount itself is the reason, so trying again can't help */
  const [problem, setProblem] = useState<{ text: string; blocks: boolean } | null>(null);
  const seq = useRef(0);

  const from = market?.from;
  const to = market?.to;
  const buying = market?.side === "buy";
  const held = balances.find((b) => b.coin.symbol === from?.symbol)?.total ?? 0n;
  const heldTo = balances.find((b) => b.coin.symbol === to?.symbol)?.total ?? 0n;
  /** the network fee is paid in SUI whichever way the swap goes */
  const heldSui = buying ? heldTo : held;

  let typed: bigint | null = null;
  let unreadable: string | null = null;
  if (amount.trim() && from) {
    try {
      typed = wallet.toBaseUnits(amount, from.decimals);
    } catch (e) {
      unreadable = swapErrorMessage(e);
    }
  }

  // Fill in the other side from the market, a moment after the typing stops.
  useEffect(() => {
    const mine = ++seq.current;
    setQuote(null);
    setProblem(null);
    if (step.name !== "form" || !market || !rules.data || typed === null || typed <= 0n) {
      setQuoting(false);
      return;
    }
    setQuoting(true);
    if (brought === undefined) return;
    const wait = setTimeout(async () => {
      try {
        const q = await estimate(market, address, typed!, held, heldSui, rules.data!);
        if (seq.current === mine) {
          setQuote(q);
          // The price is shown either way; what the wallet is missing only holds the button back.
          if (q.blocked) setProblem({ text: q.blocked, blocks: true });
        }
      } catch (e) {
        if (seq.current === mine) setProblem({ text: swapErrorMessage(e), blocks: e instanceof wallet.WalletInputError });
      } finally {
        if (seq.current === mine) setQuoting(false);
      }
    }, 450);
    return () => {
      clearTimeout(wait);
      seq.current++; // an answer still on its way is for an amount that is no longer on the screen
    };
    // `typed` is derived from `amount`; listing the string keeps this from re-running on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, held, heldSui, market, brought, rules.data, address, estimate, step.name]);

  if (!market || !from || !to) return null;
  const sui = swap.stepCoin(market);
  const suiText = (v: bigint, digits = 2) => `${wallet.formatAmount(v, sui.decimals, digits)} ${sui.symbol}`;
  const fromText = (v: bigint, digits = 4) => `${wallet.formatAmount(v, from.decimals, digits)} ${from.symbol}`;
  const toText = (v: bigint) => `${wallet.formatAmount(v, to.decimals, 4)} ${to.symbol}`;
  const bigOf = (coin: wallet.WalletCoin, v: bigint, digits: number) => bigCoin(coin.stable, coin.symbol, wallet.formatAmount(v, coin.decimals, digits));
  const most = rules.data ? swap.quickAmount(market, rules.data, held, 100n) : 0n;
  /** what a quick-amount button fills in; 0 switches it off (that share is under the market's minimum) */
  const share = (percent: bigint) => (rules.data ? swap.quickAmount(market, rules.data, held, percent) : 0n);
  /** millionths of a dollar: USDC is its own dollar figure, SUI goes by the price */
  const dollarsOf = (coin: wallet.WalletCoin, v: bigint) => (coin.symbol === "SUI" ? (price ? (v * price) / 10n ** BigInt(coin.decimals) : null) : v);
  const dollarText = (coin: wallet.WalletCoin, v: bigint) => {
    const d = dollarsOf(coin, v);
    return d === null ? "\u00a0" : `$${wallet.formatAmount(d, 6)}`;
  };
  const dollar = swap.marketDollar(market);
  const dollarsText = (v: bigint) => `${wallet.formatAmount(v, dollar.decimals, 4)} ${dollar.symbol}`;
  /** always "1 SUI = x USDC", whichever way the swap goes: the market's own price, before the inviter's part */
  const rateText = (paid: bigint, got: bigint, forInviter: bigint) => `1 ${sui.symbol} = ${dollarsText(swap.marketRate(market, paid, got, forInviter))}`;

  function flip() {
    setMarket(swap.flipMarket(market!));
    setAmount("");
    setError(null);
  }

  // The other dollar SUI can be swapped with (USDC or Sui Dollar), if there is one.
  const dollars = swap.swapDollars(config);
  const otherDollar = dollars.find((d) => d.symbol !== dollar.symbol);
  function changeDollar() {
    const next = otherDollar && swap.swapMarket(config, market!.side, otherDollar.symbol as swap.SwapDollar);
    if (!next) return;
    setMarket(next);
    setAmount("");
    setQuote(null);
    setProblem(null);
    setError(null);
  }
  // Not while the swap is being made ready: what is then signed would be in the dollar chosen before.
  const pickFor = (coin: wallet.WalletCoin) => (!busy && otherDollar && coin.symbol === dollar.symbol ? { onChange: changeDollar, next: otherDollar.symbol } : {});

  async function review() {
    setError(null);
    if (!rules.data) return setError("Still loading the market. Try again in a moment.");
    let value: bigint;
    try {
      value = wallet.toBaseUnits(amount, from!.decimals);
    } catch (e) {
      return setError(swapErrorMessage(e));
    }
    setBusy(true);
    try {
      setStep({ name: "review", prepared: await prepare(market!, address, value, held, heldSui, rules.data) });
    } catch (e) {
      setError(swapErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(prepared: swap.PreparedSwap) {
    setError(null);
    setBusy(true);
    try {
      const { digest, outcome } = await run(market!, address, prepared);
      // What really happened if the network told us; otherwise what was reviewed.
      const received = outcome && outcome.received > 0n ? outcome.received : prepared.received;
      setStep({ name: "done", received, exact: Boolean(outcome && outcome.received > 0n), digest });
    } catch (e) {
      setError(swapErrorMessage(e));
      // It ran and failed, or was turned down: what was built is spent. The form asks the market again.
      if (!isPromptFailure(e) && !wallet.mayArrive(prepared.bytes)) setStep({ name: "form" });
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setAmount("");
    setError(null);
    setStep({ name: "form" });
  }

  if (step.name === "done") {
    const got = `${step.exact ? "" : "about "}${toText(step.received)}`;
    return (
      <WalletDone
        tone="swap"
        word={step.exact ? "You got" : "You got about"}
        amount={bigOf(to, step.received, 4)}
        title={`You got ${got}`}
        detail="It is in this wallet now."
        justNow={`Swapped for ${got} just now`}
        receiptUrl={wallet.explorerTxUrl(config.network, step.digest)}
        again="Swap again"
        onAgain={reset}
      />
    );
  }

  if (step.name === "review") {
    const p = step.prepared;
    // The market trades whole steps of SUI; the rest of what was typed stays in the wallet.
    const kept = buying ? (p.amount > p.paid ? p.amount - p.paid : 0n) : p.amount > p.quantity ? p.amount - p.quantity : 0n;
    const back = () => {
      setError(null);
      setStep({ name: "form" });
    };
    return (
      <Job
        tone="swap"
        title="Check and swap"
        step="review"
        onBack={busy ? undefined : back}
        seam={<Arrow />}
        top={
          <div className="pb-4 @3xl:pb-0">
            <Side name="You pay">
              <CoinChip symbol={from.symbol} />
            </Side>
            <Big {...bigOf(from, p.paid, 6)} max={138} />
          </div>
        }
      >
        <div className="pt-6 @3xl:pt-0">
          <Side name="You get">
            <CoinChip symbol={to.symbol} />
          </Side>
          <Big {...bigOf(to, p.received, 4)} max={130} />
        </div>
        <dl className="mt-4">
          <Fact label="At least" note="or the swap cancels itself">
            {toText(p.minReceived)}
          </Fact>
          <Fact label="Rate">{rateText(p.paid, p.received, p.forInviter)}</Fact>
          {p.forInviter > 0n ? (
            <Fact label="To your inviter" note={`${wallet.INVITER_SAID}, for your first six months`}>
              {dollarsText(p.forInviter)}
            </Fact>
          ) : null}
          <Fact label="Network fee">{p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}</Fact>
        </dl>
        {rules.data && kept > 0n ? (
          <p className="mt-2 text-[15px] leading-snug text-ink-soft">
            This market trades {sui.symbol} in steps of {suiText(rules.data.step)}, so {fromText(kept)} of what you entered stays in your wallet.
          </p>
        ) : null}
        <p className="mt-2 text-[15px] leading-snug text-ink-soft">
          Trades on DeepBook, Sui&apos;s own exchange, at the price you see. ReeF takes no fee. A swap can&apos;t be undone.
        </p>
        <JobEnd>
          {viewOnly ? <p className="text-[15px] font-bold">Preview only: sign in on the live site to swap.</p> : null}
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={busy || viewOnly || !canSign} onClick={() => confirm(p)}>
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "Swapping…" : "Confirm swap"}
          </Button>
          <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={back}>
            Back
          </Button>
        </JobEnd>
      </Job>
    );
  }

  const quick: [string, bigint][] = [
    ["25%", share(25n)],
    ["50%", share(50n)],
    ["Max", share(100n)],
  ];
  /** buying SUI with too little SUI for the network fee: nothing typed can work, so say it before anything is typed */
  const needsSui = buying && heldSui < swap.SWAP_FEE_RESERVE;
  const note =
    unreadable ??
    (needsSui ? null : problem?.text) ??
    (rules.isError
      ? "The market isn't answering right now. Try again in a moment."
      : rules.data && most <= 0n
        ? buying
          ? `This wallet has no ${from.symbol} yet. Tap the arrow to swap ${to.symbol} for ${from.symbol} instead.`
          : `${held === 0n ? `This wallet has no ${from.symbol} yet. ` : ""}You need a little over ${fromText(rules.data.smallest + swap.SWAP_FEE_RESERVE, 2)} here to make a swap.`
        : null);

  return (
    <Job
      tone="swap"
      title="Swap"
      step="form"
      seam={<Arrow onFlip={busy ? undefined : flip} label={`Swap ${to.symbol} for ${from.symbol} instead`} />}
      top={
        <div className="pb-6 @3xl:pb-0">
          {/* ---- what you give ---- */}
          <Side name="You pay" held={wallet.formatAmount(held, from.decimals, 4)}>
            <CoinChip symbol={from.symbol} {...pickFor(from)} />
          </Side>
          <BigInput
            label={`${from.symbol} to swap`}
            prefix={from.stable ? "$" : ""}
            max={138}
            value={amount}
            onValue={(v) => {
              setAmount(v);
              setError(null);
            }}
          />
          <div className="mt-3 flex items-center gap-2">
            {from.stable ? null : <p className="mr-auto min-w-0 truncate pr-2 text-[17px] font-bold">{typed !== null && typed > 0n ? dollarText(from, typed) : "$0.00"}</p>}
            {quick.map(([label, value]) => (
              <Pill
                key={label}
                className={from.stable ? "flex-1" : "px-4"}
                on={value > 0n && typed === value}
                disabled={value <= 0n}
                onClick={() => {
                  setAmount(wallet.formatUnits(value, from.decimals));
                  setError(null);
                }}
              >
                {label}
              </Pill>
            ))}
          </div>
        </div>
      }
    >
      {/* ---- what you get ---- */}
      <div className="pt-7 @3xl:pt-0">
        <Side name="You get" held={wallet.formatAmount(heldTo, to.decimals, 4)}>
          <CoinChip symbol={to.symbol} {...pickFor(to)} />
        </Side>
        <div aria-live="polite" className={`transition-opacity ${quote ? "" : "opacity-35"} ${quoting ? "animate-pulse" : ""}`}>
          <Big {...(quote ? bigOf(to, quote.receive, 4) : { text: to.stable ? "$0" : "0", small: to.stable ? "" : ` ${to.symbol}` })} max={130} />
        </div>
        {to.stable ? null : <p className="mt-2 text-[16px] font-bold">{quote ? dollarText(to, quote.receive) : "$0.00"}</p>}
      </div>

      {quote && quote.spend > 0n ? (
        <Facts>
          <Small label="Rate">{rateText(quote.spend, quote.receive, quote.forInviter)}</Small>
          {quote.forInviter > 0n ? (
            <Small label="To your inviter" note={wallet.INVITER_SAID}>
              {dollarsText(quote.forInviter)}
            </Small>
          ) : null}
          <Small label="At least">{toText(quote.least)}</Small>
          {rules.data && typed !== null && quote.spend !== typed ? (
            <Small label="Swapping" note={`this market trades ${buying ? `${sui.symbol} ` : ""}in steps of ${suiText(rules.data.step)}${buying ? "; the rest stays in your wallet" : ""}`}>
              {fromText(quote.spend, buying ? 4 : 2)}
            </Small>
          ) : null}
        </Facts>
      ) : null}

      <JobEnd>
        {/* Why the swap can't go ahead, said where it can't be missed: a typed amount that only
            gets a greyed-out button back looks like a screen that is stuck. */}
        {needsSui ? (
          <Notice>
            This wallet has {suiText(heldSui, 4)}. A swap&apos;s network fee is paid in {sui.symbol}, so it needs {suiText(swap.SWAP_FEE_RESERVE)} before it can swap.{" "}
            <Link href="/wallet/receive" className="underline underline-offset-2">
              Receive {sui.symbol}
            </Link>
          </Notice>
        ) : note ? (
          <Notice>{note}</Notice>
        ) : null}
        {error ? <Wrong>{error}</Wrong> : null}
        <Button size="lg" className="w-full" disabled={busy || quoting || needsSui || typed === null || typed <= 0n || Boolean(problem?.blocks)} onClick={review}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {busy ? "Checking the market…" : "Review swap"}
        </Button>
        <p className="text-[13.5px] leading-snug text-ink-soft">
          {rules.data
            ? buying
              ? `Swaps buy at least ${suiText(rules.data.smallest)}, in steps of ${suiText(rules.data.step)}. The network fee is paid in ${sui.symbol}, so the wallet needs ${suiText(swap.SWAP_FEE_RESERVE)} already.`
              : `Swaps start at ${fromText(rules.data.smallest, 2)} and go in steps of ${fromText(rules.data.step, 2)}. ${fromText(swap.SWAP_FEE_RESERVE, 2)} stays behind for the network fee.`
            : "Loading the market…"}
        </p>
      </JobEnd>
    </Job>
  );
}
