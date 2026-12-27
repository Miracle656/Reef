"use client";

import { createContext, useContext, useEffect, useMemo, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { cashout } from "@umbra/core";
import { SMALL, ems, fill } from "@/lib/big-type";
import { TONE, type Tone } from "@/lib/tones";
import { cn, scrollerOf } from "@/lib/utils";
import { AppShell } from "./app-shell";
import { GLYPH, Glyph } from "./glyph";
import { RollingText, dotted, zeroed } from "./rolling";
import { Bone } from "./skeleton";
import { Button } from "./ui";

/**
 * A job: one thing to do with money, on its own colour (lib/tones.ts). The
 * coloured top says what it is and carries the one thing the screen is about
 * (an amount, a code, a word) as large as it goes; the rest sits under it on
 * the page's own ground. Where there is room the two stand side by side.
 *
 * The same job fills a page and a pop-up. `Frame` says which it is in, and so
 * how it is left: a page has a way back, a pop-up is closed.
 */
export interface FrameValue {
  /** where the way back goes, on a page */
  href?: string;
  /** closes the pop-up this is in */
  close?: () => void;
  /** starts pulling the pop-up down by its top */
  pull?: (e: PointerEvent) => void;
  /** what this place showed last, so the next thing in it starts at its top */
  at?: RefObject<string | null>;
}
export const Frame = createContext<FrameValue>({});

/** A page that is one job. */
export function JobPage({ href = "/wallet", children }: { href?: string; children: ReactNode }) {
  const at = useRef<string | null>(null);
  const frame = useMemo(() => ({ href, at }), [href]);
  return (
    <AppShell bare flush>
      <div className="md:p-5">
        <Frame.Provider value={frame}>{children}</Frame.Provider>
      </div>
    </AppShell>
  );
}

/** Where the way back goes, for someone who can't see it. */
const BACK_TO: Record<string, string> = { "/wallet": "Back to wallet", "/apps": "Back to Apps", "/settings": "Back to Profile", "/feed": "Back to the feed" };

/** The step of a job that is still loading. */
const LOADING = "loading";

const ROUND = "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black/10 transition-transform active:scale-90";

/**
 * Beside a long list the colour stays in sight. When it is taller than the
 * place it is in, it moves up first until its foot shows, and stays there:
 * held by its top, its last part would only be reached at the end of the list.
 */
function useHeld(on: boolean) {
  const colour = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = colour.current;
    if (!on || !el) return;
    const box = scrollerOf(el);
    if (!box) return;
    const fit = () => {
      const over = el.offsetHeight + 40 - box.clientHeight;
      if (over > 0) el.style.setProperty("--held", `${20 - over}px`);
      else el.style.removeProperty("--held");
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    watch.observe(box);
    return () => watch.disconnect();
  }, [on]);
  return colour;
}

export function Job({
  tone,
  title,
  note,
  kicker,
  right,
  bar,
  top,
  children,
  onBack,
  step = "",
  quiet = false,
  seam,
  list = false,
  level = false,
  full = false,
}: {
  /** one of ReeF's own colours, or somebody else's app's */
  tone: Tone | (string & {});
  title: string;
  /** the title is only read out: what is below says it larger. There is no way back then either. */
  quiet?: boolean;
  /** a few words under the title, true of every page of its kind */
  note?: string;
  /** beside the way back in place of the title, which what is below says larger */
  kicker?: ReactNode;
  /** at the far end of the title's line */
  right?: ReactNode;
  /** in place of that line, on a page whose title is only read out: what it is steered with */
  bar?: ReactNode;
  /** the coloured part: the one thing this is about */
  top: ReactNode;
  /** what goes with it, under or beside the colour; without it the colour fills the place */
  children?: ReactNode;
  /** back to the step before, instead of out */
  onBack?: () => void;
  /** which step this is: a new one starts at its top, comes in, and is read out */
  step?: string;
  /** something on the line where the colour ends: what turns a swap round. The two sides then start level. */
  seam?: ReactNode;
  /** what goes with it is a long list, so it gets the wider side */
  list?: boolean;
  /** the coloured part answers to what is beside it, so it stands at the top, level with that, and not at the foot */
  level?: boolean;
  /** nobody is signed in, so there is no nav bar under it on a phone: the colour takes the whole screen */
  full?: boolean;
}) {
  const frame = useContext(Frame);
  const popup = Boolean(frame.close);
  const Title = popup ? "h2" : "h1";
  const alone = children === undefined || children === null;
  const box = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const own = useRef<string | null>(null);
  const at = frame.at ?? own;
  const colour = useHeld(!popup && !alone);
  useEffect(() => {
    const was = at.current;
    at.current = step;
    // The first thing shown is at its top already, and so is what a grey one turns into.
    if (was === null || was === LOADING || was === step) return;
    const el = heading.current;
    for (let up = el?.parentElement; up; up = up.parentElement) if (up.scrollTop > 0) up.scrollTop = 0;
    // Unless something in the new step has asked for the focus itself (the tabs on Receive).
    if (!box.current?.contains(document.activeElement)) el?.focus({ preventScroll: true });
  }, [at, step]);
  const arrow = <Glyph d={GLYPH.back} />;
  const name = (
    <Title ref={heading} tabIndex={-1} className={quiet || kicker ? "sr-only" : "min-w-0 truncate py-1 text-[24px] font-black leading-none tracking-[-0.035em] outline-none md:text-[28px]"}>
      {title}
    </Title>
  );

  return (
    <div ref={box} className="@container">
      <div className={alone ? "" : `@3xl:grid ${list ? "@3xl:grid-cols-[minmax(0,0.78fr)_minmax(0,1fr)]" : "@3xl:grid-cols-[minmax(0,1.14fr)_minmax(0,1fr)]"}`}>
        <section
          ref={colour}
          className={cn(
            // clip, not hidden: a hidden box can still be scrolled sideways by what is focused in it
            "on-tint relative flex flex-col overflow-clip rounded-b-[34px] px-4 pb-5 pt-4 transition-[background-color] duration-500",
            popup ? "md:rounded-[30px] md:px-6 md:pb-6" : "md:rounded-[34px] md:px-7 md:pb-7 md:pt-6",
            alone
              ? popup
                ? "min-h-[min(560px,80dvh)]"
                : full
                  ? "mb-[calc(var(--foot,0px)*-1)] min-h-dvh max-md:rounded-none md:mb-0 md:min-h-[calc(100dvh-74px)]"
                  : "min-h-[calc(100dvh-var(--foot,7rem))] md:min-h-[calc(100dvh-74px)]"
              : popup
                ? "@3xl:sticky @3xl:top-2.5 @3xl:min-h-[min(620px,calc(94dvh-20px))] @3xl:self-start"
                : "@3xl:sticky @3xl:top-[var(--held,1.25rem)] @3xl:min-h-[calc(100dvh-74px)] @3xl:self-start",
          )}
          style={{ backgroundColor: TONE[tone as Tone] ?? tone }}
        >
          <div aria-hidden className="apps-rings pointer-events-none absolute left-[84%] top-[62%]" />
          <header onPointerDown={frame.pull} className={cn("relative z-10 flex items-center gap-3", (popup || !quiet) && "min-h-11", popup && "touch-none pr-14 md:touch-auto")}>
            {popup ? <span aria-hidden className="absolute -top-2 left-1/2 h-[5px] w-10 -translate-x-1/2 rounded-full bg-black/20 md:hidden" /> : null}
            {quiet ? null : onBack ? (
              <button type="button" onClick={onBack} aria-label="Back" className={ROUND}>
                {arrow}
              </button>
            ) : frame.href ? (
              <Link href={frame.href} aria-label={BACK_TO[frame.href] ?? "Back"} className={ROUND}>
                {arrow}
              </Link>
            ) : null}
            {note ? (
              <div className="min-w-0">
                {name}
                <p className="-mt-0.5 truncate text-[13.5px] font-bold leading-tight">{note}</p>
              </div>
            ) : (
              name
            )}
            {kicker ? <span className="min-w-0 truncate text-[17px] font-bold">{kicker}</span> : null}
            {bar ? <div className="min-w-0 flex-1">{bar}</div> : null}
            {right ? <div className="ml-auto shrink-0">{right}</div> : null}
          </header>
          <div key={step} className={cn("job-in relative z-10", alone ? "flex flex-1 flex-col pt-6" : seam || level ? "pt-5" : "pt-5 @3xl:mt-auto")}>
            {top}
          </div>
        </section>
        {alone ? null : (
          <div key={step} className={cn("job-in relative flex flex-col px-4 pb-6 pt-6", popup ? "md:px-5 @3xl:pb-4" : "md:px-1 @3xl:pb-2 @3xl:pr-2", seam ? "@3xl:pl-12" : popup ? "" : "@3xl:pl-8", seam ? (popup ? "@3xl:pt-20" : "@3xl:pt-[88px]") : popup ? "@3xl:pt-[70px]" : "@3xl:pt-2")}>
            {seam ? <div className="absolute left-1/2 top-0 z-10 -translate-x-1/2 -translate-y-1/2 @3xl:left-0 @3xl:top-[212px]">{seam}</div> : null}
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

/** Two or three short facts side by side, where a list of them would push the button off a phone's screen. */
export const Facts = ({ children }: { children: ReactNode }) => <dl className="mt-4 flex flex-wrap gap-x-7 gap-y-2.5">{children}</dl>;
export const Small = ({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) => (
  <div>
    <dt className="text-[14px] text-ink-soft">{label}</dt>
    <dd className="text-[16px] font-bold leading-tight">{children}</dd>
    {note ? <dd className="mt-0.5 text-[14px] leading-snug text-ink-soft">{note}</dd> : null}
  </div>
);

/** The last thing in a job: its buttons. Side by side with the colour, they stand on the same floor. */
export const JobEnd = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div className={cn("mt-6 space-y-3 @3xl:mt-auto @3xl:pt-8", className)}>{children}</div>;

// ---- big things ----------------------------------------------------------------

export { Big, Tight } from "./big";
export { GLYPH, Glyph } from "./glyph";

/**
 * A dollar balance, as large as its space allows, whose digits roll to it:
 * from what it read the last time, or from zero. `text` is "1,234.56".
 */
export function BigBalance({ text, from, hidden = false, max = 300 }: { text: string; from?: string; hidden?: boolean; max?: number }) {
  const [whole = "0", cents = "00"] = text.split(".");
  const [wholeFrom, centsFrom] = (from ?? zeroed(text)).split(".");
  const show = (t: string) => (hidden ? dotted(t) : t);
  const width = ems(`$${show(whole)}`) + ems(`.${show(cents)}`) * SMALL;
  return (
    <span className="block w-full @container">
      <span className="sr-only">{hidden ? "Balance hidden" : `$${text}`}</span>
      <span aria-hidden className="block whitespace-nowrap font-black leading-none tracking-[-0.018em]" style={{ fontSize: fill(width, max) }}>
        <RollingText text={`$${show(whole)}`} from={hidden ? undefined : `$${wholeFrom}`} />
        <span style={{ fontSize: `${SMALL}em` }}>
          <RollingText text={`.${show(cents)}`} from={hidden || !centsFrom ? undefined : `.${centsFrom}`} />
        </span>
      </span>
    </span>
  );
}

/** An amount in a coin, split for `Big`: dollars as "$20" and ".50", anything else as "0.3" and " SUI". */
export function bigCoin(stable: boolean, symbol: string, amount: string): { text: string; small: string } {
  if (!stable) return { text: amount, small: ` ${symbol}` };
  const [whole, cents] = amount.split(".");
  return { text: `$${whole}`, small: cents ? `.${cents}` : "" };
}

/** Naira split for `Big`: the kobo small. */
export function bigNaira(amount: string): { text: string; small: string } {
  const text = cashout.formatNgn(amount);
  const dot = text.lastIndexOf(".");
  return { text: text.slice(0, dot), small: text.slice(dot) };
}

/** An amount being typed, as large as its space allows: it gives way as it gets longer, and never wraps. */
export function BigInput({
  value,
  onValue,
  label,
  prefix = "",
  suffix = "",
  max = 150,
  first = true,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "prefix"> & {
  value: string;
  onValue: (value: string) => void;
  label: string;
  prefix?: string;
  suffix?: string;
  max?: number;
  /** the first thing to fill in, which a pop-up starts on when there is a keyboard */
  first?: boolean;
}) {
  const shown = value || "0";
  // A field sets every character alike, so a little looser than the rest: a point needs its room.
  const own = ems(shown) + shown.length * 0.012 + 0.12;
  return (
    <label className="block w-full cursor-text border-b-[3px] border-black/15 pb-1.5 transition-colors @container focus-within:border-[#15151a]">
      <span className="flex items-baseline whitespace-nowrap font-black leading-[0.98] tracking-[-0.018em] transition-[font-size] duration-200 motion-reduce:transition-none" style={{ fontSize: fill(ems(prefix) + own + (suffix ? ems(` ${suffix}`) * SMALL : 0), max) }}>
        {prefix ? (
          <span aria-hidden className={value ? "" : "opacity-40"}>
            {prefix}
          </span>
        ) : null}
        <input
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-label={label}
          value={value}
          onChange={(e) => onValue(e.target.value)}
          data-first={first ? "" : undefined}
          className="h-[1.04em] min-w-0 shrink-0 bg-transparent p-0 tracking-[-0.033em] caret-current outline-none placeholder:text-current placeholder:opacity-40"
          style={{ width: `${own.toFixed(3)}em` }}
          {...rest}
        />
        {suffix ? (
          <span aria-hidden className="ml-[0.12em] tracking-[-0.018em]" style={{ fontSize: `${SMALL}em` }}>
            {suffix}
          </span>
        ) : null}
      </span>
    </label>
  );
}

/** A tick that draws itself, with rings going out from it. */
export function BigTick({ className = "h-[132px] w-[132px] md:h-[168px] md:w-[168px]" }: { className?: string }) {
  return (
    <span className={cn("job-tick relative block shrink-0", className)}>
      <span aria-hidden className="job-ring absolute inset-0 rounded-full bg-white/25" />
      <span aria-hidden className="job-ring absolute inset-0 rounded-full bg-white/25" style={{ animationDelay: "0.16s" }} />
      <span className="absolute inset-0 grid place-items-center rounded-full bg-[#15151a] text-[#f6f5f1]">
        <svg className="h-[58%] w-[58%]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d={GLYPH.check} pathLength={1} />
        </svg>
      </span>
    </span>
  );
}

// ---- the parts a job is made of --------------------------------------------------

/** A choice to tap, on a colour or on the page: ink once it is chosen. */
export function Pill({ on = false, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return (
    <button
      type="button"
      className={cn("inline-flex h-11 items-center justify-center gap-2 rounded-full text-[15px] font-bold transition-[background-color,color,transform] active:scale-95 disabled:pointer-events-none disabled:opacity-40", on ? "bg-ink text-on-ink" : "bg-surface-muted text-ink", className)}
      {...props}
    />
  );
}

/** One of a few, as pills. */
export function Choice<T extends string>({ label, options, value, onChange, even = false, className = "" }: { label: string; options: readonly { value: T; show: ReactNode }[]; value: T; onChange: (value: T) => void; /** on one line, each as wide as the next */ even?: boolean; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn(even ? "grid auto-cols-fr grid-flow-col gap-2" : "flex flex-wrap gap-2", className)}>
      {options.map((o) => (
        <Pill key={o.value} role="radio" aria-checked={o.value === value} on={o.value === value} onClick={() => onChange(o.value)} className={even ? "px-1" : "px-4"}>
          {o.show}
        </Pill>
      ))}
    </div>
  );
}

/** The two or three sides of one job, side by side on its colour. */
export function Tabs<T extends string>({
  label,
  options,
  value,
  onChange,
  hold = false,
}: {
  label: string;
  options: readonly { value: T; show: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  /** just switched: the keyboard stays on the choice, though what holds it is new */
  hold?: boolean;
}) {
  const chosen = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (hold) chosen.current?.focus({ preventScroll: true });
    // only as it appears
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Tab goes past them, and the arrow keys from one to the next, as on any row of tabs. */
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    // With one of these it is the browser's own: back, or forward.
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const at = options.findIndex((o) => o.value === value);
    const to = ({ ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: -1 } as Record<string, number | undefined>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + options.length) % options.length;
    e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus({ preventScroll: true });
    if (next !== at) onChange(options[next]!.value);
  };
  return (
    <div className="flex rounded-full bg-ink/10 p-1" role="tablist" aria-label={label} onKeyDown={keys}>
      {options.map((o) => (
        <button
          key={o.value}
          ref={value === o.value ? chosen : undefined}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          onClick={() => value !== o.value && onChange(o.value)}
          className={cn("h-11 flex-1 rounded-full px-2 text-[15px] font-bold transition-colors", value === o.value && "bg-ink text-on-ink")}
        >
          {o.show}
        </button>
      ))}
    </div>
  );
}

/** On or off, with what it does beside it. */
export function Switch({ on, onChange, title, children }: { on: boolean; onChange: (on: boolean) => void; title: string; children?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-[68px] w-full items-center justify-between gap-4 rounded-[22px] bg-[color:var(--field)] px-4 py-3 text-left">
      <span className="min-w-0">
        <span className="block text-[17px] font-black leading-tight tracking-[-0.02em]">{title}</span>
        {children ? <span className="mt-0.5 block text-[14.5px] leading-snug text-ink-soft">{children}</span> : null}
      </span>
      <span aria-hidden className={cn("relative h-9 w-[60px] shrink-0 rounded-full transition-colors duration-300", on ? "bg-ink" : "bg-ink/20")}>
        <span className={cn("absolute top-1 h-7 w-7 rounded-full transition-[left,background-color] duration-300 ease-[cubic-bezier(.22,1,.36,1)]", on ? "left-7 bg-on-ink" : "left-1 bg-surface")} />
      </span>
    </button>
  );
}

/** What a field is for. */
export const Name = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => (
  <span className="mb-2 flex items-baseline justify-between gap-3">
    <span className="text-[18px] font-black tracking-[-0.02em]">{children}</span>
    {aside ? <span className="text-[14px] font-medium text-ink-soft">{aside}</span> : null}
  </span>
);

/** One line of a list of facts (inside a `<dl>`). */
export function Fact({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 border-b border-[color:var(--glass-border)] py-3.5 text-[16px] leading-snug last:border-0">
      <dt className="shrink-0 text-ink-soft">{label}</dt>
      <dd className="min-w-0 text-right font-bold">
        {children}
        {note ? <span className="mt-0.5 block text-[13.5px] font-medium text-ink-soft">{note}</span> : null}
      </dd>
    </div>
  );
}

/** What happens, in order. */
export const Numbered = ({ tone, items }: { tone: Tone; items: readonly (readonly [title: string, body: ReactNode])[] }) => (
  <ol className="space-y-4">
    {items.map(([title, body], n) => (
      <li key={title} className="flex gap-4">
        <span className="on-tint grid h-11 w-11 shrink-0 place-items-center rounded-full text-[20px] font-black" style={{ background: TONE[tone] }}>
          {n + 1}
        </span>
        <span className="text-[16px] leading-snug text-ink-soft">
          <b className="block text-[18px] font-black tracking-[-0.02em] text-ink">{title}</b>
          {body}
        </span>
      </li>
    ))}
  </ol>
);

/** Something the person has to know before going on: said where it can't be missed. */
export function Notice({ children, tone = "plain" }: { children: ReactNode; tone?: Tone }) {
  return (
    <div role="status" className="on-tint flex items-start gap-3 rounded-[22px] p-4 text-[15px] font-bold leading-snug" style={{ background: TONE[tone] }}>
      <Glyph d={GLYPH.note} className="mt-px h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export const Wrong = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="text-[15px] font-bold leading-snug text-danger">
    {children}
  </p>
);

/** The way to another job, in that job's colour. */
export function ToneLink({ tone, href, icon, children, line, out = false, news = false }: { tone: Tone; href: string; icon: keyof typeof GLYPH; children: ReactNode; line?: ReactNode; /** another site, in its own tab */ out?: boolean; /** something there is new */ news?: boolean }) {
  return (
    <Link href={href} {...(out ? { target: "_blank", rel: "noreferrer noopener" } : {})} className="on-tint flex min-h-[64px] items-center gap-3.5 rounded-[22px] py-3 pl-4 pr-3.5 transition-transform active:scale-[0.985]" style={{ background: TONE[tone] }}>
      <span className="relative shrink-0">
        <Glyph d={GLYPH[icon]} className="h-6 w-6" width={2.2} />
        {news ? <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-[#15151a] ring-2" style={{ ["--tw-ring-color" as string]: TONE[tone] }} /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-black leading-tight tracking-[-0.015em]">{children}</span>
        {line ? <span className="mt-0.5 block text-[13.5px] font-medium leading-snug">{line}</span> : null}
      </span>
      <Glyph d={out ? GLYPH.out : GLYPH.go} className="h-5 w-5 shrink-0" />
    </Link>
  );
}

// ---- before there is anything to show ---------------------------------------------

/** A job still loading: its colour and its name are there at once, and grey shapes hold the places. */
export function JobSkeleton({ tone, title, note }: { tone: Tone; title: string; note?: string }) {
  return (
    <Job
      tone={tone}
      title={title}
      note={note}
      step={LOADING}
      top={
        <div role="status" aria-label="Loading">
          <Bone className="h-[104px] w-[62%] rounded-[28px] md:h-[136px]" />
          <Bone className="mt-5 h-4 w-40 rounded-full" />
          <div className="mt-5 flex gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Bone key={i} className="h-11 flex-1 rounded-full" />
            ))}
          </div>
        </div>
      }
    >
      <Bone className="h-5 w-16 rounded-full" />
      <Bone className="mt-3 h-14 w-full rounded-[20px]" />
      <Bone className="mt-3 h-16 w-full rounded-[22px]" />
      <JobEnd>
        <Bone className="h-14 w-full rounded-full" />
      </JobEnd>
    </Job>
  );
}

/** A job that can't be done right now: why, in one large sentence, and what to do about it. */
export function JobStuck({ tone, title, note, children, body, onRetry, action }: { tone: Tone; title: string; note?: string; children: ReactNode; body?: ReactNode; onRetry?: () => void; action?: ReactNode }) {
  return (
    <Job
      tone={tone}
      title={title}
      note={note}
      step="stuck"
      top={
        <div className="mt-auto max-w-[680px]">
          <p className="text-[38px] font-black leading-[1] tracking-[-0.03em] [overflow-wrap:anywhere] [text-wrap:balance] md:text-[60px]">{children}</p>
          {body ? <div className="mt-4 max-w-[560px] text-[17px] font-medium leading-snug">{body}</div> : null}
          {onRetry ? (
            <Button size="lg" className="mt-6" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
          {action ? <div className="mt-6">{action}</div> : null}
        </div>
      }
    />
  );
}

/** A link that looks like the large button. */
export const GoLink = ({ href, children, quiet = false, className = "" }: { href: string; children: ReactNode; quiet?: boolean; className?: string }) => (
  <Link href={href} className={cn("inline-flex h-14 items-center justify-center rounded-full px-7 text-base font-bold transition-transform active:scale-[0.97]", quiet ? "bg-surface-muted text-ink" : "bg-ink text-on-ink", className)}>
    {children}
  </Link>
);
