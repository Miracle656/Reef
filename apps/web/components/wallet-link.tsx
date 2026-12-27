"use client";

import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cardPicture } from "@/lib/claim-art/picture";
import type { LinkFacts } from "@/lib/server/claim-link";
import { claimLink, fetchWithin, wallet } from "@umbra/core";
import { UnsureError, shorten, useMakeLink, useOwnLinks, useTakeBack, type OwnLink, type PreparedLink, type ReadyToTakeBack } from "@/lib/claim-link";
import { claimErrorMessage } from "@/lib/use-claim";
import { walletConfig } from "@/lib/config";
import { TONE } from "@/lib/tones";
import { sendErrorMessage, useUsdPrices, useWalletBalances, useWalletOwner } from "@/lib/wallet";
import { ClaimCard, MovingCard } from "./claim-card";
import { CoinIcon } from "./coin-icon";
import { BigInput, Choice, Fact, Frame, GLYPH, Glyph, Job, JobEnd, JobPage, JobSkeleton, JobStuck, Name, Notice, Pill, Switch, Wrong } from "./job";
import { ShareButtons } from "./share-buttons";
import { Door } from "./signed-out";
import { Sheet } from "./sheet";
import { Bone } from "./skeleton";
import { Button, Input, Spinner } from "./ui";

const TITLE = "Money links";
const FROM_KEY = "reef:links:my-name";
/** A sentence as large as a number. */
const SAID = "font-black leading-none tracking-[-0.03em] [text-wrap:balance]";

type Step = { name: "form" } | { name: "check"; prepared: PreparedLink } | { name: "ready"; prepared: PreparedLink };

/** /wallet/link: send money with a link, and the links sent before. */
export function WalletLink() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { address, viewOnly } = useWalletOwner();
  const balances = useWalletBalances(address);
  useEffect(() => {
    if (!walletConfig) router.replace("/wallet");
  }, [router]);
  const keep = mounted && viewOnly ? window.location.search : "";

  if (mounted && walletConfig && !address) return <Door to="link" />;
  return (
    <JobPage href={`/wallet${keep}`}>
      {mounted && address && balances.data ? (
        <Maker address={address} balances={balances.data} viewOnly={viewOnly} />
      ) : mounted && address && balances.isError ? (
        <JobStuck tone="link" title={TITLE} onRetry={() => void balances.refetch()}>
          Couldn&apos;t load your wallet.
        </JobStuck>
      ) : (
        <JobSkeleton tone="link" title={TITLE} />
      )}
    </JobPage>
  );
}

function Maker({ address, balances, viewOnly }: { address: string; balances: wallet.WalletBalance[]; viewOnly: boolean }) {
  const { prepare, make, canSign } = useMakeLink();
  const own = useOwnLinks(address);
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

  let job: ReactNode;
  if (step.name === "ready") {
    job = <Ready prepared={step.prepared} onAgain={reset} />;
  } else if (step.name === "check") {
    const p = step.prepared;
    const inside = claimLink.moneyText(p.parts);
    const back = () => {
      setError(null);
      setStep({ name: "form" });
    };
    job = (
      <Job
        tone="link"
        title="Check it"
        step="check"
        onBack={busy ? undefined : back}
        top={
          <>
            <MovingCard look={{ card: p.look.card, surprise: false }} amount={inside} to="open" />
            <h2 className={`${SAID} mt-5 text-[38px] md:mt-7 md:text-[56px]`}>Put {inside} in this link?</h2>
          </>
        }
      >
        <ul>
          <Say title="The first person to take it gets it">Send it to one person, privately. Not in a group or a status.</Say>
          <Say title="Take it back any time before that">Nobody opened it? It&apos;s still yours. You&apos;ll find it in Your links, on any of your devices.</Say>
          <Say title={p.fee === 0n ? "No fee" : `Network fee ${wallet.formatAmount(p.fee, 9, 6)} SUI`}>
            {p.gasless ? "Nothing to make it, nothing to open it." : p.parts.some((x) => x.coin.symbol === "SUI") ? "Opening it costs a tiny bit of the SUI inside." : p.fee === 0n ? "Making it costs nothing this time." : "Paid from your SUI."}
          </Say>
        </ul>
        <JobEnd>
          {viewOnly ? <p className="text-[15px] font-bold">Preview only: sign in on the live site to make a link.</p> : null}
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={busy || viewOnly || !canSign} onClick={() => confirm(p)}>
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "Making it…" : `Put ${inside} in`}
          </Button>
          <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={back}>
            Change something
          </Button>
        </JobEnd>
      </Job>
    );
  } else {
    const waiting = own.links.filter((l) => l.state === "waiting").length;
    job = (
      <Job
        tone="link"
        title={TITLE}
        step="form"
        right={
          own.links.length > 0 ? (
            <button
              type="button"
              onClick={() => document.getElementById(YOURS)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
              className={`inline-flex h-11 items-center gap-2 rounded-full bg-black/10 pl-4 text-[15px] font-bold transition-transform active:scale-95 ${waiting ? "pr-2" : "pr-4"}`}
            >
              Your links
              {waiting ? (
                <span className="grid h-7 min-w-7 place-items-center rounded-full bg-[#15151a] px-2 text-[14px] text-[#f6f5f1]">
                  {waiting}
                  <span className="sr-only"> waiting</span>
                </span>
              ) : null}
            </button>
          ) : null
        }
        top={
          <>
            <CardPicker look={look} onLook={setLook} amount={money || "$0.00"} />
            <div className="mt-4 @3xl:mt-6">
              <Amount
                held={held(first)}
                value={amount}
                onValue={(v) => (setAmount(v), setError(null))}
                choices={balances.filter((b) => b.coin.symbol !== second)}
                onCoin={(s) => (setFirst(s), setAmount(""), setError(null))}
                price={prices.data?.SUI}
                main
                beside={
                  !second && others.length > 0 ? (
                    <Pill onClick={() => setSecond(others[0]!.coin.symbol)} className="pl-2 pr-4">
                      <CoinIcon symbol={others[0]!.coin.symbol} size={28} />
                      Add {others[0]!.coin.symbol} too
                    </Pill>
                  ) : null
                }
              />
            </div>
            {second ? (
              <div className="mt-6">
                <Amount
                  held={held(second)}
                  value={secondAmount}
                  onValue={(v) => (setSecondAmount(v), setError(null))}
                  choices={balances.filter((b) => b.coin.symbol !== first)}
                  onCoin={(s) => (setSecond(s), setSecondAmount(""), setError(null))}
                  price={prices.data?.SUI}
                  onRemove={() => (setSecond(null), setSecondAmount(""), setError(null))}
                />
              </div>
            ) : null}
            {problem ? (
              <div className="mt-4">
                <Wrong>{problem}</Wrong>
              </div>
            ) : null}
          </>
        }
      >
        <label className="block">
          <Name>Your name</Name>
          <Input value={from} maxLength={claimLink.FROM_MAX} autoComplete="given-name" placeholder="So they know it's you" onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="mt-5 block">
          <Name aside={<span className="tabular-nums">{note.length > 60 ? `${note.length} of ${claimLink.NOTE_MAX}` : "Optional"}</span>}>A note</Name>
          <Input value={note} maxLength={claimLink.NOTE_MAX} placeholder="Enjoy it" onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="mt-3">
          {wordsProblem ? <Wrong>{wordsProblem}</Wrong> : <p className="text-[15px] leading-snug text-ink-soft">Only the person who opens the link sees these. They aren&apos;t in the picture, and ReeF can&apos;t read them.</p>}
        </div>
        <div className="mt-5">
          <Switch on={look.surprise} onChange={(surprise) => setLook({ ...look, surprise })} title="Keep the amount a surprise">
            The picture won&apos;t show it.
          </Switch>
        </div>
        {/* right under the last choice: beside two coins, the foot of the colour is off the screen */}
        <div className="mt-6 space-y-3">
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={busy || typed.length === 0 || incomplete || Boolean(problem) || Boolean(wordsProblem)} onClick={next}>
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "One moment…" : money && !problem ? `Make a link with ${money}` : "Make a link"}
          </Button>
        </div>
      </Job>
    );
  }

  // When an answer got lost, the list that will settle it comes first.
  return (
    <div className={notice ? "flex flex-col-reverse" : ""}>
      {job}
      {step.name === "check" ? null : <YourLinks address={address} own={own} hide={step.name === "ready" ? step.prepared.address : null} notice={notice} />}
    </div>
  );
}

/** Something true about the link, said before it is made. */
const Say = ({ title, children }: { title: string; children: ReactNode }) => (
  <li className="flex gap-3.5 border-b border-[color:var(--glass-border)] py-3.5 first:pt-0 last:border-0">
    <span className="on-tint mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: TONE.link }}>
      <Glyph d={GLYPH.check} className="h-[18px] w-[18px]" width={3} />
    </span>
    <span>
      <span className="block text-[18px] font-black leading-tight tracking-[-0.02em]">{title}</span>
      <span className="mt-1 block text-[15px] leading-snug text-ink-soft">{children}</span>
    </span>
  </li>
);

/** One coin and how much of it: a very large number, what the wallet holds, quick amounts, and the coins to choose from. */
function Amount({
  held,
  value,
  onValue,
  choices,
  onCoin,
  price,
  main = false,
  beside,
  onRemove,
}: {
  held: wallet.WalletBalance;
  value: string;
  onValue: (v: string) => void;
  choices: wallet.WalletBalance[];
  onCoin: (symbol: string) => void;
  price: bigint | undefined;
  main?: boolean;
  /** on the coins' line */
  beside?: ReactNode;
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
  const worth = !coin.stable && price && now ? `About $${wallet.formatAmount((now * price) / unit, 6)}. ` : "";
  return (
    <div>
      <div className="relative">
        <BigInput label={`How much ${coin.symbol}`} prefix={coin.stable ? "$" : ""} suffix={coin.stable ? "" : coin.symbol} max={main ? 124 : 84} value={value} onValue={(v) => onValue(v.replace(/[^\d.,]/g, ""))} first={main} />
        {onRemove ? (
          <button type="button" onClick={onRemove} aria-label={`Take ${coin.symbol} out`} className="absolute bottom-4 right-0 grid h-11 w-11 place-items-center rounded-full bg-black/10 transition-transform active:scale-90">
            <Glyph d="M6 6l12 12M18 6 6 18" />
          </button>
        ) : null}
      </div>
      <p className="mt-2.5 text-[15px] font-bold">
        {quick.length > 0 ? (
          <>
            {worth}You have {coin.stable ? "$" : ""}
            {wallet.formatAmount(total, coin.decimals, coin.stable ? 2 : 4)}
            {coin.stable ? "" : ` ${coin.symbol}`}
          </>
        ) : (
          `This wallet has no ${coin.symbol} yet.`
        )}
      </p>
      {quick.length > 0 ? (
        <div className="mt-3 flex gap-2">
          {quick.map(([name, v]) => (
            <Pill key={name} on={now === v} aria-pressed={now === v} onClick={() => onValue(wallet.formatUnits(v, coin.decimals))} className="min-w-0 flex-1">
              {name}
            </Pill>
          ))}
        </div>
      ) : null}
      {main || choices.length > 1 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <Choice
            label={main ? "Coin" : "Second coin"}
            value={coin.symbol}
            options={choices.map((b) => ({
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
            onChange={onCoin}
          />
          {beside}
        </div>
      ) : null}
    </div>
  );
}

/** The cards, one a swipe apart, each showing the real amount. The small ones underneath jump to theirs. */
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
  const edge = "-mx-4 px-4 md:-mx-7 md:px-7 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
  return (
    <div>
      <div ref={track} onScroll={onScroll} role="group" aria-label="What they'll see" className={`relative flex snap-x snap-mandatory gap-3 ${edge}`}>
        {claimLink.CARDS.map((c) => (
          <button key={c.slug} type="button" onClick={() => go(c.slug)} aria-label={`${c.title} card`} aria-pressed={look.card === c.slug} className="w-[88%] shrink-0 snap-center rounded-[24px] transition-transform duration-300 active:scale-[0.985]">
            <ClaimCard look={{ card: c.slug, surprise: look.surprise }} amount={amount} />
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Card" className={`mt-2 flex gap-1.5 py-1 @3xl:mx-0 @3xl:grid @3xl:grid-cols-8 @3xl:px-0 ${edge}`}>
        {claimLink.CARDS.map((c) => {
          const on = look.card === c.slug;
          return (
            <button key={c.slug} type="button" role="radio" aria-checked={on} aria-label={c.name} title={c.name} onClick={() => go(c.slug)} className="grid h-11 w-[70px] shrink-0 place-items-center transition-transform active:scale-95 @3xl:h-auto @3xl:w-auto">
              <span className={`block w-full overflow-hidden rounded-[11px] border-[3px] transition-colors duration-200 [&>span]:rounded-[7px] ${on ? "border-[#15151a]" : "border-transparent"}`}>
                <ClaimCard look={{ card: c.slug, surprise: false }} amount="" bare />
              </span>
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
    const ready = async () => {
      while (!gone && Date.now() < until) {
        const facts = await fetchWithin(5_000, `/api/claim/${prepared.id}`, { cache: "no-store" })
          .then((r) => (r.ok ? (r.json() as Promise<LinkFacts>) : null))
          .catch(() => null);
        if (facts?.state === "waiting") {
          const [short] = await Promise.all([shorten(prepared.sender, prepared), fetchWithin(5_000, cardPicture(prepared.id, facts)).catch(() => {})]);
          if (!gone) setUrl(short);
          break;
        }
        await new Promise((r) => setTimeout(r, 900));
      }
    };
    // The money is in the link by now. Whatever goes wrong with its picture or its short address, it has to be able to leave.
    void ready()
      .catch(() => {})
      .then(() => {
        if (!gone) setDrawn(true);
      });
    return () => {
      gone = true;
    };
  }, [prepared]);
  return (
    <Job
      tone="link"
      title="Your link is ready"
      quiet
      step="ready"
      top={
        <div className="my-auto grid gap-6 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] @3xl:items-center @3xl:gap-12">
          <MovingCard look={prepared.look} amount={money} to="closed" />
          <div>
            <p aria-hidden className={`${SAID} text-[52px] md:text-[76px]`}>
              Your link is ready
            </p>
            <p className="mt-3 text-[17px] font-medium leading-snug">{money} is inside. The first person to take it gets it, so send it to one person.</p>
            <ShareButtons url={url} wait={!drawn} className="mt-6" />
            <button type="button" onClick={onAgain} className="mt-1 h-11 text-[15px] font-bold underline underline-offset-4">
              Make another
            </button>
          </div>
        </div>
      }
    />
  );
}

const STATE: Record<claimLink.LinkState, { text: string; dot: string }> = {
  waiting: { text: "Waiting", dot: "bg-[#ff9d1c]" },
  claimed: { text: "Collected", dot: "bg-[#16c784]" },
  returned: { text: "Taken back", dot: "bg-ink/30" },
  unknown: { text: "Checking", dot: "bg-ink/30" },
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

const YOURS = "your-links";
type Own = ReturnType<typeof useOwnLinks>;

/** The links this wallet made, as the cards they are, and where each stands. */
function YourLinks({ address, own, hide, notice }: { address: string; own: Own; hide: string | null; /** the last link's answer got lost: said above the list that will settle it */ notice: string | null }) {
  const { links, loading, error, refetch, lookFurther, looking } = own;
  const [open, setOpen] = useState<string | null>(null);
  const shown = links.filter((l) => l.address !== hide);
  const chosen = links.find((l) => l.address === open) ?? null;
  const grid = "grid grid-cols-2 gap-x-3 gap-y-6 @3xl:grid-cols-4 @3xl:gap-x-4";
  return (
    <section id={YOURS} aria-labelledby={`${YOURS}-name`} className="px-4 pb-6 pt-9 @container md:px-1">
      {notice ? (
        <div className="mb-7">
          <Notice tone="link">{notice}</Notice>
        </div>
      ) : null}
      <h2 id={`${YOURS}-name`} className="text-[38px] font-black leading-none tracking-[-0.03em] @3xl:text-[52px]">
        Your links
      </h2>
      <div className="mt-5">
        {loading && links.length === 0 ? (
          <div role="status" aria-label="Loading" className={grid}>
            {[0, 1].map((i) => (
              <div key={i}>
                <Bone className="aspect-[1200/630] w-full rounded-[20px]" />
                <Bone className="mt-3 h-4 w-3/5 rounded-full" />
                <Bone className="mt-2 h-3 w-2/5 rounded-full" />
              </div>
            ))}
          </div>
        ) : shown.length === 0 ? (
          <p className="max-w-[460px] text-[17px] leading-snug text-ink-soft">
            {error ? (
              <>
                They can&apos;t be read right now.{" "}
                <button type="button" className="font-bold text-ink underline underline-offset-4" onClick={() => refetch()}>
                  Try again
                </button>
              </>
            ) : (
              "Links you make show up here, with who has opened theirs."
            )}
          </p>
        ) : (
          <ul className={grid}>
            {shown.map((l) => (
              <li key={l.address} className="[contain-intrinsic-size:auto_170px] [content-visibility:auto]">
                <button type="button" onClick={() => setOpen(l.address)} className="group block w-full text-left outline-none">
                  <span className="block rounded-[20px] -outline-offset-[4px] outline-ink transition-transform duration-300 group-hover:scale-[1.02] group-focus-visible:outline-[4px] group-active:scale-[0.98]">
                    <ClaimCard look={{ card: l.kept?.card ?? "cash", surprise: false }} amount={l.amount} small used={l.state === "claimed" ? "collected" : l.state === "returned" ? "back" : false} />
                  </span>
                  <span className="mt-2.5 block truncate text-[17px] font-black leading-tight tracking-[-0.025em] @3xl:text-[20px]">{l.amount || "Money"}</span>
                  <span className="mt-1 flex items-baseline gap-1.5 text-[14px] leading-snug text-ink-soft">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATE[l.state].dot}`} aria-hidden />
                    <span>
                      {STATE[l.state].text}
                      {l.state === "waiting" && l.at ? `, made ${ago(l.at)}` : l.taken?.at ? ` ${ago(l.taken.at)}` : ""}
                    </span>
                  </span>
                  {l.state === "waiting" && l.at && Date.now() - l.at > WEEK ? <span className="mt-1 block text-[14px] leading-snug">Nobody opened it in a week. Remind them, or take it back.</span> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {lookFurther ? (
        <Pill onClick={lookFurther} disabled={looking} className="mt-7 px-5">
          {looking ? <Spinner /> : null}
          {looking ? "Looking…" : "Look further back"}
        </Pill>
      ) : null}
      <Sheet open={chosen !== null} onClose={() => setOpen(null)} label="Your link">
        {chosen ? <OneLink key={chosen.address} address={address} link={chosen} /> : null}
      </Sheet>
    </section>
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
  const { close } = useContext(Frame);
  const used = back || link.state === "returned" ? "back" : link.state === "claimed" ? "collected" : false;
  const open = !back && (link.state === "waiting" || link.state === "unknown");
  // The answer to its transaction got lost: nobody can say yet that there is money in it.
  const unsure = link.state === "unknown";
  const card = <ClaimCard look={{ card: link.kept?.card ?? "cash", surprise: false }} amount={link.amount} used={used} />;

  if (!open) {
    return (
      <Job
        tone="link"
        title="Your link"
        step="used"
        top={
          <div role={back ? "status" : undefined}>
            {card}
            <p className={`${SAID} mt-5 text-[38px] md:text-[48px]`}>{back ? `${back} is back in your wallet` : `${link.amount || "The money"} ${link.state === "claimed" ? "was collected" : "came back to you"}`}</p>
            {back ? <p className="mt-3 text-[17px] font-medium leading-snug">The link doesn&apos;t open anything any more.</p> : null}
          </div>
        }
      >
        {back ? null : (
          <dl>
            <Fact label={link.state === "claimed" ? "Collected by" : "Went to"}>
              {link.state === "claimed" ? link.taken?.who ? <span className="font-mono text-[15px]">{short(link.taken.who)}</span> : "Whoever you sent it to" : "This wallet"}
            </Fact>
            {link.taken?.at ? <Fact label="When">{ago(link.taken.at)}</Fact> : null}
          </dl>
        )}
        <JobEnd>
          <Button size="lg" className="w-full" onClick={close}>
            Done
          </Button>
        </JobEnd>
      </Job>
    );
  }
  return (
    <Job
      tone="link"
      title="Your link"
      top={
        <>
          {card}
          <p className={`${SAID} mt-5 text-[38px] md:text-[48px]`}>{unsure ? `Checking if ${link.amount || "the money"} went in` : `${link.amount || "Money"}, waiting`}</p>
          {link.kept?.note ? <p className="mt-2 text-[17px] font-medium leading-snug">&ldquo;{link.kept.note}&rdquo;</p> : null}
        </>
      }
    >
      {unsure ? (
        <p className="text-[16px] leading-snug text-ink-soft">
          The connection dropped while the money was going in, so don&apos;t send this link yet. In a few minutes it is ready to send, or it is gone from your list because the money never left your wallet.
        </p>
      ) : url ? <ShareButtons url={url} /> : <p className="text-[16px] leading-snug text-ink-soft">This link was made on another device, or before you last signed out, so it can&apos;t be sent again from here. You can still take the money back.</p>}
      {error ? (
        <div className="mt-3">
          <Wrong>{error}</Wrong>
        </div>
      ) : null}
      {asking ? (
        <div className="job-in mt-4 rounded-[24px] bg-[color:var(--field)] p-4">
          <p className="text-[22px] font-black leading-tight tracking-[-0.03em]">Take {link.amount || "it"} back?</p>
          <p className="mt-1 text-[15px] leading-snug text-ink-soft">The link stops working for whoever you sent it to.</p>
          <div className="mt-4 flex gap-2.5">
            <Button size="lg" variant="outline" className="flex-1" disabled={busy} onClick={() => setAsking(false)}>
              Leave it
            </Button>
            <Button size="lg" className="flex-1" disabled={busy || !ready} onClick={take}>
              {busy || !ready ? <Spinner className="border-on-ink" /> : null}
              {busy ? "Taking it back…" : "Take it back"}
            </Button>
          </div>
        </div>
      ) : unsure ? null : (
        <Button size="lg" variant="outline" className="mt-4 w-full" onClick={ask}>
          Take the money back
        </Button>
      )}
    </Job>
  );
}
