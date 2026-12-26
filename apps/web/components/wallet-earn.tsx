"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { earn, wallet } from "@umbra/core";
import { CoinIcon } from "./coin-icon";
import { Big, BigBalance, BigInput, Fact, Job, JobEnd, JobPage, JobSkeleton, JobStuck, Pill, Wrong, bigCoin } from "./job";
import { Bone } from "./skeleton";
import { Button, Spinner } from "./ui";
import { WalletDone } from "./wallet-done";
import { walletConfig } from "@/lib/config";
import { earnErrorMessage, useEarn, useEarnActions, type PreparedEarn } from "@/lib/earn";
import { TONE } from "@/lib/tones";
import { useWalletBalances, useWalletOwner } from "@/lib/wallet";

type Step =
  | { name: "list" }
  | { name: "form"; action: earn.EarnAction; symbol: string }
  /** built by the server, run and checked here; nothing has been signed */
  | { name: "review"; prepared: PreparedEarn }
  | { name: "done"; prepared: PreparedEarn; digest: string };

const rateText = (r: earn.EarnRate | undefined) => (r ? `${r.apy.toFixed(2)}%` : "—");

/** What anyone putting money here should know: one line always in view, the rest a tap away. */
function Risks() {
  const [open, setOpen] = useState(false);
  return (
    <div className="on-tint rounded-[26px] p-4 @3xl:p-5" style={{ background: TONE.plain }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start gap-3 text-left">
        <span className="min-w-0 flex-1">
          <b className="block text-[22px] font-black leading-[1.05] tracking-[-0.035em]">This isn&apos;t a bank account.</b>
          <span className="mt-1.5 block text-[16px] font-medium leading-snug">The rate moves, withdrawals can wait, and nothing is insured.</span>
        </span>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black/10">
          <svg className={`h-5 w-5 transition-transform duration-300 ${open ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </button>
      {open ? (
        <ul className="job-in mt-4 space-y-3 text-[15.5px] leading-snug">
          <li>
            <b className="font-black">The rate moves.</b> It is what borrowers are paying today, not a promise. Part of it may be paid in a reward token.
          </li>
          <li>
            <b className="font-black">Withdrawals can wait.</b> Your dollars are lent out. If most of the pool is on loan, you may have to try again later.
          </li>
          <li>
            <b className="font-black">It isn&apos;t a bank.</b> Your dollars go to NAVI, a lending protocol on Sui, not to ReeF. NAVI can pause, and lending protocols have lost money before. Nothing here is insured.
          </li>
          <li>
            <b className="font-black">Each step needs a little SUI</b> for the network fee, unlike sending dollars.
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
    <section className="px-1">
      <h2 className="text-[28px] font-black leading-none tracking-[-0.045em]">How it works</h2>
      <ol className="mt-4 space-y-4">
        {steps.map(([title, body], n) => (
          <li key={title} className="flex gap-4">
            <span className="on-tint grid h-11 w-11 shrink-0 place-items-center rounded-full text-[20px] font-black" style={{ background: TONE.earn }}>
              {n + 1}
            </span>
            <span className="text-[16px] leading-snug text-ink-soft">
              <b className="block text-[18px] font-black tracking-[-0.02em] text-ink">{title}</b>
              {body}
            </span>
          </li>
        ))}
      </ol>
    </section>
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
  const shell = (children: ReactNode) => <JobPage href={`/wallet${keep}`}>{children}</JobPage>;

  if (!mounted || !walletConfig || !address) return shell(<JobSkeleton tone="earn" title="Earn" />);

  const coins = earn.earnCoins(walletConfig);
  if (coins.length === 0 || (info.data && !info.data.available)) {
    return shell(
      <JobStuck tone="earn" title="Earn">
        Earn isn&apos;t available here right now.
      </JobStuck>,
    );
  }
  const held = (symbol: string) => balances.data?.find((b) => b.coin.symbol === symbol)?.total ?? 0n;
  const supplied = (symbol: string) => info.data?.positions.find((p) => p.symbol === symbol)?.supplied ?? 0n;
  const rate = (symbol: string) => info.data?.rates.find((r) => r.symbol === symbol);
  const text = (c: wallet.WalletCoin, v: bigint) => `${wallet.formatAmount(v, c.decimals, 2)} ${c.symbol}`;
  const big = (c: wallet.WalletCoin, v: bigint) => bigCoin(c.stable, c.symbol, wallet.formatAmount(v, c.decimals, 2));
  const total = coins.reduce((sum, c) => sum + supplied(c.symbol), 0n);

  if (step.name === "done") {
    const p = step.prepared;
    const what = p.action === "deposit" ? `Deposited ${text(p.coin, p.moved)}` : `Withdrew ${text(p.coin, p.moved)}`;
    return shell(
      <WalletDone
        tone="earn"
        word={p.action === "deposit" ? "Deposited" : "Withdrew"}
        amount={big(p.coin, p.moved)}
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
    const back = () => {
      setError(null);
      setStep({ name: "form", action: p.action, symbol: p.coin.symbol });
    };
    return shell(
      <Job
        tone="earn"
        title={p.action === "deposit" ? "Check and deposit" : "Check and withdraw"}
        step="review"
        onBack={busy ? undefined : back}
        top={
          <>
            <p className="text-[17px] font-bold">{p.action === "deposit" ? "You deposit" : "You get back"}</p>
            <Big {...big(p.coin, p.moved)} max={190} className="mt-1" />
            <p className="mt-3 flex items-center gap-2 text-[17px] font-bold">
              <CoinIcon symbol={p.coin.symbol} size={26} /> {text(p.coin, p.moved)}
            </p>
          </>
        }
      >
        <dl>
          <Fact label={p.action === "deposit" ? "Into" : "From"}>NAVI, on Sui</Fact>
          {p.action === "deposit" ? (
            <Fact label="Rate today" note={`it changes${r && r.rewardApy > 0 ? `; ${r.rewardApy.toFixed(2)}% of it is a reward token` : ""}`}>
              {rateText(r)} a year
            </Fact>
          ) : null}
          <Fact label="Network fee">{p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}</Fact>
        </dl>
        <p className="mt-3 text-[16px] leading-snug text-ink-soft">
          {p.action === "deposit" ? "Your dollars leave this wallet and are lent out on NAVI. You can ask for them back at any time, and they come when the pool has them free." : "This was run on the network just now and it would go through."}
        </p>
        <JobEnd>
          {viewOnly ? <p className="text-[15px] font-bold">Preview only: sign in on the live site to do this.</p> : null}
          {error ? <Wrong>{error}</Wrong> : null}
          <Button
            size="lg"
            className="w-full"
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
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "Working…" : p.action === "deposit" ? "Confirm deposit" : "Confirm withdrawal"}
          </Button>
          <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={back}>
            Back
          </Button>
        </JobEnd>
      </Job>,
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
      <Job
        tone="earn"
        title={step.action === "deposit" ? `Deposit ${coin.name}` : `Withdraw ${coin.name}`}
        step="form"
        onBack={() => (setError(null), setStep({ name: "list" }))}
        top={
          <>
            <p className="flex items-center gap-2 text-[17px] font-bold">
              <CoinIcon symbol={coin.symbol} size={26} /> {step.action === "deposit" ? `Earning ${rateText(rate(coin.symbol))} a year today` : "Back to this wallet"}
            </p>
            <div className="mt-1">
              <BigInput label={`${coin.symbol} amount`} prefix="$" max={190} value={amount} onValue={(v) => (setAmount(v), setError(null))} />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-[15px] font-bold">
                {step.action === "deposit" ? "In your wallet" : "Deposited"}: {text(coin, available)}
              </p>
              <Pill disabled={available <= 0n} className="shrink-0 px-5" onClick={() => (setAmount(wallet.formatUnits(available, coin.decimals)), setError(null))}>
                Use all
              </Pill>
            </div>
          </>
        }
      >
        <JobEnd>
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={busy || !amount.trim()} onClick={review}>
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "Checking…" : "Review"}
          </Button>
          <p className="text-[15px] leading-snug text-ink-soft">Needs a little SUI in the wallet for the network fee.</p>
        </JobEnd>
      </Job>,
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
    <Job
      tone="earn"
      title="Earn"
      step="list"
      top={
        total > 0n ? (
          <>
            <p className="text-[17px] font-bold">Earning right now</p>
            <BigBalance text={totalText} max={210} />
            <p className="mt-3 max-w-[460px] text-[18px] font-bold leading-snug">is lent out on NAVI, earning about {earningText} a year at today&apos;s rate.</p>
          </>
        ) : (
          <>
            <p className="text-[50px] font-black leading-[0.94] tracking-[-0.05em] [text-wrap:balance] @3xl:text-[76px]">Let your dollars earn while they sit.</p>
            <p className="mt-4 max-w-[460px] text-[18px] font-bold leading-snug">
              {best && yearly(held(best.coin.symbol), best.apy)
                ? `Your ${text(best.coin, held(best.coin.symbol))} would earn about ${yearly(held(best.coin.symbol), best.apy)} a year at today's rate.`
                : "Lend them out on NAVI for a rate that moves, and take them back when you like."}
            </p>
          </>
        )
      }
    >
      <div className="space-y-3">
        {info.isError ? (
          <div className="mb-6">
            <Wrong>Earn can&apos;t be read right now. Your money isn&apos;t affected.</Wrong>
            <Button className="mt-3" onClick={() => info.refetch()}>
              Try again
            </Button>
          </div>
        ) : null}

        {coins.map((coin) => {
          const r = rate(coin.symbol);
          const inWallet = held(coin.symbol);
          const dep = supplied(coin.symbol);
          const could = yearly(inWallet, r?.apy);
          const does = yearly(dep, r?.apy);
          return (
            <section key={coin.symbol} className="rounded-[26px] bg-[color:var(--field)] p-4 @3xl:p-5">
              <div className="flex items-center gap-3">
                <CoinIcon symbol={coin.symbol} size={48} />
                <h2 className="min-w-0 flex-1 text-[20px] font-black leading-tight tracking-[-0.025em]">{coin.name}</h2>
                <p className="text-right leading-none">
                  {info.isLoading ? <Bone className="h-8 w-24" /> : <span className="text-[34px] font-black tracking-[-0.045em]">{rateText(r)}</span>}
                  <span className="mt-0.5 block text-[14px] font-medium text-ink-soft">a year</span>
                </p>
              </div>
              <p className="mt-2 text-[14.5px] text-ink-soft">{r && r.rewardApy > 0 ? `${r.baseApy.toFixed(2)}% in dollars + ${r.rewardApy.toFixed(2)}% in a reward token` : "Paid in dollars"}</p>

              {dep > 0n ? (
                <div className="on-tint mt-3 rounded-[20px] px-4 py-3.5" style={{ background: TONE.earn }}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[15px] font-medium">You have deposited</span>
                    <span className="text-[20px] font-black tracking-[-0.03em]">{text(coin, dep)}</span>
                  </div>
                  {does ? <p className="mt-1 text-right text-[14.5px] font-bold">earning about {does} a year</p> : null}
                </div>
              ) : null}

              <p className="mt-3 text-[16px] leading-snug text-ink-soft">
                {inWallet > 0n ? (
                  <>
                    You have <b className="font-black text-ink">{text(coin, inWallet)}</b> in your wallet{dep > 0n ? " as well" : ""}.{could ? ` Deposited, it would earn about ${could} a year.` : ""}
                  </>
                ) : dep > 0n ? (
                  `No more ${coin.symbol} in your wallet to add.`
                ) : (
                  `You have no ${coin.symbol} in your wallet yet.`
                )}
              </p>

              <div className={`mt-4 grid gap-2.5 ${dep > 0n ? "grid-cols-2" : "grid-cols-1"}`}>
                <Button size="lg" className="px-4" disabled={!info.data || inWallet <= 0n} onClick={() => open("deposit", coin.symbol)}>
                  {dep > 0n ? "Add more" : `Deposit ${coin.symbol}`}
                </Button>
                {dep > 0n ? (
                  <Button size="lg" variant="outline" className="px-4" disabled={!info.data} onClick={() => open("withdraw", coin.symbol)}>
                    Withdraw
                  </Button>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>

      <div className="mt-7 space-y-8">
        {total > 0n ? null : <HowItWorks />}
        <Risks />
        {total > 0n ? <HowItWorks /> : null}
      </div>
    </Job>,
  );
}
