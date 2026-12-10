"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { earn, wallet } from "@umbra/core";
import { AppShell } from "./app-shell";
import { CoinIcon } from "./coin-icon";
import { Bone, FormSkeleton } from "./skeleton";
import { RollingText, zeroed } from "./rolling";
import { Button, Card, Spinner } from "./ui";
import { WalletDone } from "./wallet-done";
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

/** What anyone putting money here should know: one line always in view, the rest a tap away. */
function Risks() {
  const [open, setOpen] = useState(false);
  return (
    <div className="wtile rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-5">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 text-left">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-muted text-ink">
          <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5M12 7.6v.2" />
          </svg>
        </span>
        <span className="min-w-0 flex-1 text-[13.5px] leading-snug text-ink-soft">
          <b className="text-ink">This isn&apos;t a bank account.</b> The rate moves, withdrawals can wait, and nothing is insured.
        </span>
        <svg className={`h-4 w-4 shrink-0 text-ink-faint transition-transform duration-300 ${open ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open ? (
        <ul className="reef-rise mt-4 space-y-2.5 text-[13.5px] leading-relaxed text-ink-soft">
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
      ) : null}
    </div>
  );
}

/** The three things that happen, in order. */
function HowItWorks() {
  const steps = [
    ["You deposit dollars", "They leave your wallet and are lent out on NAVI."],
    ["Borrowers pay you", "What they pay is the rate. It is added to your deposit as it goes."],
    ["Take it back when you like", "Your deposit and what it earned return to this wallet."],
  ] as const;
  return (
    <div className="wtile rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-5">
      <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">How it works</p>
      <ol className="mt-3 space-y-3">
        {steps.map(([title, body], n) => (
          <li key={title} className="flex gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-black text-on-ink">{n + 1}</span>
            <span className="text-[13.5px] leading-snug text-ink-soft">
              <b className="block text-[14.5px] text-ink">{title}</b>
              {body}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** What `amount` (6-decimal dollars) earns in a year at `apy` percent, as "$12.40" or "less than $0.01". */
function yearly(amount: bigint, apy: number | undefined): string | null {
  if (!apy || amount <= 0n) return null;
  const dollars = (Number(amount) / 1e6) * (apy / 100);
  return dollars < 0.01 ? "less than $0.01" : `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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
      <FormSkeleton />,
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
    const what = p.action === "deposit" ? `Deposited ${text(p.coin, p.moved)}` : `Withdrew ${text(p.coin, p.moved)}`;
    return shell(
      <WalletDone
        title={what}
        detail={p.action === "deposit" ? "It is earning on NAVI now." : "It is back in this wallet."}
        justNow={`${what} just now`}
        receiptUrl={wallet.explorerTxUrl(walletConfig.network, step.digest)}
        again="Back to Earn"
        onAgain={() => (setAmount(""), setStep({ name: "list" }))}
      />,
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

  // What the page is for, in dollars: what is earning now, and what the wallet's idle dollars could earn.
  const best = coins.reduce<{ coin: wallet.WalletCoin; apy: number } | null>((top, c) => {
    const apy = rate(c.symbol)?.apy ?? 0;
    return held(c.symbol) > 0n && apy > (top?.apy ?? 0) ? { coin: c, apy } : top;
  }, null);
  const earningYear = coins.reduce((sum, c) => sum + (Number(supplied(c.symbol)) / 1e6) * ((rate(c.symbol)?.apy ?? 0) / 100), 0);
  const earningText = earningYear < 0.01 ? "less than $0.01" : `$${earningYear.toFixed(2)}`;
  const totalText = wallet.formatAmount(total, 6);
  const open = (action: earn.EarnAction, symbol: string) => (setAmount(""), setError(null), setStep({ name: "form", action, symbol }));

  return shell(
    <>
      <section className="reef-hero reef-rise relative overflow-hidden rounded-[34px] px-5 pb-6 pt-5">
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] opacity-80">{total > 0n ? "Earning right now" : "Earn"}</p>
        {total > 0n ? (
          <>
            <p className="mt-2 flex items-start font-black leading-[0.9] tracking-[-0.04em]">
              <span className="mt-2 text-[28px] opacity-90">$</span>
              <RollingText className="text-[68px]" text={totalText} from={zeroed(totalText)} />
            </p>
            <p className="mt-3 text-[15px] font-semibold leading-snug">
              is lent out on NAVI, earning about {earningText} a year at today&apos;s rate.
            </p>
          </>
        ) : (
          <>
            <p className="mt-3 text-[30px] font-black leading-[1.05] tracking-[-0.03em]">Let your dollars earn while they sit.</p>
            <p className="mt-3 text-[15px] font-semibold leading-snug">
              {best && yearly(held(best.coin.symbol), best.apy)
                ? `Your ${text(best.coin, held(best.coin.symbol))} would earn about ${yearly(held(best.coin.symbol), best.apy)} a year at today's rate.`
                : "Lend them out on NAVI for a rate that moves, and take them back when you like."}
            </p>
          </>
        )}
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

      {coins.map((coin, n) => {
        const r = rate(coin.symbol);
        const inWallet = held(coin.symbol);
        const dep = supplied(coin.symbol);
        const could = yearly(inWallet, r?.apy);
        const does = yearly(dep, r?.apy);
        return (
          <div key={coin.symbol} className="wtile reef-rise rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4" style={{ animationDelay: `${(n + 1) * 70}ms` }}>
            <div className="flex items-center gap-3">
              <CoinIcon symbol={coin.symbol} />
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-bold leading-tight">{coin.name}</p>
                <p className="text-xs text-ink-faint">{r && r.rewardApy > 0 ? `${r.baseApy.toFixed(2)}% in dollars + ${r.rewardApy.toFixed(2)}% in a reward token` : "Paid in dollars"}</p>
              </div>
              <div className="rounded-full bg-[color:color-mix(in_srgb,#16c784_14%,transparent)] px-3 py-1.5 text-right">
                <span className="text-[17px] font-black leading-none tracking-tight text-[#0f9f69]">{info.isLoading ? <Bone className="h-[17px] w-14" /> : rateText(r)}</span>
                <span className="ml-1 text-[11px] font-semibold text-[#0f9f69]">a year</span>
              </div>
            </div>

            {dep > 0n ? (
              <div className="mt-3 rounded-2xl bg-surface-muted px-3.5 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] text-ink-soft">You have deposited</span>
                  <span className="text-[17px] font-black tracking-tight">{text(coin, dep)}</span>
                </div>
                {does ? <p className="mt-1 text-right text-xs font-semibold text-[#0f9f69]">earning about {does} a year</p> : null}
              </div>
            ) : null}

            <p className="mt-3 text-[13.5px] leading-snug text-ink-soft">
              {inWallet > 0n ? (
                <>
                  You have <b className="text-ink">{text(coin, inWallet)}</b> in your wallet{dep > 0n ? " as well" : ""}.{could ? ` Deposited, it would earn about ${could} a year.` : ""}
                </>
              ) : dep > 0n ? (
                `No more ${coin.symbol} in your wallet to add.`
              ) : (
                `You have no ${coin.symbol} in your wallet yet.`
              )}
            </p>

            <div className={`mt-3 grid gap-2.5 ${dep > 0n ? "grid-cols-2" : "grid-cols-1"}`}>
              <Button variant="accent" disabled={!info.data || inWallet <= 0n} onClick={() => open("deposit", coin.symbol)}>
                {dep > 0n ? "Add more" : `Deposit ${coin.symbol}`}
              </Button>
              {dep > 0n ? (
                <Button variant="outline" disabled={!info.data} onClick={() => open("withdraw", coin.symbol)}>
                  Withdraw
                </Button>
              ) : null}
            </div>
          </div>
        );
      })}

      {total > 0n ? null : <HowItWorks />}
      <Risks />
      {total > 0n ? <HowItWorks /> : null}
    </>,
  );
}
