"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { earn, wallet } from "@umbra/core";
import { AppShell } from "./app-shell";
import { CoinIcon } from "./coin-icon";
import { Button, Card, Spinner } from "./ui";
import { walletConfig } from "@/lib/config";
import { earnErrorMessage, useEarn, useEarnActions, type PreparedEarn } from "@/lib/earn";
import { useWalletBalances, useWalletOwner } from "@/lib/wallet";

type Step =
  | { name: "list" }
  | { name: "form"; action: earn.EarnAction; symbol: string }
  /** built by the server, run and checked here; nothing has been signed */
  | { name: "review"; prepared: PreparedEarn }
  | { name: "done"; prepared: PreparedEarn; digest: string };

const rateText = (r: earn.EarnRate | undefined) => (r ? `${r.apy.toFixed(2)}%` : "—");

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <span className="shrink-0 text-sm text-ink-soft">{label}</span>
      <span className="min-w-0 text-right text-sm font-semibold text-ink">{children}</span>
    </div>
  );
}

/** What anyone putting money here should know, in the same words every time. */
function Risks() {
  return (
    <div className="wtile rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-5">
      <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Before you deposit</p>
      <ul className="mt-3 space-y-2.5 text-[13.5px] leading-relaxed text-ink-soft">
        <li>
          <b className="text-ink">The rate moves.</b> It is what borrowers are paying today, not a promise. Part of it may be paid in a reward token.
        </li>
        <li>
          <b className="text-ink">Withdrawals can wait.</b> Your dollars are lent out. If most of the pool is on loan, you may have to try again later.
        </li>
        <li>
          <b className="text-ink">It isn&apos;t a bank.</b> Your dollars go to NAVI, a lending protocol on Sui, not to ReeF. NAVI can pause, and lending protocols have lost money before. Nothing here is insured.
        </li>
        <li>
          <b className="text-ink">Each step needs a little SUI</b> for the network fee, unlike sending dollars.
        </li>
      </ul>
    </div>
  );
}

/**
 * "Earn": put the wallet's dollars to work on NAVI and take them back. The
 * same shape as sending: say how much, see what the network says would happen,
 * then the passkey signs exactly that. ReeF's server builds the transaction;
 * this page runs it on the network and checks it before any signature
 * (`earn.checkEarnOutcome`).
 */
export function WalletEarn() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const { address, viewOnly } = useWalletOwner();
  const balances = useWalletBalances(address);
  const info = useEarn(address);
  const { prepare, run, canSign } = useEarnActions();

  const [step, setStep] = useState<Step>({ name: "list" });
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mounted && (!walletConfig || !address)) router.replace("/wallet");
  }, [mounted, address, router]);

  const keep = mounted && viewOnly ? window.location.search : "";
  const shell = (children: React.ReactNode, back: () => void = () => router.push(`/wallet${keep}`)) => (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-3 pb-4">
        <div className="relative flex h-11 items-center justify-center">
          <button type="button" onClick={back} aria-label="Back" className="absolute left-0 grid h-11 w-11 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
          </button>
          <h1 className="text-[17px] font-bold">Earn</h1>
        </div>
        {children}
      </div>
    </AppShell>
  );

  if (!mounted || !walletConfig || !address) {
    return shell(
      <Card className="p-5">
        <div className="flex items-center gap-2 text-sm text-ink-faint">
          <Spinner /> Loading…
        </div>
      </Card>,
    );
  }

  const coins = earn.earnCoins(walletConfig);
  if (coins.length === 0 || (info.data && !info.data.available)) {
    return shell(
      <Card className="p-5">
        <p className="text-sm text-ink-soft">Earn isn&apos;t available here right now.</p>
      </Card>,
    );
  }
  const held = (symbol: string) => balances.data?.find((b) => b.coin.symbol === symbol)?.total ?? 0n;
  const supplied = (symbol: string) => info.data?.positions.find((p) => p.symbol === symbol)?.supplied ?? 0n;
  const rate = (symbol: string) => info.data?.rates.find((r) => r.symbol === symbol);
  const text = (c: wallet.WalletCoin, v: bigint) => `${wallet.formatAmount(v, c.decimals, 2)} ${c.symbol}`;
  const total = coins.reduce((sum, c) => sum + supplied(c.symbol), 0n);

  if (step.name === "done") {
    const p = step.prepared;
    return shell(
      <Card className="p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#16c784] text-white">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
          <div>
            <h2 className="text-lg font-bold">{p.action === "deposit" ? `Deposited ${text(p.coin, p.moved)}` : `Withdrew ${text(p.coin, p.moved)}`}</h2>
            <p className="text-sm text-ink-soft">{p.action === "deposit" ? "It is earning on NAVI now." : "It is back in this wallet."}</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button onClick={() => (setAmount(""), setStep({ name: "list" }))}>Done</Button>
          <a href={wallet.explorerTxUrl(walletConfig.network, step.digest)} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent hover:underline">
            View receipt
          </a>
        </div>
      </Card>,
    );
  }

  if (step.name === "review") {
    const p = step.prepared;
    const r = rate(p.coin.symbol);
    return shell(
      <Card className="p-5">
        <h2 className="text-lg font-bold">{p.action === "deposit" ? "Check and deposit" : "Check and withdraw"}</h2>
        <div className="mt-3 divide-y divide-[color:var(--glass-border)]">
          <Detail label={p.action === "deposit" ? "You deposit" : "You get back"}>{text(p.coin, p.moved)}</Detail>
          <Detail label={p.action === "deposit" ? "Into" : "From"}>NAVI, on Sui</Detail>
          {p.action === "deposit" ? (
            <Detail label="Rate today">
              {rateText(r)} a year
              <span className="block text-xs font-medium text-ink-faint">it changes{r && r.rewardApy > 0 ? `; ${r.rewardApy.toFixed(2)}% of it is a reward token` : ""}</span>
            </Detail>
          ) : null}
          <Detail label="Network fee">{p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}</Detail>
        </div>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
          {p.action === "deposit" ? "Your dollars leave this wallet and are lent out on NAVI. You can ask for them back at any time, and they come when the pool has them free." : "This was run on the network just now and it would go through."}
        </p>
        {viewOnly ? <p className="mt-3 text-sm font-medium text-ink-soft">Preview only: sign in on the live site to do this.</p> : null}
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button variant="outline" disabled={busy} onClick={() => (setError(null), setStep({ name: "form", action: p.action, symbol: p.coin.symbol }))}>
            Back
          </Button>
          <Button
            variant="accent"
            disabled={busy || viewOnly || !canSign}
            onClick={async () => {
              setError(null);
              setBusy(true);
              try {
                const { digest } = await run(p);
                setStep({ name: "done", prepared: p, digest });
              } catch (e) {
                setError(earnErrorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <Spinner className="border-on-accent" /> : null}
            {busy ? "Working…" : p.action === "deposit" ? "Confirm deposit" : "Confirm withdrawal"}
          </Button>
        </div>
      </Card>,
      () => setStep({ name: "form", action: p.action, symbol: p.coin.symbol }),
    );
  }

  if (step.name === "form") {
    const coin = coins.find((c) => c.symbol === step.symbol)!;
    const available = step.action === "deposit" ? held(coin.symbol) : supplied(coin.symbol);
    const review = async () => {
      setError(null);
      let value: bigint;
      try {
        value = wallet.toBaseUnits(amount, coin.decimals);
        earn.checkEarnAmount(step.action, coin, value, available);
      } catch (e) {
        return setError(earnErrorMessage(e));
      }
      setBusy(true);
      try {
        setStep({ name: "review", prepared: await prepare(address, step.action, coin, value) });
      } catch (e) {
        setError(earnErrorMessage(e));
      } finally {
        setBusy(false);
      }
    };
    return shell(
      <Card className="p-5">
        <div className="flex items-center gap-3">
          <CoinIcon symbol={coin.symbol} />
          <div>
            <h2 className="text-lg font-bold">{step.action === "deposit" ? `Deposit ${coin.name}` : `Withdraw ${coin.name}`}</h2>
            <p className="text-sm text-ink-soft">{step.action === "deposit" ? `Earning ${rateText(rate(coin.symbol))} a year today` : "Back to this wallet"}</p>
          </div>
        </div>
        <input
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          aria-label={`${coin.symbol} amount`}
          value={amount}
          onChange={(e) => (setAmount(e.target.value), setError(null))}
          className="mt-5 w-full bg-transparent text-[40px] font-black leading-none tracking-tight text-ink placeholder:text-ink-faint focus:outline-none"
        />
        <p className="mt-2 text-[13px] text-ink-soft">
          {step.action === "deposit" ? "In your wallet" : "Deposited"}: {text(coin, available)}.{" "}
          <button type="button" disabled={available <= 0n} onClick={() => (setAmount(wallet.formatUnits(available, coin.decimals)), setError(null))} className="font-semibold text-accent hover:underline disabled:text-ink-faint disabled:no-underline">
            Use all
          </button>
        </p>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <Button size="lg" className="mt-5 w-full" disabled={busy || !amount.trim()} onClick={review}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {busy ? "Checking…" : "Review"}
        </Button>
        <p className="mt-3 text-xs leading-relaxed text-ink-faint">Needs a little SUI in the wallet for the network fee.</p>
      </Card>,
      () => (setError(null), setStep({ name: "list" })),
    );
  }

  return shell(
    <>
      <section className="reef-hero reef-rise relative overflow-hidden rounded-[34px] px-5 pb-6 pt-5">
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] opacity-80">Earning on NAVI</p>
        <p className="mt-2 flex items-start font-black leading-[0.9] tracking-[-0.04em]">
          <span className="mt-2 text-[28px] opacity-90">$</span>
          <span className="text-[68px]">{info.data ? wallet.formatAmount(total, 6) : "—"}</span>
        </p>
        <p className="mt-3 text-[13px] opacity-90">{total > 0n ? "Your deposits and what they have earned so far." : "Deposit dollars to earn a rate that moves with the market."}</p>
      </section>

      {info.isError ? (
        <Card className="p-5">
          <p className="text-sm text-ink-soft">
            Earn can&apos;t be read right now. Your money isn&apos;t affected.{" "}
            <button type="button" className="font-semibold underline" onClick={() => info.refetch()}>
              Try again
            </button>
          </p>
        </Card>
      ) : null}

      {coins.map((coin) => {
        const r = rate(coin.symbol);
        return (
          <div key={coin.symbol} className="wtile rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4">
            <div className="flex items-center gap-3">
              <CoinIcon symbol={coin.symbol} />
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-bold leading-tight">{coin.name}</p>
                <p className="text-xs text-ink-faint">In your wallet: {text(coin, held(coin.symbol))}</p>
              </div>
              <div className="text-right">
                <p className="text-[22px] font-black leading-none tracking-tight text-[#16c784]">{info.isLoading ? "…" : rateText(r)}</p>
                <p className="mt-1 text-xs text-ink-faint">a year, today</p>
              </div>
            </div>
            {r && r.rewardApy > 0 ? <p className="mt-2 text-xs text-ink-faint">{r.baseApy.toFixed(2)}% in dollars and {r.rewardApy.toFixed(2)}% as a reward token.</p> : null}
            <div className="mt-3 flex items-center justify-between rounded-2xl bg-surface-muted px-3.5 py-2.5">
              <span className="text-[13px] text-ink-soft">Deposited</span>
              <span className="text-[15px] font-bold">{info.data ? text(coin, supplied(coin.symbol)) : "—"}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <Button variant="accent" disabled={!info.data} onClick={() => (setAmount(""), setError(null), setStep({ name: "form", action: "deposit", symbol: coin.symbol }))}>
                Deposit
              </Button>
              <Button variant="outline" disabled={!info.data || supplied(coin.symbol) <= 0n} onClick={() => (setAmount(""), setError(null), setStep({ name: "form", action: "withdraw", symbol: coin.symbol }))}>
                Withdraw
              </Button>
            </div>
          </div>
        );
      })}

      <Risks />
      <p className="px-1 text-xs text-ink-faint">
        <Link href={`/wallet${keep}`} className="hover:underline">
          Back to your wallet
        </Link>
      </p>
    </>,
  );
}
