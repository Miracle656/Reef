"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ANSWER_MS, fetchWithin, wrapped } from "@umbra/core";
import { GLYPH, Glyph } from "@/components/glyph";
import { Job } from "@/components/job";
import { ReefMark } from "@/components/reef-mark";
import { Sheet } from "@/components/sheet";
import { toast } from "@/components/toaster";
import { useSignedInAddress } from "@/lib/account";
import { inAppBrowser } from "@/lib/in-app-browser";
import { TONE } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { Creature, PERSONAS, PERSONA_KEYS, article } from "./creatures";
import { drawShareCard } from "./share-card";
import { Giant, In, Line, buildSlides } from "./slides";
import { num, postWords } from "./words";
import "./wrapped.css";

/**
 * Sui Wrapped (intodreef.xyz/wrapped): any Sui address's year on mainnet, as a
 * story you tap through. It reads public chain history through /api/wrapped,
 * counts it with `wrapped.summarise` (unit-tested in core), signs nothing and
 * shows no balance. `?a=0x…` or `?a=alice.sui` opens a wallet's story directly.
 */

const YEAR = wrapped.WRAPPED_YEAR;
const PILL = "flex h-14 items-center justify-center gap-2.5 rounded-full px-6 text-[17px] font-bold transition-transform active:scale-95";
const X = "M6 6l12 12M18 6 6 18";
const SAVE = "M12 4v11M7 11l5 5 5-5M5 20h14";
const SHARE = "M12 15V4M8 7.5 12 3.5l4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6";

/** Where a tap can't save a file, the picture is shown to be saved by hand. `post` is set when it was going to be posted. */
type Shown = { src: string; post: string | null };

/** What this browser does with a picture: hand it to the phone's share sheet, save it, or only show it. */
function pictureWay(file: File, saving: boolean): "sheet" | "save" | "show" {
  const ua = navigator.userAgent;
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  // A computer's own share panel has no way to post, so there it is saved and the post opened beside it.
  if (!window.matchMedia("(pointer: coarse)").matches) return "save";
  // An Android phone saves a file well enough; an iPhone's "Save Image" is in its share sheet.
  if (navigator.canShare?.({ files: [file] }) && (!saving || apple)) return "sheet";
  return apple || inAppBrowser() || /; wv\)/.test(ua) ? "show" : "save";
}

type State = { step: "ask" } | { step: "reading"; address: string; read: number } | { step: "story"; address: string; name: string | null; summary: wrapped.WrappedSummary; since: number | null } | { step: "error"; message: string };

export default function WrappedPage() {
  const mine = useSignedInAddress();
  const [state, setState] = useState<State>({ step: "ask" });
  const [text, setText] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const run = useRef(0);
  const art = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** where the keyboard goes when the first page comes back */
  const back = useRef<"field" | "heading" | null>(null);
  useEffect(() => {
    if (state.step !== "ask" && state.step !== "error") return;
    (back.current === "field" ? field : back.current === "heading" ? heading : null)?.current?.focus({ preventScroll: true });
    back.current = null;
  }, [state.step]);

  const read = useCallback(async (input: string) => {
    const raw = input.trim();
    if (!wrapped.parseWrappedInput(raw)) {
      setBad("Type a .sui name, or a Sui address starting with 0x.");
      return;
    }
    const id = ++run.current;
    setBad(null);
    setAt(0);
    setState({ step: "reading", address: raw, read: 0 });
    try {
      // A name becomes its address; an address picks up its .sui name if it has one.
      const whoRes = await fetchWithin(ANSWER_MS, `/api/wrapped/who?q=${encodeURIComponent(raw)}`);
      const who = (await whoRes.json().catch(() => null)) as { address?: string; name?: string | null; error?: string } | null;
      if (id !== run.current) return;
      if (!whoRes.ok || !who?.address) {
        back.current = "field";
        setState({ step: "ask" });
        setBad(who?.error ?? "That can't be looked up right now. Try again in a moment.");
        return;
      }
      const address = who.address;
      const name = who.name ?? null;
      const rows: wrapped.WrappedRow[] = [];
      let before: string | null = null;
      let since: number | null = null;
      do {
        const res: Response = await fetchWithin(ANSWER_MS, `/api/wrapped?address=${address}${before ? `&before=${encodeURIComponent(before)}` : ""}`);
        const body = (await res.json().catch(() => null)) as { rows?: wrapped.WrappedRow[]; older?: string | null; since?: number | null; error?: string } | null;
        if (!res.ok || !body?.rows) throw new Error(body?.error ?? "Sui's history can't be read right now. Try again in a moment.");
        if (id !== run.current) return;
        rows.push(...body.rows);
        if (typeof body.since === "number") since = body.since;
        before = body.older ?? null;
        setState({ step: "reading", address, read: rows.length });
      } while (before && rows.length < wrapped.WRAPPED_MAX_TX);
      let names: Record<string, string> = {};
      try {
        const res = await fetchWithin(ANSWER_MS, "/api/wrapped/names", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ packages: wrapped.packagesToName(rows) }) });
        names = ((await res.json()) as { names?: Record<string, string> }).names ?? {};
      } catch {
        /* the story still works with no app names */
      }
      if (id !== run.current) return;
      // The clock where the page is open, as it stood at each transaction: many places change it twice a year.
      const summary = wrapped.summarise(rows, names, { offsetMinutes: (t) => -new Date(t).getTimezoneOffset(), capped: Boolean(before) });
      setState({ step: "story", address, name, summary, since });
      window.history.replaceState(null, "", `/wrapped?a=${encodeURIComponent(name ?? address)}`);
    } catch (e) {
      if (id !== run.current) return;
      back.current = "field";
      setState({ step: "error", message: e instanceof Error ? e.message : "Something went wrong. Try again." });
    }
  }, []);

  // A link to someone's story opens it.
  useEffect(() => {
    const a = new URLSearchParams(window.location.search).get("a");
    if (a) {
      setText(a);
      void read(a);
    }
  }, [read]);

  const story = state.step === "story" ? state : null;
  const slides = useMemo(() => (story ? buildSlides(story.summary, story.name ?? story.address, story.since) : []), [story]);
  const slide = slides[at];
  const last = slides.length - 1;
  const go = useCallback((d: number) => setAt((i) => Math.min(Math.max(i + d, 0), slides.length - 1)), [slides.length]);

  const covered = shown !== null;
  useEffect(() => {
    if (!slides.length || covered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowLeft") go(-1);
      // Space and Enter press what has the focus, if something has.
      else if (e.key === "ArrowRight" || ([" ", "Enter"].includes(e.key) && !(e.target as Element).closest("a,button"))) go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slides.length, go, covered]);

  // The picture is drawn while the first card is being read: a phone only opens its share sheet straight after a tap.
  const picture = useRef<Promise<Blob | null> | null>(null);
  useEffect(() => {
    picture.current = null;
    if (!story) return;
    const t = setTimeout(() => {
      picture.current ??= drawShareCard(story.summary, story.name ?? story.address, art.current?.querySelector("svg") ?? null).catch(() => null);
    }, 1200);
    return () => clearTimeout(t);
  }, [story]);

  const reset = () => {
    run.current++;
    back.current = "heading";
    setState({ step: "ask" });
    setAt(0);
    window.history.replaceState(null, "", "/wrapped");
  };

  async function share(saving: boolean) {
    if (!story || sharing) return;
    const who = story.name ?? story.address;
    const { name } = PERSONAS[story.summary.persona];
    // Nobody signed in is most likely looking at their own.
    const words = postWords(story.summary, who, `${article(name)} ${name}`, !mine || mine === story.address);
    const url = "https://intodreef.xyz/wrapped";
    const post = `https://x.com/intent/post?text=${encodeURIComponent(words)}&url=${encodeURIComponent(url)}`;
    // On a computer the post opens at once, while the click still counts for it.
    const computer = !window.matchMedia("(pointer: coarse)").matches;
    if (!saving && computer) window.open(post, "_blank", "noopener");
    setSharing(true);
    try {
      const blob = await (picture.current ??= drawShareCard(story.summary, who, art.current?.querySelector("svg") ?? null));
      if (!blob) {
        picture.current = null;
        return toast("The picture couldn't be made on this device.");
      }
      const file = new File([blob], `sui-wrapped-${YEAR}.png`, { type: "image/png" });
      let way = pictureWay(file, saving);
      if (way === "sheet") {
        const refused = await navigator.share(saving ? { files: [file] } : { files: [file], text: `${words} ${url}` }).then(
          () => false,
          // Closing the sheet is an answer; anything else means it never opened.
          (e: unknown) => !(e instanceof DOMException && e.name === "AbortError"),
        );
        if (!refused) return;
        way = "show";
      }
      if (way === "show") return setShown({ src: URL.createObjectURL(blob), post: saving ? null : post });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 4000);
      if (saving) return;
      if (computer) toast("The picture is saved. Add it to your post ✓");
      else window.open(post, "_blank", "noopener");
    } catch {
      picture.current = null;
      toast("The picture couldn't be made on this device.");
    } finally {
      setSharing(false);
    }
  }

  const put = () => {
    if (shown) URL.revokeObjectURL(shown.src);
    setShown(null);
  };

  return (
    <main className={cn("fixed inset-0 z-40 flex h-dvh touch-manipulation select-none flex-col overflow-clip transition-colors duration-500", slide?.tone ? "on-tint" : "on-black")} style={{ backgroundColor: slide?.tone ? TONE[slide.tone] : "#15151a" }}>
      <header className="relative z-20 px-5 pt-[max(12px,env(safe-area-inset-top))] md:px-9">
        {story ? (
          <div aria-hidden className="flex gap-1">
            {slides.map((_, i) => (
              <i key={i} className={cn("h-1 flex-1 rounded-full bg-ink transition-opacity", i <= at ? "" : "opacity-20")} />
            ))}
          </div>
        ) : null}
        <div className="mt-2 flex h-12 items-center justify-between">
          <a href="/" aria-label="ReeF home" className="flex items-center gap-2 text-[22px] font-black tracking-[-0.045em]">
            <ReefMark size={28} tone="current" /> ReeF
          </a>
          {story ? (
            <button type="button" aria-label="Close" onClick={reset} className="grid h-11 w-11 place-items-center rounded-full bg-surface-muted transition-transform active:scale-95">
              <Glyph d={X} width={2.6} />
            </button>
          ) : null}
        </div>
      </header>

      <div className="sw-stage relative z-10 min-h-0 flex-1" aria-live={story || state.step === "reading" ? "polite" : undefined}>
        {story && slide ? (
          <>
            <section key={at} className="sw-slide" aria-label={`Card ${at + 1} of ${slides.length}`}>
              <div className="sw-say">{slide.say}</div>
              {slide.show ? <div className="sw-show">{slide.show}</div> : null}
            </section>
            {/* The whole card is a way back or on, as in any story. The two arrows below do the same. */}
            <div aria-hidden onClick={() => go(-1)} className="absolute inset-y-0 left-0 w-[30%] cursor-pointer" />
            <div aria-hidden onClick={() => go(1)} className="absolute inset-y-0 right-0 w-[70%] cursor-pointer" />
          </>
        ) : state.step === "reading" ? (
          <section className="sw-slide">
            <div className="sw-say">
              <In>
                <Line>Diving through your year</Line>
              </In>
              {/* read out whole each time it climbs, not as a bare number */}
              <div aria-atomic>
                <div className="mt-[2cqh]" style={{ color: TONE.home }}>
                  <Giant text={num(state.read)} alone tall={26} high={44} />
                </div>
                <Line className="mt-[2cqh]">{state.read === 1 ? "transaction" : "transactions"} found so far</Line>
              </div>
              <p className="sw-note mt-[2.4cqh] max-w-[46ch] font-medium leading-[1.35] text-ink-soft">A busy wallet takes up to a minute. Nothing is being signed: this only reads public history.</p>
              <button type="button" onClick={reset} className={cn(PILL, "mt-[3.4cqh] bg-ink text-on-ink")}>
                Cancel
              </button>
            </div>
          </section>
        ) : (
          <section className="sw-slide overflow-y-auto overscroll-contain">
            <div className="sw-say low:!flex-[2_1_0]">
              <h1 ref={heading} tabIndex={-1} className="outline-none" style={{ color: TONE.home }}>
                <Giant text={String(YEAR)} tall={24} high={36} className="low:hidden" />
                <Giant text="on Sui." tall={18} high={27} className="mt-[1cqh] low:hidden" />
                <Giant text={`${YEAR} on Sui.`} high={30} className="hidden low:block" />
              </h1>
              <Line className="mt-[2.6cqh] low:leading-[1.15]">Type a .sui name or paste any Sui address. See its year: the apps, the coins, the rhythm, and which reef creature it is.</Line>
              <form
                className="mt-[2.8cqh] flex max-w-[560px] flex-col gap-2.5 low:flex-row low:flex-wrap"
                onSubmit={(e) => {
                  e.preventDefault();
                  void read(text);
                }}
              >
                <input
                  ref={field}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="name.sui or 0x…"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  aria-label="A .sui name or a Sui address"
                  aria-invalid={Boolean(bad)}
                  className="h-16 w-full select-text rounded-full bg-[var(--field)] px-7 text-[18px] font-bold placeholder:text-ink-faint focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink low:h-12 low:w-auto low:min-w-[150px] low:flex-1 low:px-5"
                />
                {state.step === "error" || bad ? (
                  <p role="alert" className="rounded-[20px] low:order-last low:w-full px-5 py-3 text-[15.5px] font-bold leading-snug text-[#15151a]" style={{ background: TONE.cashout }}>
                    {state.step === "error" ? state.message : bad}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2.5 low:contents">
                  <button type="submit" className={cn(PILL, "flex-1 text-[#15151a] low:h-12 low:flex-none")} style={{ background: TONE.home }}>
                    Show me my year
                  </button>
                  {mine ? (
                    <button type="button" onClick={() => void read(mine)} className={cn(PILL, "flex-1 whitespace-nowrap bg-surface-muted low:h-12")}>
                      Use my wallet
                    </button>
                  ) : null}
                </div>
              </form>
              <p className="sw-note mt-[1.8cqh] font-medium text-ink-soft low:leading-none">Mainnet only. It reads public history and signs nothing.</p>
            </div>
            <ul aria-hidden className="sw-show grid grid-cols-4 gap-2 wide:grid-cols-3 wide:gap-3">
              {PERSONA_KEYS.map((p, i) => (
                <li key={p} className="apps-in rounded-[22px] p-[12%] wide:rounded-[34px] wide:p-[1.6cqh]" style={{ background: TONE[PERSONAS[p].tone], animationDelay: `${i * 55 + 120}ms` }}>
                  <Creature persona={p} className="block h-auto w-full wide:h-[19cqh]" />
                </li>
              ))}
              <li className="hidden items-end rounded-[34px] bg-surface-muted p-[2cqh] text-[min(2.3cqw,3.9cqh)] font-black leading-none tracking-[-0.03em] wide:flex">Which one are you?</li>
            </ul>
          </section>
        )}
      </div>

      {story ? (
        <footer className="relative z-20 flex items-center gap-2 px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-2 md:justify-between md:px-9 md:pb-7">
          <div className="flex min-w-0 flex-1 gap-2 md:flex-none">
            {/* aria-disabled, not disabled: a button that goes dead drops the keyboard's place */}
            <button type="button" aria-disabled={sharing} onClick={() => void share(false)} className="flex h-14 min-w-0 flex-1 items-center justify-center gap-2.5 rounded-full bg-ink px-4 text-[17px] font-bold text-on-ink transition-transform active:scale-95 aria-disabled:opacity-50 md:flex-none md:px-8">
              <Glyph d={SHARE} width={2.4} className="h-5 w-5 shrink-0 max-[374px]:hidden" />
              <span className="truncate">{sharing ? "Drawing…" : "Share"}</span>
            </button>
            <button type="button" aria-label="Save the picture" aria-disabled={sharing} onClick={() => void share(true)} className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-surface-muted transition-transform active:scale-95 aria-disabled:opacity-50">
              <Glyph d={SAVE} width={2.4} />
            </button>
            {at === last ? (
              <a href="/" className={cn(PILL, "whitespace-nowrap text-[#15151a]")} style={{ background: slide?.tone ? "#f6f5f1" : TONE.home }}>
                Get ReeF
              </a>
            ) : null}
            {/* The arrows give way to that on a phone's last card. A tap on the left still goes back; this is for whoever can't see that. */}
            {at === last ? (
              <button type="button" onClick={() => go(-1)} className="sr-only md:hidden">
                Back
              </button>
            ) : null}
          </div>
          <div className={cn("flex shrink-0 rounded-full bg-ink p-1.5 text-on-ink", at === last && "max-md:hidden")}>
            <button type="button" aria-label="Back" aria-disabled={at === 0} onClick={() => go(-1)} className="grid h-11 w-11 place-items-center rounded-full aria-disabled:opacity-30">
              <Glyph d={GLYPH.back} />
            </button>
            <button type="button" aria-label="Next" aria-disabled={at === last} onClick={() => go(1)} className="grid h-11 w-11 place-items-center rounded-full aria-disabled:opacity-30">
              <Glyph d={GLYPH.go} />
            </button>
          </div>
        </footer>
      ) : null}

      {/* The coral, while there is nothing else to see. */}
      {state.step === "reading" ? <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[34%] bg-[url(/reef-bed.webp)] low:hidden bg-cover bg-bottom [mask-image:linear-gradient(180deg,transparent,#000_55%)]" /> : null}
      {/* What the picture people share is drawn from. */}
      {story ? (
        <div ref={art} hidden>
          <Creature persona={story.summary.persona} />
        </div>
      ) : null}
      <Sheet open={shown !== null} onClose={put} label="Your picture">
        <Job
          tone={story ? PERSONAS[story.summary.persona].tone : "home"}
          title="Your picture"
          top={
            <>
              <p className="text-[30px] font-black leading-[1] tracking-[-0.03em] [text-wrap:balance] md:text-[38px]">Press and hold the picture to save it, or take a screenshot.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {shown ? <img src={shown.src} alt={`${YEAR} on Sui, in one picture`} className="mx-auto mt-5 block h-[min(56dvh,620px)] w-auto rounded-[20px]" /> : null}
              {shown?.post ? (
                <a href={shown.post} target="_blank" rel="noreferrer noopener" className={cn(PILL, "mt-5 w-full bg-ink text-on-ink")}>
                  Write the post on X
                </a>
              ) : null}
            </>
          }
        />
      </Sheet>
    </main>
  );
}
