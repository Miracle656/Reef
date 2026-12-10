"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { swap, wallet } from "@umbra/core";
import { swapErrorMessage, swapMarket, useSwapRules, useWalletSwap, type PreparedSwap, type SwapEstimate } from "@/lib/wallet-swap";
import { CoinIcon } from "./coin-icon";
import { WalletDone } from "./wallet-done";
import { Button, Card, Spinner } from "./ui";

type Step =
  | { name: "form" }
  /** quoted, built and dry-run on the network; nothing has been signed */
  | { name: "review"; prepared: PreparedSwap }
  | { name: "done"; received: bigint; exact: boolean; digest: string };


/** The coin a side of the swap is in: its icon and ticker in a pill. */
function CoinChip({ symbol, onChange, next }: { symbol: string; /** tap to trade the other dollar instead */ onChange?: () => void; next?: string }) {
  const look = "inline-flex items-center gap-2 rounded-full border border-[color:var(--glass-border)] bg-surface-glass py-1 pl-1 pr-3 text-sm font-bold backdrop-blur-xl";
  if (!onChange) {
    return (
      <span className={look}>
        <CoinIcon symbol={symbol} size={28} />
        {symbol}
      </span>
    );
  }
  return (
    <button type="button" onClick={onChange} aria-label={`${symbol}. Change to ${next}`} className={`${look} pr-2 transition-transform active:scale-95`}>
      <CoinIcon symbol={symbol} size={28} />
      {symbol}
      <svg className="h-4 w-4 text-ink-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M8 9l4-4 4 4M8 15l4 4 4-4" />
      </svg>
    </button>
  );
}

/** "How much of this is in the wallet", with a small wallet glyph. */
function Held({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-sm text-ink-soft">
      <svg className="h-4 w-4 text-ink-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="3" y="6" width="18" height="13" rx="3" />
        <path d="M16 12.5h2" />
        <path d="M3 10h18" />
      </svg>
      {children}
    </span>
  );
}

/**
 * The line between the two sides, with the direction of the swap on it. Given
 * `onFlip` it is a button that turns the swap round (the two coins change
 * places); on the review screen it only shows the direction.
 */
function Arrow({ onFlip, label }: { onFlip?: () => void; label?: string }) {
  const disc = "grid h-9 w-9 place-items-center rounded-full bg-accent text-on-accent";
  return (
    <div className="my-5 flex items-center gap-3">
      <span className="h-px flex-1 bg-[color:var(--glass-border)]" aria-hidden />
      {onFlip ? (
        <button
          type="button"
          onClick={onFlip}
          aria-label={label}
          title={label}
          className={`${disc} transition-transform hover:scale-105 active:rotate-180 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--accent)]`}
        >
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M8 4v16M4 16l4 4 4-4" />
            <path d="M16 20V4M12 8l4-4 4 4" />
          </svg>
        </button>
      ) : (
        <span className={disc} aria-hidden>
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14M6 13l6 6 6-6" />
          </svg>
        </span>
      )}
      <span className="h-px flex-1 bg-[color:var(--glass-border)]" aria-hidden />
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <span className="shrink-0 text-sm text-ink-soft">{label}</span>
      <span className="min-w-0 text-right text-sm font-semibold text-ink">{children}</span>
    </div>
  );
}

/**
 * Why the swap can't go ahead, said where it can't be missed: a typed amount
 * that only gets a greyed-out button back looks like a screen that is stuck.
 */
function Blocked({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="mt-4 flex items-start gap-2.5 rounded-2xl bg-[color:color-mix(in_srgb,var(--accent)_12%,transparent)] p-3.5 text-sm font-semibold leading-relaxed text-ink">
      <svg className="mt-0.5 h-[18px] w-[18px] shrink-0 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16.5v.01" />
      </svg>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const BIG = "text-[40px] font-black leading-none tracking-tight";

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
  const [market, setMarket] = useState(swapMarket);
  const rules = useSwapRules(address, market);
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** what the market says the typed amount would fetch, refreshed as it changes */
  const [quote, setQuote] = useState<SwapEstimate | null>(null);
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
  }, [amount, held, heldSui, market, rules.data, address, estimate, step.name]);

  if (!market || !from || !to) return null;
  const sui = swap.stepCoin(market);
  const suiText = (v: bigint, digits = 2) => `${wallet.formatAmount(v, sui.decimals, digits)} ${sui.symbol}`;
  const fromText = (v: bigint, digits = 4) => `${wallet.formatAmount(v, from.decimals, digits)} ${from.symbol}`;
  const toText = (v: bigint) => `${wallet.formatAmount(v, to.decimals, 4)} ${to.symbol}`;
  const most = rules.data ? swap.quickAmount(market, rules.data, held, 100n) : 0n;
  /** what a quick-amount button fills in; 0 switches it off (that share is under the market's minimum) */
  const share = (percent: bigint) => (rules.data ? swap.quickAmount(market, rules.data, held, percent) : 0n);
  /** millionths of a dollar: USDC is its own dollar figure, SUI goes by the price */
  const dollarsOf = (coin: wallet.WalletCoin, v: bigint) => (coin.symbol === "SUI" ? (price ? (v * price) / 10n ** BigInt(coin.decimals) : null) : v);
  const dollarText = (coin: wallet.WalletCoin, v: bigint) => {
    const d = dollarsOf(coin, v);
    return d === null ? "\u00a0" : `$${wallet.formatAmount(d, 6)}`;
  };
  /** always "1 SUI = x USDC", from what is paid and what is got, whichever way the swap goes */
  const rateText = (paid: bigint, got: bigint) => {
    const [suiAmount, usd, usdCoin] = buying ? [got, paid, from] : [paid, got, to];
    const rate = suiAmount > 0n ? (usd * 10n ** BigInt(sui.decimals)) / suiAmount : 0n;
    return `1 ${sui.symbol} = ${wallet.formatAmount(rate, usdCoin.decimals, 4)} ${usdCoin.symbol}`;
  };

  function flip() {
    setMarket(swap.flipMarket(market!));
    setAmount("");
    setError(null);
  }

  // The other dollar SUI can be swapped with (USDC or Sui Dollar), if there is one.
  const dollar = swap.marketDollar(market);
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
  const pickFor = (coin: wallet.WalletCoin) => (otherDollar && coin.symbol === dollar.symbol ? { onChange: changeDollar, next: otherDollar.symbol } : {});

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

  async function confirm(prepared: PreparedSwap) {
    setError(null);
    setBusy(true);
    try {
      const { digest, outcome } = await run(market!, address, prepared);
      // What really happened if the network told us; otherwise what was reviewed.
      const received = outcome && outcome.received > 0n ? outcome.received : prepared.received;
      setStep({ name: "done", received, exact: Boolean(outcome && outcome.received > 0n), digest });
    } catch (e) {
      setError(swapErrorMessage(e));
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
    return (
      <Card className="p-5">
        <h2 className="text-lg font-bold">Check and swap</h2>

        <div className="mt-4 flex items-center justify-between gap-3">
          <CoinChip symbol={from.symbol} />
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">You pay</span>
        </div>
        <p className={`mt-3 break-all ${BIG}`}>{wallet.formatAmount(p.paid, from.decimals, 6)}</p>

        <Arrow />

        <div className="flex items-center justify-between gap-3">
          <CoinChip symbol={to.symbol} />
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">You get</span>
        </div>
        <p className={`mt-3 break-all ${BIG}`}>{wallet.formatAmount(p.received, to.decimals, 4)}</p>

        <div className="mt-5 divide-y divide-[color:var(--glass-border)] border-t border-[color:var(--glass-border)]">
          <Detail label="At least">
            {toText(p.minReceived)}
            <span className="block text-xs font-medium text-ink-faint">or the swap cancels itself</span>
          </Detail>
          <Detail label="Rate">{rateText(p.paid, p.received)}</Detail>
          <Detail label="Network fee">{p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}</Detail>
        </div>
        {rules.data && kept > 0n ? (
          <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
            This market trades {sui.symbol} in steps of {suiText(rules.data.step)}, so {fromText(kept)} of what you entered stays in your wallet.
          </p>
        ) : null}
        <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
          Trades on DeepBook, Sui&apos;s own exchange, at the price you see. ReeF takes no fee. A swap can&apos;t be undone.
        </p>
        {viewOnly ? <p className="mt-3 text-sm font-medium text-ink-soft">Preview only: sign in on the live site to swap.</p> : null}
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setError(null);
              setStep({ name: "form" });
            }}
          >
            Back
          </Button>
          <Button variant="accent" disabled={busy || viewOnly || !canSign} onClick={() => confirm(p)}>
            {busy ? <Spinner className="border-on-accent" /> : null}
            {busy ? "Swapping…" : "Confirm swap"}
          </Button>
        </div>
      </Card>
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
    <Card className="p-5">
      <h2 className="text-lg font-bold">Swap</h2>

      {/* ---- what you give ---- */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <CoinChip symbol={from.symbol} {...pickFor(from)} />
        <Held>{wallet.formatAmount(held, from.decimals, 4)}</Held>
      </div>
      <input
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        aria-label={`${from.symbol} to swap`}
        value={amount}
        onChange={(e) => {
          setAmount(e.target.value);
          setError(null);
        }}
        className={`mt-3 w-full bg-transparent text-ink placeholder:text-ink-faint focus:outline-none ${BIG}`}
      />
      <p className="mt-1.5 text-sm text-ink-faint">
        {typed !== null && typed > 0n ? dollarText(from, typed) : "$0.00"}
      </p>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {quick.map(([label, value]) => (
          <button
            key={label}
            type="button"
            disabled={value <= 0n}
            onClick={() => {
              setAmount(wallet.formatUnits(value, from.decimals));
              setError(null);
            }}
            className="h-10 rounded-full bg-[color:color-mix(in_srgb,var(--accent)_14%,transparent)] text-sm font-bold text-accent transition-colors hover:bg-[color:color-mix(in_srgb,var(--accent)_22%,transparent)] disabled:pointer-events-none disabled:opacity-40"
          >
            {label}
          </button>
        ))}
      </div>

      <Arrow onFlip={busy ? undefined : flip} label={`Swap ${to.symbol} for ${from.symbol} instead`} />

      {/* ---- what you get ---- */}
      <div className="flex items-center justify-between gap-3">
        <CoinChip symbol={to.symbol} {...pickFor(to)} />
        <Held>{wallet.formatAmount(heldTo, to.decimals, 4)}</Held>
      </div>
      <p className={`mt-3 break-all ${BIG} ${quote ? "text-ink" : "text-ink-faint"} ${quoting ? "animate-pulse" : ""}`} aria-live="polite">
        {quote ? wallet.formatAmount(quote.out, to.decimals, 4) : "0"}
      </p>
      <p className="mt-1.5 text-sm text-ink-faint">{quote ? dollarText(to, quote.out) : "$0.00"}</p>

      {quote && quote.quantity > 0n ? (
        <div className="mt-4 divide-y divide-[color:var(--glass-border)] border-t border-[color:var(--glass-border)]">
          <Detail label="Rate">{rateText(quote.quantity, quote.out)}</Detail>
          <Detail label="At least">{toText(swap.minOutFor(quote.out))}</Detail>
          {rules.data && typed !== null && quote.quantity !== typed ? (
            <Detail label="Swapping">
              {fromText(quote.quantity, buying ? 4 : 2)}
              <span className="block text-xs font-medium text-ink-faint">
                this market trades {buying ? `${sui.symbol} ` : ""}in steps of {suiText(rules.data.step)}
                {buying ? "; the rest stays in your wallet" : ""}
              </span>
            </Detail>
          ) : null}
        </div>
      ) : null}

      {needsSui ? (
        <Blocked>
          This wallet has {suiText(heldSui, 4)}. A swap&apos;s network fee is paid in {sui.symbol}, so it needs {suiText(swap.SWAP_FEE_RESERVE)} before it can swap.{" "}
          <Link href="/wallet/receive" className="text-accent underline underline-offset-2">
            Receive {sui.symbol}
          </Link>
        </Blocked>
      ) : note ? (
        <Blocked>{note}</Blocked>
      ) : null}
      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}

      <Button size="lg" className="mt-5 w-full" disabled={busy || quoting || needsSui || typed === null || typed <= 0n || Boolean(problem?.blocks)} onClick={review}>
        {busy ? <Spinner className="border-on-ink" /> : null}
        {busy ? "Checking the market…" : "Review swap"}
      </Button>
      <p className="mt-3 text-xs leading-relaxed text-ink-faint">
        {rules.data
          ? buying
            ? `Swaps buy at least ${suiText(rules.data.smallest)}, in steps of ${suiText(rules.data.step)}. The network fee is paid in ${sui.symbol}, so the wallet needs ${suiText(swap.SWAP_FEE_RESERVE)} already.`
            : `Swaps start at ${fromText(rules.data.smallest, 2)} and go in steps of ${fromText(rules.data.step, 2)}. ${fromText(swap.SWAP_FEE_RESERVE, 2)} stays behind for the network fee.`
          : "Loading the market…"}
      </p>
    </Card>
  );
}
