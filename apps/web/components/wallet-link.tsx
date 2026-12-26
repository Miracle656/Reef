"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { cardPicture } from "@/lib/claim-art/picture";
import type { LinkFacts } from "@/lib/server/claim-link";
import { claimLink, wallet } from "@umbra/core";
import { UnsureError, shorten, useMakeLink, useOwnLinks, useTakeBack, type OwnLink, type PreparedLink, type ReadyToTakeBack } from "@/lib/claim-link";
import { claimErrorMessage } from "@/lib/use-claim";
import { walletConfig } from "@/lib/config";
import { sendErrorMessage, useUsdPrices, useWalletBalances, useWalletOwner } from "@/lib/wallet";
import { AppShell } from "./app-shell";
import { ClaimCard } from "./claim-card";
import { CoinIcon } from "./coin-icon";
import { Bone, FormSkeleton, RowsSkeleton } from "./skeleton";
import { toast } from "./toaster";
import { Button, Card, Input, Spinner } from "./ui";
import { Sheet } from "./wallet-home";

const label = "font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint";
const BIG = "text-[52px] font-black leading-none tracking-[-0.035em]";
const FROM_KEY = "reef:links:my-name";

type Step = { name: "form" } | { name: "check"; prepared: PreparedLink } | { name: "ready"; prepared: PreparedLink };

/** /wallet/link: send money with a link, and the links sent before. */
export function WalletLink() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { address, viewOnly } = useWalletOwner();
  const balances = useWalletBalances(address);
  useEffect(() => {
    if (mounted && (!walletConfig || !address)) router.replace("/wallet");
  }, [mounted, address, router]);
  const keep = mounted && viewOnly ? window.location.search : "";

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-4 pb-4 lg:max-w-5xl">
        <div className="relative flex h-11 items-center justify-center">
          <Link href={`/wallet${keep}`} aria-label="Back to wallet" className="absolute left-0 grid h-11 w-11 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
          </Link>
          <h1 className="text-[17px] font-bold">Send with a link</h1>
        </div>
        {!mounted || !address ? (
          <FormSkeleton />
        ) : balances.isError ? (
          <Card className="p-5">
            <p className="text-sm text-ink-soft">
              Couldn&apos;t load your wallet.{" "}
              <button type="button" className="font-semibold underline" onClick={() => balances.refetch()}>
                Try again
              </button>
            </p>
          </Card>
        ) : !balances.data ? (
          <FormSkeleton />
        ) : (
          <Maker address={address} balances={balances.data} viewOnly={viewOnly} />
        )}
      </div>
    </AppShell>
  );
}

function Maker({ address, balances, viewOnly }: { address: string; balances: wallet.WalletBalance[]; viewOnly: boolean }) {
  const { prepare, make, canSign } = useMakeLink();
  const prices = useUsdPrices();
  const [step, setStep] = useState<Step>({ name: "form" });
  // Start on the first coin the wallet holds; dollars come first in the wallet's own order.
  const [first, setFirst] = useState(() => (balances.find((b) => b.total > 0n) ?? balances[0])!.coin.symbol);
  const [amount, setAmount] = useState("");
  const [second, setSecond] = useState<string | null>(null);
  const [secondAmount, setSecondAmount] = useState("");
  const [look, setLook] = useState<claimLink.LinkLook>(claimLink.PLAIN_LOOK);
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the last link's answer got lost: said above the list that will settle it */
  const [notice, setNotice] = useState<string | null>(null);

  // The name is the same every time: remember it on this device.
  useEffect(() => {
    try {
      setFrom(localStorage.getItem(FROM_KEY) ?? "");
    } catch {
      /* typed each time */
    }
  }, []);

  const held = (symbol: string) => balances.find((b) => b.coin.symbol === symbol)!;
  const typed = useMemo(() => {
    const read = (text: string, coin: wallet.WalletCoin): bigint | null => {
      try {
        const v = text.trim() ? wallet.toBaseUnits(text, coin.decimals) : 0n;
        return v > 0n ? v : null;
      } catch {
        return null;
      }
    };
    const one = balances.find((b) => b.coin.symbol === first)!.coin;
    const two = second ? balances.find((b) => b.coin.symbol === second)!.coin : null;
    const a = read(amount, one);
    const b = two ? read(secondAmount, two) : null;
    const parts: claimLink.LinkPart[] = [...(a !== null ? [{ coin: one, amount: a }] : []), ...(two && b !== null ? [{ coin: two, amount: b }] : [])];
    // In the wallet's own order, so the picture reads "$10.00 + 2 SUI" however it was typed.
    return balances.flatMap((h) => parts.filter((p) => p.coin.symbol === h.coin.symbol));
  }, [amount, secondAmount, first, second, balances]);
  const money = claimLink.moneyText(typed);

  /** What stops these amounts, said while typing; null when nothing does. */
  const problem = useMemo(() => {
    if (typed.length === 0) return null;
    try {
      claimLink.checkParts(typed, balances);
      return null;
    } catch (e) {
      return sendErrorMessage(e);
    }
  }, [typed, balances]);
  const wordsProblem = useMemo(() => {
    try {
      claimLink.checkWords({ from, note });
      return null;
    } catch (e) {
      return sendErrorMessage(e);
    }
  }, [from, note]);
  const others = balances.filter((b) => b.coin.symbol !== first && b.coin.symbol !== second && b.total > 0n);
  const incomplete = second !== null && typed.length < 2;

  async function next() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const prepared = await prepare(address, typed, look, { from, note });
      try {
        localStorage.setItem(FROM_KEY, prepared.words.from ?? "");
      } catch {
        /* typed again next time */
      }
      setStep({ name: "check", prepared });
      window.scrollTo?.({ top: 0 });
    } catch (e) {
      setError(sendErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(prepared: PreparedLink) {
    setError(null);
    setBusy(true);
    try {
      await make(prepared);
      setStep({ name: "ready", prepared });
    } catch (e) {
      if (e instanceof UnsureError) {
        // Not a failure and not a success: go where it will show which.
        reset();
        setNotice(e.message);
        window.scrollTo?.({ top: 0 });
      } else setError(sendErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setAmount("");
    setSecond(null);
    setSecondAmount("");
    setNote("");
    setError(null);
    setStep({ name: "form" });
  }

  const list = (
    <div className="space-y-4">
      {notice ? (
        <p role="status" className="reef-rise rounded-[24px] bg-surface-muted p-4 text-[14.5px] font-semibold leading-relaxed">
          {notice}
        </p>
      ) : null}
      <YourLinks address={address} hide={step.name === "ready" ? step.prepared.address : null} />
    </div>
  );

  if (step.name === "ready") {
    return (
      <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-5 lg:space-y-0">
        <Ready prepared={step.prepared} onAgain={reset} />
        {list}
      </div>
    );
  }

  if (step.name === "check") {
    const p = step.prepared;
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <div className="reef-rise">
          <ClaimCard look={p.look} amount={claimLink.moneyText(p.parts)} />
        </div>
        <Card className="reef-rise p-5">
          <h2 className="text-[22px] font-black leading-tight tracking-tight">Put {claimLink.moneyText(p.parts)} in this link?</h2>
          <ul className="mt-3 divide-y divide-[color:var(--glass-border)]">
            <Fact title="The first person to take it gets it">Send it to one person, privately. Not in a group or a status.</Fact>
            <Fact title="Take it back any time before that">Nobody opened it? It&apos;s still yours. You&apos;ll find it in Your links, on any of your devices.</Fact>
            <Fact title={p.fee === 0n ? "No fee" : `Network fee ${wallet.formatAmount(p.fee, 9, 6)} SUI`}>
              {p.gasless ? "Nothing to make it, nothing to open it." : p.parts.some((x) => x.coin.symbol === "SUI") ? "Opening it costs a tiny bit of the SUI inside." : "Paid from your SUI."}
            </Fact>
          </ul>
          {viewOnly ? <p className="mt-3 text-sm font-medium text-ink-soft">Preview only: sign in on the live site to make a link.</p> : null}
          {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
          <Button size="lg" className="mt-4 w-full" disabled={busy || viewOnly || !canSign} onClick={() => confirm(p)}>
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "Making it…" : `Put ${claimLink.moneyText(p.parts)} in`}
          </Button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError(null);
              setStep({ name: "form" });
            }}
            className="mt-3 block h-11 w-full text-center text-sm font-semibold text-ink-soft"
          >
            Change something
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className={`flex gap-4 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-5 ${notice ? "flex-col-reverse" : "flex-col"}`}>
      <div className="space-y-4">
        {/* ---- how much ---- */}
        <Card className="reef-rise p-5">
          <AmountRow
            held={held(first)}
            value={amount}
            onValue={(v) => (setAmount(v), setError(null))}
            choices={balances.filter((b) => b.coin.symbol !== second)}
            onCoin={(s) => (setFirst(s), setAmount(""), setError(null))}
            price={prices.data?.SUI}
            big
          />
          {second ? (
            <div className="mt-5 border-t border-[color:var(--glass-border)] pt-5">
              <AmountRow
                held={held(second)}
                value={secondAmount}
                onValue={(v) => (setSecondAmount(v), setError(null))}
                choices={balances.filter((b) => b.coin.symbol !== first)}
                onCoin={(s) => (setSecond(s), setSecondAmount(""), setError(null))}
                price={prices.data?.SUI}
                onRemove={() => (setSecond(null), setSecondAmount(""), setError(null))}
              />
            </div>
          ) : others.length > 0 ? (
            <button
              type="button"
              onClick={() => setSecond(others[0]!.coin.symbol)}
              className="mt-4 inline-flex h-11 items-center gap-2.5 rounded-full bg-surface-muted pl-2 pr-4 text-sm font-bold transition-transform active:scale-95"
            >
              <CoinIcon symbol={others[0]!.coin.symbol} size={28} />
              Add {others[0]!.coin.symbol} too
            </button>
          ) : null}
          {problem ? <p className="mt-3 text-sm text-danger">{problem}</p> : null}
        </Card>

        {/* ---- how it looks ---- */}
        <Card className="reef-rise overflow-hidden p-0" style={{ animationDelay: "70ms" }}>
          <CardPicker look={look} onLook={setLook} amount={money || "$0.00"} />
          <div className="space-y-3 px-5 pb-5">
            <label className="block">
              <span className="text-[13px] font-bold text-ink-soft">Your name</span>
              <Input className="mt-1.5 h-12" value={from} maxLength={claimLink.FROM_MAX} autoComplete="given-name" placeholder="So they know it's you" onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="block">
              <span className="flex justify-between text-[13px] font-bold text-ink-soft">
                A note <span className="font-medium tabular-nums">{note.length > 60 ? `${note.length} of ${claimLink.NOTE_MAX}` : "Optional"}</span>
              </span>
              <Input className="mt-1.5 h-12" value={note} maxLength={claimLink.NOTE_MAX} placeholder="Enjoy it" onChange={(e) => setNote(e.target.value)} />
            </label>
            {wordsProblem ? <p className="text-sm text-danger">{wordsProblem}</p> : <p className="text-[13px] leading-relaxed text-ink-soft">Only the person who opens the link sees these. They aren&apos;t in the picture, and ReeF can&apos;t read them.</p>}
            <button
              type="button"
              role="switch"
              aria-checked={look.surprise}
              onClick={() => setLook({ ...look, surprise: !look.surprise })}
              className="flex min-h-14 w-full items-center justify-between gap-4 rounded-2xl bg-surface-muted px-4 py-3 text-left"
            >
              <span>
                <span className="block text-[15px] font-bold leading-tight">Keep the amount a surprise</span>
                <span className="mt-0.5 block text-[13px] text-ink-soft">The picture won&apos;t show it.</span>
              </span>
              <span className={`relative h-8 w-[52px] shrink-0 rounded-full transition-colors duration-300 ${look.surprise ? "bg-accent" : "bg-[color:color-mix(in_srgb,var(--ink)_18%,transparent)]"}`}>
                <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-[left] duration-300 ease-[cubic-bezier(.22,1,.36,1)] ${look.surprise ? "left-[24px]" : "left-1"}`} />
              </span>
            </button>
          </div>
        </Card>

        {error ? <p className="px-1 text-sm text-danger">{error}</p> : null}
        <Button size="lg" className="w-full" disabled={busy || typed.length === 0 || incomplete || Boolean(problem) || Boolean(wordsProblem)} onClick={next}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {busy ? "One moment…" : money && !problem ? `Make a link with ${money}` : "Make a link"}
        </Button>
      </div>
      {list}
    </div>
  );
}

function Fact({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 py-3">
      <svg className="mt-0.5 h-5 w-5 shrink-0 text-[#16c784]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M20 6 9 17l-5-5" />
      </svg>
      <span>
        <span className="block text-[15px] font-bold leading-snug">{title}</span>
        <span className="mt-0.5 block text-[13.5px] leading-relaxed text-ink-soft">{children}</span>
      </span>
    </li>
  );
}

/** One coin and how much of it: a very large number, the coin beside it, what the wallet holds, and quick amounts. */
function AmountRow({
  held,
  value,
  onValue,
  choices,
  onCoin,
  price,
  big = false,
  onRemove,
}: {
  held: wallet.WalletBalance;
  value: string;
  onValue: (v: string) => void;
  choices: wallet.WalletBalance[];
  onCoin: (symbol: string) => void;
  price: bigint | undefined;
  big?: boolean;
  onRemove?: () => void;
}) {
  const { coin, total } = held;
  const max = coin.symbol === "SUI" ? (total > claimLink.LINK_FEE_RESERVE ? total - claimLink.LINK_FEE_RESERVE : 0n) : total;
  const unit = 10n ** BigInt(coin.decimals);
  const quick: [string, bigint][] = (coin.stable ? [5n, 10n, 20n, 50n] : [1n, 5n, 10n]).filter((n) => n * unit <= max).slice(0, 3).map((n) => [coin.stable ? `$${n}` : `${n} ${coin.symbol}`, n * unit]);
  if (max > 0n) quick.push(["Max", max]);
  let now: bigint | null = null;
  try {
    now = value.trim() ? wallet.toBaseUnits(value, coin.decimals) : null;
  } catch {
    now = null;
  }
  const nextCoin = () => onCoin(choices[(choices.findIndex((c) => c.coin.symbol === coin.symbol) + 1) % choices.length]!.coin.symbol);
  const worth = !coin.stable && price && now ? `about $${wallet.formatAmount((now * price) / unit, 6)}` : null;
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={nextCoin}
          disabled={choices.length < 2}
          aria-label={`${coin.symbol}. Change coin`}
          className="inline-flex h-11 items-center gap-2 rounded-full border border-[color:var(--glass-border)] bg-surface-glass pl-1.5 pr-3 text-[15px] font-bold transition-transform active:scale-95"
        >
          <CoinIcon symbol={coin.symbol} size={32} />
          {coin.symbol}
          {choices.length > 1 ? (
            <svg className="h-4 w-4 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M8 9l4-4 4 4M8 15l4 4 4-4" />
            </svg>
          ) : null}
        </button>
        <span className="flex items-center gap-2 text-sm text-ink-soft">
          You have {coin.stable ? "$" : ""}
          {wallet.formatAmount(total, coin.decimals, coin.stable ? 2 : 4)}
          {onRemove ? (
            <button type="button" onClick={onRemove} aria-label={`Take ${coin.symbol} out`} className="-mr-2 grid h-11 w-11 place-items-center rounded-full text-ink-soft hover:text-ink">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          ) : null}
        </span>
      </div>
      <label className={`mt-3 flex items-baseline gap-1 ${big ? BIG : "text-[36px] font-black leading-none tracking-[-0.03em]"}`}>
        {coin.stable ? <span className={value ? "" : "text-ink-faint"}>$</span> : null}
        <input
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-label={`How much ${coin.symbol}`}
          value={value}
          onChange={(e) => onValue(e.target.value.replace(/[^\d.,]/g, ""))}
          className="w-full min-w-0 bg-transparent text-ink placeholder:text-ink-faint focus:outline-none"
        />
      </label>
      {worth ? <p className="mt-1 text-sm text-ink-soft">{worth}</p> : null}
      {quick.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {quick.map(([name, v]) => (
            <button
              key={name}
              type="button"
              aria-pressed={now === v}
              onClick={() => onValue(wallet.formatUnits(v, coin.decimals))}
              className={`h-10 rounded-full px-4 text-sm font-bold transition-[background-color,color,transform] active:scale-95 ${now === v ? "bg-ink text-on-ink" : "bg-surface-muted text-ink"}`}
            >
              {name}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-soft">This wallet has no {coin.symbol} yet.</p>
      )}
    </div>
  );
}

/** The cards, one a swipe apart, each showing the real amount. The names underneath jump to one. */
function CardPicker({ look, onLook, amount }: { look: claimLink.LinkLook; onLook: (look: claimLink.LinkLook) => void; amount: string }) {
  const track = useRef<HTMLDivElement>(null);
  const settling = useRef<ReturnType<typeof setTimeout>>(undefined);
  const go = (slug: claimLink.CardSlug) => {
    onLook({ ...look, card: slug });
    const i = claimLink.CARDS.findIndex((c) => c.slug === slug);
    const el = track.current?.children[i] as HTMLElement | undefined;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el) track.current!.scrollTo({ left: el.offsetLeft - (track.current!.clientWidth - el.clientWidth) / 2, behavior: smooth ? "smooth" : "auto" });
  };
  // Swiping picks the card that comes to rest in the middle.
  const onScroll = () => {
    clearTimeout(settling.current);
    settling.current = setTimeout(() => {
      const t = track.current;
      if (!t) return;
      const middle = t.scrollLeft + t.clientWidth / 2;
      let best = 0;
      [...t.children].forEach((c, i) => {
        const el = c as HTMLElement;
        const was = t.children[best] as HTMLElement;
        if (Math.abs(el.offsetLeft + el.clientWidth / 2 - middle) < Math.abs(was.offsetLeft + was.clientWidth / 2 - middle)) best = i;
      });
      const slug = claimLink.CARDS[best]!.slug;
      if (slug !== look.card) onLook({ ...look, card: slug });
    }, 90);
  };
  return (
    <div className="pt-5">
      <p className={`${label} px-5`}>What they&apos;ll see</p>
      <div ref={track} onScroll={onScroll} className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {claimLink.CARDS.map((c) => (
          <button key={c.slug} type="button" onClick={() => go(c.slug)} aria-label={`${c.title} card`} aria-pressed={look.card === c.slug} className="w-[86%] shrink-0 snap-center rounded-[20px] transition-transform duration-300 active:scale-[0.985]">
            <ClaimCard look={{ card: c.slug, surprise: look.surprise }} amount={amount} small />
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Card" className="mt-3 flex gap-2 overflow-x-auto px-5 md:flex-wrap pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {claimLink.CARDS.map((c) => {
          const on = look.card === c.slug;
          return (
            <button
              key={c.slug}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => go(c.slug)}
              className={`h-10 shrink-0 rounded-full px-4 text-[13.5px] font-bold transition-[background-color,color,transform] active:scale-95 ${on ? "bg-ink text-on-ink" : "bg-surface-muted text-ink"}`}
            >
              {c.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The link is made: the card, and the ways to hand it over. */
function Ready({ prepared, onAgain }: { prepared: PreparedLink; onAgain: () => void }) {
  const money = claimLink.moneyText(prepared.parts);
  // Chat apps fetch the picture once and give it a few seconds. So wait until our
  // server sees the money and has that very picture drawn, but never for long:
  // the link works either way.
  const [drawn, setDrawn] = useState(false);
  // Shorter to look at, when ReeF could keep a code for it; the long one opens just the same.
  const [url, setUrl] = useState(prepared.url);
  useEffect(() => {
    let gone = false;
    const until = Date.now() + 9_000;
    void (async () => {
      while (!gone && Date.now() < until) {
        const facts = await fetch(`/api/claim/${prepared.id}`, { cache: "no-store", signal: AbortSignal.timeout(5_000) })
          .then((r) => (r.ok ? (r.json() as Promise<LinkFacts>) : null))
          .catch(() => null);
        if (facts?.state === "waiting") {
          const [short] = await Promise.all([shorten(prepared.sender, prepared), fetch(cardPicture(prepared.id, facts), { signal: AbortSignal.timeout(5_000) }).catch(() => {})]);
          if (!gone) setUrl(short);
          break;
        }
        await new Promise((r) => setTimeout(r, 900));
      }
      if (!gone) setDrawn(true);
    })();
    return () => {
      gone = true;
    };
  }, [prepared]);
  return (
    <Card className="reef-rise p-5 text-center">
      <div className="claim-seal">
        <ClaimCard look={prepared.look} amount={money} />
      </div>
      <h2 className="mt-5 text-[26px] font-black leading-tight tracking-tight">Your link is ready</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-ink-soft">{money} is inside. The first person to take it gets it, so send it to one person.</p>
      <ShareButtons url={url} wait={!drawn} />
      <button type="button" onClick={onAgain} className="mt-3 h-11 text-sm font-semibold text-ink-soft">
        Make another
      </button>
    </Card>
  );
}

/** Share, copy, or show as a code. Never through a web page of somebody else's: the link is the money. */
function ShareButtons({ url, wait = false }: { url: string; /** the preview picture is still being drawn */ wait?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast("This browser won't copy. Hold the link to copy it yourself.");
      setCode(true);
    }
  };
  return (
    <div className="mt-5">
      <div className="flex gap-2.5">
        {canShare ? (
          <Button
            size="lg"
            className="flex-1"
            disabled={wait}
            onClick={() => {
              // The link alone: a message around it can stop some apps from drawing the picture.
              navigator.share({ url }).catch(() => {});
            }}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 15V4M8 7.500 12 3.500l4 4M5 13v5.500A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V13" />
            </svg>
            {wait ? "Almost…" : "Send it"}
          </Button>
        ) : null}
        <Button size="lg" variant={canShare ? "outline" : "primary"} className="flex-1" disabled={wait} onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
      <button type="button" aria-expanded={code} onClick={() => setCode((v) => !v)} className="mt-3 h-11 text-sm font-semibold text-accent">
        {code ? "Hide the code" : "Show it as a code to scan"}
      </button>
      {code ? (
        <div className="reef-rise mx-auto mt-1 w-fit">
          <div className="rounded-3xl bg-white p-4">
            <QRCodeSVG value={url} size={208} bgColor="#ffffff" fgColor="#0b0b0f" level="L" aria-label="The link as a QR code" />
          </div>
          <p className="mt-3 max-w-[240px] select-all break-all text-left font-mono text-[11px] leading-relaxed text-ink-soft">{url}</p>
        </div>
      ) : null}
    </div>
  );
}

const STATE: Record<claimLink.LinkState, { text: string; dot: string }> = {
  waiting: { text: "Waiting", dot: "bg-sun" },
  claimed: { text: "Collected", dot: "bg-[#16c784]" },
  returned: { text: "Taken back", dot: "bg-[color:color-mix(in_srgb,var(--ink)_30%,transparent)]" },
  unknown: { text: "Checking", dot: "bg-[color:color-mix(in_srgb,var(--ink)_30%,transparent)]" },
};
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const ago = (at: number | null): string => {
  if (at === null) return "";
  const mins = Math.floor((Date.now() - at) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} hr ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};
const WEEK = 7 * 24 * 60 * 60_000;

/** The links this wallet made, and where each stands. */
function YourLinks({ address, hide }: { address: string; hide: string | null }) {
  const { links, loading, error, refetch, lookFurther, looking } = useOwnLinks(address);
  const [open, setOpen] = useState<string | null>(null);
  const shown = links.filter((l) => l.address !== hide);
  const chosen = links.find((l) => l.address === open) ?? null;
  return (
    <Card className="reef-rise p-2" style={{ animationDelay: "140ms" }}>
      <p className={`${label} px-3 pb-1 pt-3`}>Your links</p>
      {loading && links.length === 0 ? (
        <RowsSkeleton rows={2} />
      ) : shown.length === 0 ? (
        <p className="px-3 pb-4 pt-1 text-sm leading-relaxed text-ink-soft">
          {error ? (
            <>
              They can&apos;t be read right now.{" "}
              <button type="button" className="font-semibold underline" onClick={() => refetch()}>
                Try again
              </button>
            </>
          ) : (
            "Links you make show up here, with who has opened theirs."
          )}
        </p>
      ) : (
        <ul>
          {shown.map((l) => (
            <li key={l.address}>
              <button type="button" onClick={() => setOpen(l.address)} className="flex w-full items-center gap-3 rounded-[20px] p-3 text-left transition-colors hover:bg-[color:color-mix(in_srgb,var(--ink)_5%,transparent)]">
                <span className="w-[76px] shrink-0">
                  <ClaimCard look={{ card: l.kept?.card ?? "cash", surprise: false }} amount="" small bare used={l.state === "claimed" ? "collected" : l.state === "returned" ? "back" : false} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-bold leading-tight tabular-nums">{l.amount || "Money"}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-soft">
                    <span className={`h-2 w-2 rounded-full ${STATE[l.state].dot}`} aria-hidden />
                    {STATE[l.state].text}
                    {l.state === "waiting" && l.at ? ` · made ${ago(l.at)}` : l.taken?.at ? ` ${ago(l.taken.at)}` : ""}
                  </span>
                </span>
                <svg className="h-4 w-4 shrink-0 text-ink-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </button>
              {l.state === "waiting" && l.at && Date.now() - l.at > WEEK ? <p className="-mt-1 px-3 pb-3 pl-[103px] text-[13px] text-ink-soft">Nobody opened it in a week. Remind them, or take it back.</p> : null}
            </li>
          ))}
        </ul>
      )}
      {lookFurther ? (
        <button type="button" onClick={lookFurther} disabled={looking} className="mx-auto mb-1 flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold text-ink-soft">
          {looking ? <Spinner /> : null}
          {looking ? "Looking…" : "Look further back"}
        </button>
      ) : null}
      <Sheet open={chosen !== null} onClose={() => setOpen(null)} label="Your link">
        {chosen ? <OneLink address={address} link={chosen} /> : null}
      </Sheet>
    </Card>
  );
}

/** One of your links: hand it over again, or take the money back. */
function OneLink({ address, link }: { address: string; link: OwnLink }) {
  const { prepare, take: takeNow } = useTakeBack();
  const [asking, setAsking] = useState(false);
  const [ready, setReady] = useState<ReadyToTakeBack | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [back, setBack] = useState<string | null>(null);
  const url = link.kept?.url ?? null;
  // Made before short links, or while they were out of reach: try again now, quietly.
  useEffect(() => {
    if (url && link.state === "waiting") void shorten(address, { id: link.id, address: link.address, url });
  }, [address, url, link.id, link.address, link.state]);
  /** Get everything ready while the question is on the screen, so the prompt can follow the tap at once. */
  async function ask() {
    setError(null);
    setReady(null);
    setAsking(true);
    try {
      setReady(await prepare(address, { id: link.id, address: link.address, url }));
    } catch (e) {
      setAsking(false);
      setError(claimErrorMessage(e));
    }
  }
  async function take() {
    if (!ready) return;
    setError(null);
    setBusy(true);
    try {
      const got = await takeNow(ready);
      setBack(claimLink.moneyText(got.parts) || link.amount);
    } catch (e) {
      setError(claimErrorMessage(e));
      // What was ready is for a balance that may have changed: get it ready again on the next tap.
      setAsking(false);
      setReady(null);
    } finally {
      setBusy(false);
    }
  }
  const used = back || link.state === "returned" ? "back" : link.state === "claimed" ? "collected" : false;
  return (
    <div className="space-y-4 px-2 pb-2">
      <ClaimCard look={{ card: link.kept?.card ?? "cash", surprise: false }} amount={link.amount} used={used} />
      {back ? (
        <div className="text-center" role="status">
          <h2 className="text-[24px] font-black tracking-tight">{back} is back in your wallet</h2>
          <p className="mt-1 text-sm text-ink-soft">The link doesn&apos;t open anything any more.</p>
        </div>
      ) : link.state === "waiting" || link.state === "unknown" ? (
        <>
          <div>
            <h2 className="text-[24px] font-black leading-tight tracking-tight">{link.amount || "Money"}, waiting</h2>
            {link.kept?.note ? <p className="mt-1 text-[15px] text-ink-soft">&ldquo;{link.kept.note}&rdquo;</p> : null}
          </div>
          {url ? (
            <ShareButtons url={url} />
          ) : (
            <p className="text-sm leading-relaxed text-ink-soft">This link was made on another device, or before you last signed out, so it can&apos;t be sent again from here. You can still take the money back.</p>
          )}
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {asking ? (
            <div className="rounded-3xl bg-surface-muted p-4">
              <p className="text-[15px] font-bold">Take {link.amount || "it"} back?</p>
              <p className="mt-0.5 text-[13.5px] leading-relaxed text-ink-soft">The link stops working for whoever you sent it to.</p>
              <div className="mt-3 flex gap-2.5">
                <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setAsking(false)}>
                  Leave it
                </Button>
                <Button className="flex-1" disabled={busy || !ready} onClick={take}>
                  {busy || !ready ? <Spinner className="border-on-ink" /> : null}
                  {busy ? "Taking it back…" : "Take it back"}
                </Button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={ask} className="h-11 w-full text-sm font-semibold text-ink-soft">
              Take the money back
            </button>
          )}
        </>
      ) : (
        <div>
          <h2 className="text-[24px] font-black leading-tight tracking-tight">
            {link.amount || "The money"} {link.state === "claimed" ? "was collected" : "came back to you"}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            {link.state === "claimed" && link.taken?.who ? `By ${short(link.taken.who)}` : "Into this wallet"}
            {link.taken?.at ? `, ${ago(link.taken.at)}` : ""}
          </p>
        </div>
      )}
      {!link.amount ? <Bone className="h-0" /> : null}
    </div>
  );
}
