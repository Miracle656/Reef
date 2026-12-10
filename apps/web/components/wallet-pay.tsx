"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { payRequest, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { paidBefore, rememberPaid } from "@/lib/pay-request";
import { sendErrorMessage, useWalletBalances, useWalletOwner, useWalletSend, type PreparedSend } from "@/lib/wallet";
import { AppShell } from "./app-shell";
import { CopyButton } from "./copy-button";
import { PasskeySignIn } from "./passkey-sign-in";
import { FormSkeleton } from "./skeleton";
import { Button, Card, Spinner } from "./ui";
import { WalletDone } from "./wallet-done";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <span className="shrink-0 text-sm text-ink-soft">{label}</span>
      <span className="min-w-0 text-right text-sm font-semibold text-ink">{children}</span>
    </div>
  );
}

/**
 * /wallet/pay?to=…&coin=…&amount=…&for=…: someone asked to be paid, by link or
 * by QR code. The page shows exactly what is asked, to which address, and the
 * payment is still approved here with the payer's own passkey. The link fills
 * the form in; it can't do anything else.
 */
export function WalletPay() {
  const [query, setQuery] = useState<string | null>(null);
  useEffect(() => setQuery(window.location.search), []);
  const { address, viewOnly } = useWalletOwner();

  const read = useMemo(() => {
    if (query === null || !walletConfig) return null;
    try {
      return { req: payRequest.parsePayRequest(query, walletConfig) };
    } catch (e) {
      return { problem: sendErrorMessage(e) };
    }
  }, [query]);

  // The development preview's `?as=` rides along on the way back.
  const keep = viewOnly && query ? `?as=${new URLSearchParams(query).get("as") ?? ""}` : "";

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-4 pb-4">
        <div className="relative flex h-11 items-center justify-center">
          <Link href={`/wallet${keep}`} aria-label="Back to wallet" className="absolute left-0 grid h-11 w-11 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
          </Link>
          <h1 className="text-[17px] font-bold">Pay</h1>
        </div>
        <div className="reef-rise">
          {!walletConfig ? (
            <Card className="p-5">
              <p className="text-sm text-ink-soft">The wallet isn&apos;t switched on here.</p>
            </Card>
          ) : !read ? (
            <FormSkeleton />
          ) : "problem" in read ? (
            <Card className="p-5">
              <h2 className="text-lg font-bold">This link can&apos;t be paid</h2>
              <p className="mt-1 text-sm text-ink-soft">{read.problem} Ask whoever sent it for a new one.</p>
              <Link href="/wallet" className="mt-4 inline-block text-sm font-semibold text-accent underline-offset-4 hover:underline">
                Go to your wallet
              </Link>
            </Card>
          ) : (
            <PayBody req={read.req} address={address} viewOnly={viewOnly} config={walletConfig} keep={keep} />
          )}
        </div>
      </div>
    </AppShell>
  );
}

function PayBody({ req, address, viewOnly, config, keep }: { req: payRequest.PayRequest; address: string | null; viewOnly: boolean; config: wallet.WalletConfig; keep: string }) {
  const { prepare, send, canSign } = useWalletSend();
  const balances = useWalletBalances(address);
  const key = payRequest.payRequestQuery(req);
  const asks = payRequest.requestAmountText(req.coin, req.amount);
  const exact = `${wallet.formatUnits(req.amount, req.coin.decimals)} ${req.coin.symbol}`;

  const [prepared, setPrepared] = useState<PreparedSend | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [digest, setDigest] = useState<string | null>(null);
  const [before, setBefore] = useState<{ digest: string; at: number } | null>(null);
  useEffect(() => setBefore(paidBefore(key)), [key]);

  const held = balances.data?.find((b) => b.coin.symbol === req.coin.symbol)?.total;
  const own = address !== null && wallet.parseRecipient(address) === req.to;
  const enough = held !== undefined && held >= req.amount;

  // Build and dry-run the payment as soon as it can be paid, so the button signs at once
  // (a passkey prompt has to follow the tap), and again each minute so it doesn't go stale.
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!address || own || !enough || digest) return;
    let stale = false;
    prepare(address, { coin: req.coin, amount: req.amount, recipient: req.to })
      .then((p) => {
        if (stale) return;
        setPrepared(p);
        setProblem(null);
      })
      .catch((e) => {
        if (stale) return;
        setPrepared(null);
        setProblem(sendErrorMessage(e));
      });
    const again = setTimeout(() => setRound((n) => n + 1), 60_000);
    return () => {
      stale = true;
      clearTimeout(again);
    };
  }, [address, own, enough, digest, round, prepare, req.coin, req.amount, req.to]);

  async function pay(p: PreparedSend) {
    setError(null);
    setBusy(true);
    try {
      const done = await send(p);
      rememberPaid(key, done.digest);
      setDigest(done.digest);
    } catch (e) {
      setError(sendErrorMessage(e));
      // What was built may be spent or out of date now: build it afresh for the next try.
      setPrepared(null);
      setRound((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  if (digest) {
    return (
      <WalletDone
        title={`Paid ${asks}`}
        detail={
          <>
            {req.note ? <span className="block">{req.note}</span> : null}
            <span className="font-mono text-xs">
              to {req.to.slice(0, 10)}…{req.to.slice(-6)}
            </span>
          </>
        }
        justNow={`Paid ${asks}${req.note ? ` for ${req.note}` : ""} just now`}
        receiptUrl={wallet.explorerTxUrl(config.network, digest)}
      />
    );
  }

  return (
    <Card className="p-5">
      <p className="text-center text-xs font-semibold uppercase tracking-wide text-ink-faint">Payment request</p>
      <p className="mt-2 text-center text-[40px] font-black leading-none tracking-tight">{asks}</p>
      <p className="mt-2 text-center text-sm text-ink-soft">{req.coin.stable ? `${exact} on Sui` : "on Sui"}</p>

      <div className="mt-4 divide-y divide-[color:var(--glass-border)]">
        {req.note ? (
          <Row label="For">
            <span className="break-words">{req.note}</span>
            <span className="mt-0.5 block text-xs font-normal text-ink-faint">Written by whoever is asking</span>
          </Row>
        ) : null}
        <Row label="Pay to">
          <span className="flex items-start justify-end gap-2">
            <code className="break-all font-mono text-[12.5px] font-medium leading-relaxed">{req.to}</code>
            <CopyButton value={req.to} className="mt-0.5 shrink-0" />
          </span>
        </Row>
        {address && !own ? <Row label="Network fee">{prepared ? (prepared.fee === 0n ? "None" : `${wallet.formatAmount(prepared.fee, 9, 6)} SUI`) : req.coin.gasless ? "None" : "A little SUI"}</Row> : null}
        {address && !own && held !== undefined ? <Row label="You have">{`${wallet.formatAmount(held, req.coin.decimals, req.coin.stable ? 2 : 4)} ${req.coin.symbol}`}</Row> : null}
      </div>

      {!address ? (
        <>
          <p className="mt-4 text-sm text-ink-soft">Open your ReeF wallet to pay this, or create one in a few seconds. It works with your fingerprint, face or screen lock.</p>
          <div className="mt-3">
            <PasskeySignIn />
          </div>
          <p className="mt-4 text-[13px] leading-relaxed text-ink-soft">
            Paying from another wallet? Send exactly <b className="font-bold text-ink">{exact}</b> to the address above, on the Sui network only.
          </p>
        </>
      ) : own ? (
        <p className="mt-4 text-sm text-ink-soft">This is your own request. Send the link to whoever is paying you; you can&apos;t pay yourself.</p>
      ) : balances.isError ? (
        <p className="mt-4 text-sm text-ink-soft">
          Couldn&apos;t load your wallet.{" "}
          <button type="button" className="font-semibold underline" onClick={() => balances.refetch()}>
            Try again
          </button>
        </p>
      ) : held === undefined ? (
        <div className="mt-4">
          <FormSkeleton />
        </div>
      ) : !enough ? (
        <>
          <p className="mt-4 text-sm text-danger">
            You don&apos;t have enough {req.coin.symbol} for this: it needs {exact}.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href={`/wallet/receive${keep}`} className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-sm font-semibold text-on-ink">
              Add money
            </Link>
            {config.network === wallet.SWAP_NETWORK ? (
              <Link href={`/wallet/swap${keep}`} className="inline-flex h-11 items-center rounded-full border border-[color:var(--glass-border)] px-5 text-sm font-semibold text-ink">
                Swap to {req.coin.symbol}
              </Link>
            ) : null}
          </div>
        </>
      ) : (
        <>
          {before ? (
            <p className="mt-4 rounded-2xl bg-surface-muted px-4 py-3 text-[13px] leading-relaxed text-ink">
              You already paid this request from this device on {new Date(before.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.{" "}
              <a href={wallet.explorerTxUrl(config.network, before.digest)} target="_blank" rel="noreferrer" className="font-semibold text-accent underline-offset-4 hover:underline">
                See that receipt
              </a>
              . Paying again sends the money a second time.
            </p>
          ) : null}
          <p className="mt-4 text-[13px] leading-relaxed text-ink-soft">Only pay people and shops you know. A payment can&apos;t be undone.</p>
          {viewOnly ? <p className="mt-3 text-sm font-medium text-ink-soft">Preview only: sign in on the live site to pay.</p> : null}
          {problem ? <p className="mt-3 text-sm text-danger">{problem}</p> : null}
          {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
          <Button variant="accent" size="lg" className="mt-4 w-full" disabled={busy || viewOnly || !canSign || !prepared} onClick={() => prepared && pay(prepared)}>
            {busy || (!prepared && !problem) ? <Spinner className="border-on-accent" /> : null}
            {busy ? "Paying…" : !prepared && !problem ? "Getting ready…" : `Pay ${asks}${before ? " again" : ""}`}
          </Button>
        </>
      )}
    </Card>
  );
}
