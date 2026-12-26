"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { wallet } from "@umbra/core";
import { sendErrorMessage, useWalletSend, walletClient, type PreparedSend } from "@/lib/wallet";
import { WalletDone } from "./wallet-done";
import { Bone } from "./skeleton";
import { Button, Card, Input, Spinner } from "./ui";

const QrScanner = dynamic(() => import("./qr-scanner").then((m) => m.QrScanner), { ssr: false });

/** SUI left behind by "Max" so the transfer can still pay its own network fee. */
const SUI_FEE_RESERVE = 20_000_000n; // 0.02 SUI

type Step = { name: "form" } | { name: "review"; prepared: PreparedSend } | { name: "done"; prepared: PreparedSend; digest: string };

const amountText = (coin: wallet.WalletCoin, value: bigint) => `${wallet.formatAmount(value, coin.decimals, coin.decimals)} ${coin.symbol}`;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <span className="shrink-0 text-sm text-ink-soft">{label}</span>
      <span className="min-w-0 text-right text-sm font-semibold text-ink">{children}</span>
    </div>
  );
}

/**
 * "Send": form -> review -> sent. The review step shows a transfer that has
 * already been built and dry-run on the network, and the confirm button signs
 * exactly those bytes.
 */
export function WalletSend({
  address,
  config,
  balances,
  viewOnly,
}: {
  address: string;
  config: wallet.WalletConfig;
  balances: wallet.WalletBalance[];
  /** development preview of someone else's address: nothing can be signed */
  viewOnly: boolean;
}) {
  const { prepare, send, canSign } = useWalletSend();
  const router = useRouter();

  // Start on the first coin the account actually holds.
  const [symbol, setSymbol] = useState(() => (balances.find((b) => b.total > 0n) ?? balances[0])?.coin.symbol ?? "");
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  /** the .sui name the reviewed address was looked up from, if a name was typed */
  const [toName, setToName] = useState<string | null>(null);
  /** what the typed .sui name points to, looked up as it is typed, so a wrong name shows before Review */
  const [lookup, setLookup] = useState<{ for: string; state: "checking" } | { for: string; state: "found"; address: string } | { for: string; state: "problem"; text: string } | null>(null);

  useEffect(() => {
    const typed = recipient.trim().toLowerCase();
    if (!walletClient || !wallet.looksLikeName(typed)) {
      setLookup(null);
      return;
    }
    let stale = false;
    setLookup({ for: typed, state: "checking" });
    // a moment after the typing stops, so a half-typed name isn't looked up letter by letter
    const wait = setTimeout(async () => {
      try {
        const found = await wallet.resolveRecipient(walletClient!, typed);
        if (!stale) setLookup({ for: typed, state: "found", address: found.address });
      } catch (e) {
        if (!stale) setLookup({ for: typed, state: "problem", text: sendErrorMessage(e) });
      }
    }, 500);
    return () => {
      stale = true;
      clearTimeout(wait);
    };
  }, [recipient]);
  const [step, setStep] = useState<Step>({ name: "form" });
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = balances.find((b) => b.coin.symbol === symbol) ?? balances[0];
  if (!selected) return null;
  const coin = selected.coin;
  // Read the address as it is typed, so a wrong one is caught here and not at Review.
  const hint = wallet.recipientHint(recipient);
  const own = hint?.state === "ok" && hint.address === wallet.parseRecipient(address);
  const toReady = hint ? hint.state === "ok" : lookup?.state === "found";
  let typedAmount: bigint | null = null;
  try {
    typedAmount = amount.trim() ? wallet.toBaseUnits(amount, coin.decimals) : null;
  } catch {
    typedAmount = null;
  }
  const amountReady = typedAmount !== null && typedAmount > 0n && typedAmount <= selected.total;
  const max = coin.gasless ? selected.total : selected.total > SUI_FEE_RESERVE ? selected.total - SUI_FEE_RESERVE : 0n;

  async function review() {
    setError(null);
    let value: bigint;
    let to: wallet.Recipient;
    try {
      value = wallet.toBaseUnits(amount, coin.decimals);
      if (value <= 0n) throw new wallet.WalletInputError("Enter an amount");
      if (value > selected!.total) throw new wallet.WalletInputError(`You only have ${amountText(coin, selected!.total)}`);
    } catch (e) {
      setError(sendErrorMessage(e));
      return;
    }
    setBusy(true);
    try {
      // A .sui name is looked up here; the address it points to is what is reviewed and signed.
      if (!walletClient) throw new Error("The wallet isn't available here");
      to = await wallet.resolveRecipient(walletClient, recipient);
      setToName(to.name);
      setStep({ name: "review", prepared: await prepare(address, { coin, amount: value, recipient: to.address }) });
    } catch (e) {
      setError(sendErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(prepared: PreparedSend) {
    setError(null);
    setBusy(true);
    try {
      const { digest } = await send(prepared);
      setStep({ name: "done", prepared, digest });
    } catch (e) {
      setError(sendErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setAmount("");
    setRecipient("");
    setToName(null);
    setError(null);
    setStep({ name: "form" });
  }

  // A tap fills in an amount: round dollar sums for a dollar coin, shares of the balance otherwise.
  const unit = 10n ** BigInt(coin.decimals);
  const quick: { label: string; value: bigint }[] = coin.stable
    ? [5n, 10n, 50n].filter((n) => n * unit <= max).map((n) => ({ label: `$${n}`, value: n * unit }))
    : max > 0n
      ? [
          { label: "25%", value: max / 4n },
          { label: "50%", value: max / 2n },
        ]
      : [];
  if (max > 0n) quick.push({ label: "Max", value: max });

  if (step.name === "done") {
    const sent = amountText(step.prepared.coin, step.prepared.amount);
    const who = toName ?? `${step.prepared.recipient.slice(0, 6)}…${step.prepared.recipient.slice(-4)}`;
    return (
      <WalletDone
        title={`Sent ${sent}`}
        detail={<span className="font-mono text-xs">to {toName ? `${toName} (` : ""}{step.prepared.recipient.slice(0, 10)}…{step.prepared.recipient.slice(-6)}{toName ? ")" : ""}</span>}
        justNow={`Sent ${sent} to ${who} just now`}
        receiptUrl={wallet.explorerTxUrl(config.network, step.digest)}
        again="Send again"
        onAgain={reset}
      />
    );
  }

  if (step.name === "review") {
    const p = step.prepared;
    return (
      <Card className="p-5">
        <h2 className="text-lg font-bold">Check and send</h2>
        <div className="mt-3 divide-y divide-[color:var(--glass-border)]">
          <Row label="You send">{amountText(p.coin, p.amount)}</Row>
          <Row label="To">
            {toName ? <span className="block text-[15px] font-bold">{toName}</span> : null}
            <code className="break-all font-mono text-[12.5px] font-medium leading-relaxed">{p.recipient}</code>
            {toName ? <span className="mt-1 block text-xs text-ink-faint">The address this name points to right now. Check it is who you mean.</span> : null}
          </Row>
          {/* A paid transfer can still net out to zero: merging many small coins refunds more storage than the fee costs. */}
          <Row label="Network fee">{p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}</Row>
        </div>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
          Transfers can&apos;t be undone, so check the address.
          {p.gasless && config.network === "mainnet" ? " Paying into an exchange for the first time? Send a small amount first." : ""}
        </p>
        {viewOnly ? <p className="mt-3 text-sm font-medium text-ink-soft">Preview only: sign in on the live site to send.</p> : null}
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variant="accent" disabled={busy || viewOnly || !canSign} onClick={() => confirm(p)}>
            {busy ? <Spinner className="border-on-accent" /> : null}
            {busy ? "Sending…" : `Send ${amountText(p.coin, p.amount)}`}
          </Button>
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
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">Send</h2>

      <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Coin">
        {balances.map((b) => {
          const on = b.coin.symbol === coin.symbol;
          return (
            <button
              key={b.coin.symbol}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setSymbol(b.coin.symbol);
                setError(null);
              }}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                on ? "bg-ink text-on-ink" : "border border-[color:var(--glass-border)] text-ink-soft hover:text-ink"
              }`}
            >
              {b.coin.symbol}
            </button>
          );
        })}
      </div>

      <label className="mt-4 block">
        <span className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink-faint">
          <span>Amount</span>
          <span className="normal-case tracking-normal">You have {amountText(coin, selected.total)}</span>
        </span>
        <div className="relative mt-1.5">
          <Input
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
            className="pr-20 font-mono"
          />
          <button
            type="button"
            disabled={max <= 0n}
            onClick={() => {
              setAmount(wallet.formatUnits(max, coin.decimals));
              setError(null);
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-3 py-1 text-xs font-bold text-accent hover:bg-surface-muted disabled:opacity-40"
          >
            Max
          </button>
        </div>
      </label>

      {quick.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {quick.map((q) => {
            const on = typedAmount === q.value;
            return (
              <button
                key={q.label}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setAmount(wallet.formatUnits(q.value, coin.decimals));
                  setError(null);
                }}
                className={`rounded-full px-3.5 py-1.5 text-[13px] font-bold transition-[background-color,color,transform] active:scale-95 ${on ? "bg-ink text-on-ink" : "bg-surface-muted text-ink"}`}
              >
                {q.label}
              </button>
            );
          })}
        </div>
      ) : null}
      {typedAmount !== null && typedAmount > selected.total ? (
        <p className="mt-2 text-[13px] text-danger">You only have {amountText(coin, selected.total)}.</p>
      ) : null}

      <label className="mt-4 block">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">To</span>
        <span className="mt-1.5 flex gap-2">
          <Input
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="name.sui or 0x… address"
            value={recipient}
            onChange={(e) => {
              setRecipient(e.target.value);
              setError(null);
            }}
            className="min-w-0 flex-1 font-mono text-[13px]"
          />
          <button
            type="button"
            aria-label="Scan a QR code"
            title="Scan a QR code"
            onClick={(e) => {
              // inside the label: don't hand the click on to the input
              e.preventDefault();
              setScanning(true);
            }}
            className="grid w-12 shrink-0 place-items-center rounded-2xl bg-ink text-on-ink"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3.5" y="3.5" width="6" height="6" rx="1" />
              <rect x="14.5" y="3.5" width="6" height="6" rx="1" />
              <rect x="3.5" y="14.5" width="6" height="6" rx="1" />
              <path d="M14.5 14.5h2.5v2.5M20.5 14.5v0M14.5 20.5h0M20.5 17.5v3h-3" />
            </svg>
          </button>
        </span>
      </label>
      {/* The camera only fills in "To"; the address is reviewed before anything is signed. */}
      {scanning ? (
        <QrScanner
          onClose={() => setScanning(false)}
          onRequest={(query) => router.push(`/wallet/pay?${query}`)}
          onFound={(found) => {
            setRecipient(found);
            setError(null);
            setScanning(false);
          }}
        />
      ) : null}
      {hint ? (
        <p aria-live="polite" className={`mt-2 flex items-start gap-2 text-[13px] ${hint.state === "problem" ? "text-danger" : hint.state === "ok" ? "text-ink" : "text-ink-faint"}`}>
          {hint.state === "ok" ? (
            <>
              <svg className="mt-0.5 h-4 w-4 shrink-0 text-[#16c784]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <span>{own ? "A valid Sui address. It is this wallet: you would be sending to yourself." : "A valid Sui address."}</span>
            </>
          ) : (
            hint.text
          )}
        </p>
      ) : null}
      {lookup ? (
        <p aria-live="polite" className={`mt-2 flex items-start gap-2 text-[13px] ${lookup.state === "problem" ? "text-danger" : lookup.state === "found" ? "text-ink" : "text-ink-faint"}`}>
          {lookup.state === "checking" ? (
            <span role="status" aria-label={`Looking up ${lookup.for}`} className="block w-full space-y-1.5 py-0.5">
              <Bone className="h-3 w-4/5" />
            </span>
          ) : lookup.state === "found" ? (
            <>
              <svg className="mt-0.5 h-4 w-4 shrink-0 text-[#16c784]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <span>
                <b className="font-bold">{lookup.for}</b> is a registered name. It points to{" "}
                <span className="font-mono">
                  {lookup.address.slice(0, 10)}…{lookup.address.slice(-6)}
                </span>
              </span>
            </>
          ) : (
            lookup.text
          )}
        </p>
      ) : null}

      <Link href={`/wallet/link${viewOnly ? window.location.search : ""}`} className="mt-3 flex min-h-12 items-center gap-3 rounded-2xl bg-surface-muted px-3.5 py-2.5 transition-transform active:scale-[0.985]">
        <svg className="h-5 w-5 shrink-0 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M10 13.5a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.200 1.200M14 10.500a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.200-1.200" />
        </svg>
        <span className="min-w-0 flex-1 text-[13.5px] font-bold leading-snug">They have no wallet? Send a link instead</span>
        <svg className="h-4 w-4 shrink-0 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m9 6 6 6-6 6" />
        </svg>
      </Link>

      {coin.gasless ? (
        <p className="mt-3 text-[13px] text-ink-soft">No network fee for {coin.symbol}. You don&apos;t need any SUI to send it.</p>
      ) : (
        <p className="mt-3 text-[13px] text-ink-soft">Sending {coin.symbol} costs a small network fee, paid from the same balance.</p>
      )}
      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}

      <Button size="lg" className="mt-5 w-full transition-opacity duration-300" disabled={busy || !amountReady || !toReady} onClick={review}>
        {busy ? <Spinner className="border-on-ink" /> : null}
        {busy ? "Checking…" : amountReady ? `Review ${wallet.formatAmount(typedAmount!, coin.decimals, coin.stable ? 2 : 4)} ${coin.symbol}` : "Review"}
      </Button>
    </Card>
  );
}
