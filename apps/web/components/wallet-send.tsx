"use client";

import { useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { wallet } from "@umbra/core";
import { sendErrorMessage, useWalletSend, walletClient, type PreparedSend } from "@/lib/wallet";
import { coinInLink } from "@/lib/wallet-nav";
import { CoinIcon } from "./coin-icon";
import { Big, BigInput, Choice, Fact, GLYPH, Glyph, Job, JobEnd, Name, Pill, ToneLink, Wrong, bigCoin } from "./job";
import { WalletDone } from "./wallet-done";
import { Bone } from "./skeleton";
import { Button, Input, Spinner } from "./ui";

const QrScanner = dynamic(() => import("./qr-scanner").then((m) => m.QrScanner), { ssr: false });

/** SUI left behind by "Max" so the transfer can still pay its own network fee. */
const SUI_FEE_RESERVE = 20_000_000n; // 0.02 SUI

type Step = { name: "form" } | { name: "review"; prepared: PreparedSend } | { name: "done"; prepared: PreparedSend; digest: string };

const amountText = (coin: wallet.WalletCoin, value: bigint) => `${wallet.formatAmount(value, coin.decimals, coin.decimals)} ${coin.symbol}`;

/** What reading the address found, under the field. */
function Found({ good, bad, children }: { good?: boolean; bad?: boolean; children: ReactNode }) {
  return (
    <p aria-live="polite" className={`mt-2.5 flex items-start gap-2 text-[15px] leading-snug ${bad ? "font-bold text-danger" : good ? "font-medium text-ink" : "text-ink-soft"}`}>
      {good ? (
        <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#16c784] text-[#04240f]">
          <Glyph d={GLYPH.check} className="h-3 w-3" width={4} />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">{children}</span>
    </p>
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

  // Start on the coin whose page this was opened from, or the first one the account actually holds.
  const [symbol, setSymbol] = useState(() => coinInLink(balances.map((b) => b.coin.symbol)) ?? (balances.find((b) => b.total > 0n) ?? balances[0])?.coin.symbol ?? "");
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
        if (!stale) setLookup({ for: found.name ?? typed, state: "found", address: found.address });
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

  const unitText = bigCoin(coin.stable, coin.symbol, "0");

  if (step.name === "done") {
    const p = step.prepared;
    const sent = amountText(p.coin, p.amount);
    const who = toName ?? `${p.recipient.slice(0, 6)}…${p.recipient.slice(-4)}`;
    return (
      <WalletDone
        tone="send"
        word="Sent"
        amount={bigCoin(p.coin.stable, p.coin.symbol, wallet.formatAmount(p.amount, p.coin.decimals, p.coin.decimals))}
        title={`Sent ${sent}`}
        detail={
          <>
            to {toName ? <b className="font-black">{toName} </b> : null}
            <span className="font-mono text-[14px]">
              {p.recipient.slice(0, 10)}…{p.recipient.slice(-6)}
            </span>
          </>
        }
        justNow={`Sent ${sent} to ${who} just now`}
        receiptUrl={wallet.explorerTxUrl(config.network, step.digest)}
        again="Send again"
        onAgain={reset}
      />
    );
  }

  if (step.name === "review") {
    const p = step.prepared;
    const back = () => {
      setError(null);
      setStep({ name: "form" });
    };
    return (
      <Job
        tone="send"
        title="Check and send"
        step="review"
        onBack={busy ? undefined : back}
        top={
          <>
            <p className="text-[17px] font-bold">You send</p>
            <Big {...bigCoin(p.coin.stable, p.coin.symbol, wallet.formatAmount(p.amount, p.coin.decimals, p.coin.decimals))} max={190} className="mt-1" />
            <p className="mt-3 flex items-center gap-2 text-[17px] font-bold">
              <CoinIcon symbol={p.coin.symbol} size={26} /> {amountText(p.coin, p.amount)}
            </p>
          </>
        }
      >
        <Name>To</Name>
        <div className="rounded-[22px] bg-[color:var(--field)] p-4">
          {toName ? <p className="mb-1 break-all text-[26px] font-black leading-tight tracking-[-0.03em]">{toName}</p> : null}
          <code className="block break-all font-mono text-[14px] font-medium leading-relaxed">{p.recipient}</code>
          {toName ? <p className="mt-2 text-[14px] leading-snug text-ink-soft">The address this name points to right now. Check it is who you mean.</p> : null}
        </div>
        {/* A paid transfer can still net out to zero: merging many small coins refunds more storage than the fee costs. */}
        <dl className="mt-3">
          <Fact label="Network fee">{p.fee === 0n ? "None" : `${wallet.formatAmount(p.fee, 9, 6)} SUI`}</Fact>
        </dl>
        <p className="text-[15px] leading-snug text-ink-soft">
          Transfers can&apos;t be undone, so check the address.
          {p.gasless && config.network === "mainnet" ? " Paying into an exchange for the first time? Send a small amount first." : ""}
        </p>
        <JobEnd>
          {viewOnly ? <p className="text-[15px] font-bold">Preview only: sign in on the live site to send.</p> : null}
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={busy || viewOnly || !canSign} onClick={() => confirm(p)}>
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "Sending…" : `Send ${amountText(p.coin, p.amount)}`}
          </Button>
          <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={back}>
            Back
          </Button>
        </JobEnd>
      </Job>
    );
  }

  return (
    <Job
      tone="send"
      title="Send"
      step="form"
      top={
        <>
          <BigInput
            label={`Amount in ${coin.symbol}`}
            prefix={coin.stable ? "$" : ""}
            suffix={coin.stable ? "" : unitText.small.trim()}
            max={190}
            value={amount}
            onValue={(v) => {
              setAmount(v);
              setError(null);
            }}
          />
          <p className="mt-3 text-[15px] font-bold" aria-live="polite">
            {typedAmount !== null && typedAmount > selected.total ? <span className="text-danger">You only have {amountText(coin, selected.total)}.</span> : <>You have {amountText(coin, selected.total)}</>}
          </p>
          {quick.length > 0 ? (
            <div className="mt-4 flex gap-2">
              {quick.map((q) => (
                <Pill
                  key={q.label}
                  on={typedAmount === q.value}
                  aria-pressed={typedAmount === q.value}
                  className="min-w-0 flex-1"
                  onClick={() => {
                    setAmount(wallet.formatUnits(q.value, coin.decimals));
                    setError(null);
                  }}
                >
                  {q.label}
                </Pill>
              ))}
            </div>
          ) : null}
          <Choice
            label="Coin"
            className="mt-2"
            value={coin.symbol}
            options={balances.map((b) => ({
              value: b.coin.symbol,
              show: (
                <>
                  <span className="-ml-2">
                    <CoinIcon symbol={b.coin.symbol} size={26} />
                  </span>
                  {b.coin.symbol}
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
        <Name>To</Name>
        <span className="flex gap-2">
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
            className="min-w-0 flex-1"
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
            className="grid h-14 w-14 shrink-0 place-items-center rounded-[20px] bg-ink text-on-ink transition-transform active:scale-95"
          >
            <Glyph d={GLYPH.scan} className="h-6 w-6" width={2.2} />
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
        <Found good={hint.state === "ok"} bad={hint.state === "problem"}>
          {hint.state === "ok" ? (own ? "A valid Sui address. It is this wallet: you would be sending to yourself." : "A valid Sui address.") : hint.text}
        </Found>
      ) : null}
      {lookup ? (
        <Found good={lookup.state === "found"} bad={lookup.state === "problem"}>
          {lookup.state === "checking" ? (
            <span role="status" aria-label={`Looking up ${lookup.for}`} className="block w-full space-y-1.5 py-0.5">
              <Bone className="h-3.5 w-4/5" />
            </span>
          ) : lookup.state === "found" ? (
            <>
              <b className="font-black">{lookup.for}</b> is a registered name. It points to{" "}
              <span className="whitespace-nowrap font-mono text-[14px]">
                {lookup.address.slice(0, 10)}…{lookup.address.slice(-6)}
              </span>
            </>
          ) : (
            lookup.text
          )}
        </Found>
      ) : null}

      <div className="mt-4">
        <ToneLink tone="link" icon="link" href={`/wallet/link${viewOnly ? window.location.search : ""}`}>
          They have no wallet? Send a link instead
        </ToneLink>
      </div>

      <JobEnd>
        {error ? <Wrong>{error}</Wrong> : null}
        <Button size="lg" className="w-full" disabled={busy || !amountReady || !toReady} onClick={review}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {busy ? "Checking…" : amountReady ? `Review ${wallet.formatAmount(typedAmount!, coin.decimals, coin.stable ? 2 : 4)} ${coin.symbol}` : "Review"}
        </Button>
        <p className="text-[15px] leading-snug text-ink-soft">
          {coin.gasless ? <>No network fee for {coin.symbol}. You don&apos;t need any SUI to send it.</> : <>Sending {coin.symbol} costs a small network fee, paid from the same balance.</>}
        </p>
      </JobEnd>
    </Job>
  );
}
