import type { CSSProperties, ReactNode } from "react";
import { wrapped } from "@umbra/core";
import { Tight } from "@/components/big";
import { TRACK, ems } from "@/lib/big-type";
import { TONE, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { Creature, PERSONAS, article } from "./creatures";
import { MONTHS, facts, favourite, many, num, short, sui } from "./words";

/**
 * The cards of the story, a colour each and one large thing on each. Every size
 * follows the card (`cqw` and `cqh`, wrapped.css), so it fits a small
 * phone and a short laptop window alike.
 */
export interface Slide {
  /** without one it is ReeF's black */
  tone?: Tone;
  /** the words */
  say: ReactNode;
  /** the picture: under the words on a phone, beside them where there is room */
  show?: ReactNode;
}

/** Comes in after the ones before it. */
export function In({ i = 0, className = "", children }: { i?: number; className?: string; children: ReactNode }) {
  return (
    <div className={cn("job-in", className)} style={{ animationDelay: `${i * 90 + 80}ms` }}>
      {children}
    </div>
  );
}

/** One line as large as the card allows. `tall` is the most it may stand, in hundredths of the card, and `high` the same on a wide one. `alone`: no picture beside it. */
export function Giant({ text, tall = 30, high = 40, alone = false, className = "" }: { text: string; tall?: number; high?: number; alone?: boolean; className?: string }) {
  return (
    <span className={cn("sw-giant block whitespace-nowrap font-black leading-[0.86]", className)} style={{ letterSpacing: `${TRACK}em`, ["--ems" as string]: Math.max(ems(text), 0.6).toFixed(2), ["--tall" as string]: tall, ["--high" as string]: high, ["--part" as string]: alone ? 1 : 0.52 } as CSSProperties}>
      <Tight text={text} />
    </span>
  );
}

/** A sentence large enough to be the card's one thing. */
const Head = ({ children }: { children: ReactNode }) => <h2 className="sw-head font-black leading-[0.92] tracking-[-0.03em] [text-wrap:balance]">{children}</h2>;
export const Line = ({ children, className = "" }: { children: ReactNode; className?: string }) => <p className={cn("sw-line max-w-[30em] font-bold leading-[1.24] tracking-[-0.015em] [text-wrap:pretty]", className)}>{children}</p>;
const Note = ({ children }: { children: ReactNode }) => <p className="sw-note max-w-[52ch] font-medium leading-[1.35]">{children}</p>;

/** A row of a list, its name very large. */
const Row = ({ i, name, size = 1, end }: { i: number; name: ReactNode; size?: number; end: ReactNode }) => (
  <li className="job-in flex items-baseline justify-between gap-4 border-t-2 border-ink py-[1.1cqh]" style={{ animationDelay: `${i * 80 + 220}ms` }}>
    <span className="sw-row min-w-0 truncate pb-[0.12em] font-black leading-[1] tracking-[-0.03em]" style={{ ["--size" as string]: size } as CSSProperties}>
      {name}
    </span>
    <span className="sw-note shrink-0 font-bold leading-none">{end}</span>
  </li>
);

const times = (n: number) => (n === 1 ? "once" : `${num(n)} times`);

/** Whole percents that add up to a hundred: what rounding down leaves over goes to those it took the most from. */
function percents(counts: readonly number[], total: number): number[] {
  const exact = counts.map((c) => (c / total) * 100), down = exact.map(Math.floor);
  const left = 100 - down.reduce((a, b) => a + b, 0);
  for (const i of exact.map((e, n) => [e - down[n]!, n] as const).sort((a, b) => b[0] - a[0]).slice(0, left).map(([, n]) => n)) down[i]!++;
  return down;
}

/** The months where the favourite app changed, so they read as eras: five at most, and when there are more, each app at its strongest month. */
function waves(eras: wrapped.WrappedSummary["eras"]): wrapped.WrappedSummary["eras"] {
  const changes = eras.filter((e, i) => i === 0 || e.app !== eras[i - 1]!.app);
  if (changes.length <= 5) return changes;
  const strongest = new Map<string, (typeof eras)[number]>();
  for (const e of eras) if (e.count > (strongest.get(e.app)?.count ?? 0)) strongest.set(e.app, e);
  return [...strongest.values()].sort((a, b) => b.count - a.count).slice(0, 5).sort((a, b) => a.month - b.month);
}

export function buildSlides(s: wrapped.WrappedSummary, /** the wallet's .sui name when it has one, else its address */ who: string, since: number | null): Slide[] {
  const year = String(wrapped.WRAPPED_YEAR);
  const named = s.apps.filter((a): a is wrapped.WrappedApp & { name: string } => Boolean(a.name));
  const persona = PERSONAS[s.persona];
  const slides: Slide[] = [
    {
      tone: "home",
      say: (
        <>
          <In>
            <Line>{short(who)}</Line>
          </In>
          <In i={1} className="mt-[2cqh]">
            <h1>
              <Giant text={year} alone tall={34} className="wide:hidden" />
              <Giant text="on Sui." alone tall={26} className="mt-[1cqh] wide:hidden" />
              {/* one line where there is the width for it */}
              <Giant text={`${year} on Sui.`} alone high={60} className="hidden wide:block" />
            </h1>
          </In>
          <In i={3} className="mt-[4cqh]">
            <Line>Your year, read straight from the chain.</Line>
          </In>
        </>
      ),
    },
  ];

  if (s.total === 0) {
    const from = since ? new Date(since) : null;
    slides.push({
      tone: "link",
      say: (
        <>
          <In>
            <Head>A quiet year under the surface.</Head>
          </In>
          <In i={1} className="mt-[2.4cqh]">
            <Line>
              This wallet sent nothing on Sui in {year}.{from && from.getFullYear() < wrapped.WRAPPED_YEAR ? ` It has been around since ${MONTHS[from.getMonth()]} ${from.getFullYear()}, though.` : ""} There is always next year.
            </Line>
          </In>
        </>
      ),
      show: <Swimmer persona="drifter" />,
    });
    return slides;
  }

  slides.push({
    tone: "add",
    say: (
      <>
        <In>
          <Line>{s.capped ? `You were busy. Here are your last ${num(s.total)}.` : s.total < 10 ? "Short and sweet." : "First, the big number."}</Line>
        </In>
        <In i={1} className="mt-[2.6cqh]">
          <h2>
            {/* the comma hangs below the figures */}
            <Giant text={num(s.total)} tall={34} high={46} className={s.total > 999 ? "pb-[0.1em]" : ""} />
            <Giant text={s.total === 1 ? "transaction" : "transactions"} tall={14} high={18} className="mt-[1.6cqh] pb-[0.1em]" />
          </h2>
        </In>
        {s.capped ? (
          <In i={2} className="mt-[2.4cqh]">
            <Note>This wallet sent more than we read, so every number here comes from its most recent {num(s.total)}.</Note>
          </In>
        ) : null}
      </>
    ),
    show: (
      <ul>
        <Row i={0} name={many(s.activeDays, "day")} end="you were here" />
        {s.longestStreak > 1 ? <Row i={1} name={many(s.longestStreak, "day")} end="in a row, at best" /> : null}
        {/* Deleting objects pays storage back, so a wallet can end the year ahead on fees. */}
        <Row i={2} name={`${sui(Math.abs(s.gas))} SUI`} end={s.gas >= 0 ? "paid in gas" : "back in refunds"} />
      </ul>
    ),
  });

  // A month, a day and an hour say something only when there is something to compare; and of a wallet
  // with more than was read, the earlier months are missing, not empty.
  const max = Math.max(...s.months), peaks = s.months.flatMap((m, i) => (m === max ? [i] : []));
  if (max > 1 && peaks.length <= 2 && s.total > 2 && !s.capped) {
    slides.push({
      tone: "swap",
      say: (
        <>
          <In>
            <Head>
              {peaks.map((i) => MONTHS[i]).join(" and ")} {peaks.length > 1 ? "were" : "was"} high tide.
            </Head>
          </In>
          <In i={1} className="mt-[2.2cqh]">
            <Line>
              {many(max, "transaction")} {peaks.length > 1 ? "each" : "that month"}.
              {s.busiestDay ? ` Your busiest day was ${new Date(s.busiestDay.at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}, with ${num(s.busiestDay.count)}.` : ""}
            </Line>
          </In>
        </>
      ),
      show: (
        // The sentence beside it says what it shows.
        <div aria-hidden className="flex h-[min(44cqh,100cqw)] items-end gap-[1.3cqw] wide:h-[64cqh] wide:gap-[0.5cqw]">
          {s.months.map((m, i) => (
            <div key={MONTHS[i]} className="flex h-full flex-1 flex-col gap-2 text-center">
              <span className="flex min-h-0 flex-1 flex-col justify-end">
                <span className="sw-grow block rounded-t-[max(6px,1cqw)] bg-ink" style={{ height: `${Math.max(1.5, (m / max) * 100)}%`, opacity: peaks.includes(i) ? 1 : 0.26, animationDelay: `${i * 45 + 200}ms` }} />
              </span>
              <span className={cn("sw-note leading-none", peaks.includes(i) ? "font-black" : "font-medium")}>{MONTHS[i]![0]}</span>
            </div>
          ))}
        </div>
      ),
    });
  }

  if (s.total > 2) {
    const r = s.rhythm;
    const parts = [
      { when: "Morning", hours: "5am to noon", at: "in the morning", count: r.morning },
      { when: "Afternoon", hours: "noon to 6pm", at: "in the afternoon", count: r.afternoon },
      { when: "Night", hours: "6pm to 5am", at: "at night", count: r.evening + r.night },
    ];
    const [most, next] = [...parts].sort((a, b) => b.count - a.count);
    const shares = percents(parts.map((p) => p.count), s.total);
    slides.push({
      tone: "cashout",
      say: (
        <>
          <In>
            <Head>You swim {most!.count === next!.count ? "at all hours" : most!.at}.</Head>
          </In>
          {r.night > 1 && r.night > s.total * 0.15 ? (
            <In i={1} className="mt-[2.2cqh]">
              <Line>And the reef saw you after midnight more than once.</Line>
            </In>
          ) : null}
        </>
      ),
      show: (
        <ul className="space-y-[2.6cqh]">
          {parts.map((p, i) => {
            const share = shares[i]!;
            return (
              <li key={p.when} className="job-in" style={{ animationDelay: `${i * 90 + 200}ms` }}>
                <p className="flex items-end justify-between gap-4">
                  <span>
                    <span className="sw-row block font-black leading-[1] tracking-[-0.03em]" style={{ ["--size" as string]: 0.72 } as CSSProperties}>
                      {p.when}
                    </span>
                    <span className="sw-note mt-1 block font-medium">{p.hours}</span>
                  </span>
                  <span className="sw-row font-black leading-[0.86] tracking-[-0.018em]" style={{ ["--size" as string]: 1.7 } as CSSProperties}>
                    {share}%
                  </span>
                </p>
                <span aria-hidden className="mt-[1cqh] block h-[1.7cqh] overflow-clip rounded-full bg-surface-muted">
                  <span className="sw-fill block h-full rounded-full bg-ink" style={{ width: `${p.count ? Math.max(share, 2) : 0}%`, animationDelay: `${i * 90 + 320}ms` }} />
                </span>
              </li>
            );
          })}
        </ul>
      ),
    });
  }

  if (s.contracts > 0) {
    const names = (named.length ? named.map((a) => a.name) : [...new Set(s.apps.map((a) => a.module))]).slice(0, 14);
    const letters = names.join(" ").length;
    // as large as there is room for, and as the longest of them can stand on a line of its own
    const size = Math.min(letters < 26 ? 1.5 : letters < 60 ? 1.24 : letters < 96 ? 1 : 0.8, 9.6 / Math.max(...names.map((n) => ems(n))));
    slides.push({
      tone: "shop",
      say: (
        <>
          <In>
            <Line>You dived into</Line>
          </In>
          <In i={1} className="mt-[1.6cqh]">
            <h2>
              <Giant text={num(named.length || s.contracts)} tall={26} high={44} />
              <Giant text={named.length ? (named.length === 1 ? "app" : "apps") : s.contracts === 1 ? "contract" : "contracts"} tall={15} high={24} className="mt-[1cqh] pb-[0.16em]" />
            </h2>
          </In>
        </>
      ),
      show: (
        <>
          <p className="job-in font-black leading-[1.02] tracking-[-0.03em]" style={{ animationDelay: "260ms", ["--size" as string]: size.toFixed(2) } as CSSProperties}>
            {names.map((n, i) => (
              <span key={n} className="sw-row mr-[0.34em] inline-block max-w-full [overflow-wrap:anywhere]" style={{ opacity: i % 2 ? 0.62 : 1 }}>
                {n}
              </span>
            ))}
          </p>
          <In i={4} className="mt-[2.4cqh]">
            <Note>
              {many(s.contracts, "contract")} called in all. Apps are named by Sui&apos;s Move Registry; contracts it doesn&apos;t know aren&apos;t counted as apps.
            </Note>
          </In>
        </>
      ),
    });
  }

  if (named.length >= 2 && favourite(s)) {
    slides.push({
      tone: "earn",
      say: (
        <>
          <In>
            {/* a contract with no name may have been used more, and two may have been used as much */}
            <Line>{named[0]!.count === named[1]!.count ? "You kept going back to" : s.apps[0]!.name ? "Your favourite was" : "Of the apps we can name, you used most"}</Line>
          </In>
          <In i={1} className="mt-[1.6cqh]">
            <h2>
              <Giant text={named[0]!.name} tall={20} high={30} className="pb-[0.16em]" />
            </h2>
          </In>
          <In i={2} className="mt-[1.4cqh]">
            <Line>You used it {times(named[0]!.count)}.</Line>
          </In>
        </>
      ),
      show: (
        <ol start={2} aria-label="And then">
          {named.slice(1, 5).map((a, i) => (
            <Row key={a.name} i={i + 1} name={a.name} size={Math.min(named.length < 5 ? 1.3 : 1, 7.8 / ems(a.name))} end={times(a.count)} />
          ))}
        </ol>
      ),
    });
  }

  const changes = waves(s.eras);
  if (changes.length >= 2) {
    slides.push({
      tone: "receive",
      say: (
        <In>
          <Head>Your year came in waves.</Head>
        </In>
      ),
      show: (
        <ol>
          {changes.map((e, i) => (
            <Row key={e.month} i={i} name={`${e.app} era`} size={Math.min(changes.length < 4 ? 1.3 : 1, 7.8 / ems(`${e.app} era`))} end={MONTHS[e.month]} />
          ))}
        </ol>
      ),
    });
  }

  if (s.coins.length) {
    slides.push({
      tone: "link",
      say: (
        <>
          <In>
            <h2>
              <Giant text={num(s.coins.length)} tall={24} high={44} />
              <Giant text={s.coins.length === 1 ? "coin" : "coins"} tall={15} high={24} className="mt-[1cqh]" />
            </h2>
          </In>
          <In i={1} className="mt-[2.4cqh]">
            <Line>passed through this wallet.{s.coins.length > 1 ? " These showed up most." : ""}</Line>
          </In>
        </>
      ),
      show: (
        <ol>
          {s.coins.slice(0, 5).map((c, i) => (
            <Row key={c.symbol} i={i} name={c.symbol} size={[1.5, 1.2, 1, 0.84, 0.72][i]} end={times(c.count)} />
          ))}
        </ol>
      ),
    });
  }

  if (since) {
    const d = new Date(since), years = wrapped.WRAPPED_YEAR - d.getFullYear();
    slides.push({
      tone: "profile",
      say: (
        <>
          <In>
            <Line>Swimming since {MONTHS[d.getMonth()]}</Line>
          </In>
          <In i={1} className="mt-[1.6cqh]">
            <h2>
              <Giant text={`${d.getFullYear()}.`} alone tall={36} high={56} />
            </h2>
          </In>
          <In i={2} className="mt-[3cqh]">
            <Line>{years <= 0 ? "This was your first year on Sui. Welcome to the reef." : `That makes this your ${["", "second", "third", "fourth", "fifth"][years] ?? `${years + 1}th`} year on Sui.${years > 1 ? " An old hand." : " Welcome back."}`}</Line>
          </In>
        </>
      ),
    });
  }

  slides.push({
    tone: persona.tone,
    say: (
      <>
        <In>
          <Line>So, what lives in this wallet? {article(persona.name) === "an" ? "An" : "A"}</Line>
        </In>
        <In i={2} className="mt-[1.6cqh]">
          <h2>
            <Giant text={persona.name} tall={20} high={34} className="pb-[0.12em]" />
          </h2>
        </In>
        <In i={3} className="mt-[1.4cqh]">
          <Line>{persona.line}</Line>
        </In>
      </>
    ),
    show: <Swimmer persona={s.persona} />,
  });

  slides.push({
    say: (
      <>
        <In>
          <Head>Your {year} on Sui.</Head>
        </In>
        <In i={1} className="mt-[2.2cqh] hidden wide:block">
          <Line>Share it, and see what lives in your friends&apos; wallets.</Line>
        </In>
      </>
    ),
    show: <Card s={s} who={who} />,
  });
  return slides;
}

/** The creature as large as its place allows, drifting a little. */
const Swimmer = ({ persona }: { persona: wrapped.Persona }) => (
  <In i={1}>
    <Creature persona={persona} className="sw-drift mx-auto block h-[min(46cqh,86cqw)] w-auto wide:h-[76cqh] wide:max-w-full" />
  </In>
);

/** Everything on one card, in the creature's colour. */
function Card({ s, who }: { s: wrapped.WrappedSummary; who: string }) {
  const persona = PERSONAS[s.persona];
  return (
    <In i={1}>
      <div className="on-tint overflow-clip rounded-[34px] p-[clamp(18px,3cqh,40px)] wide:rounded-[44px] low:rounded-[28px] low:p-[clamp(12px,3.4cqh,40px)] low:[&_.sw-note]:leading-none" style={{ background: TONE[persona.tone] }}>
        <p className="sw-note truncate font-bold">{short(who)}</p>
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="sw-row mt-1 font-black leading-[0.94] tracking-[-0.03em]" style={{ ["--size" as string]: 1.24 } as CSSProperties}>
              {persona.name}
            </p>
          </div>
          <Creature persona={s.persona} className="h-[clamp(84px,17cqh,190px)] w-auto shrink-0 low:h-[clamp(34px,16cqh,190px)]" />
        </div>
        <dl className="mt-[2.4cqh] grid grid-cols-2 gap-x-5 gap-y-[1.7cqh] border-t-2 border-ink pt-[2cqh] wide:grid-cols-3">
          {facts(s).map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="sw-note font-medium">{label}</dt>
              {/* a column is wider on an upright phone than where there are three of them */}
              <dd className="sw-row sw-fact truncate pb-[0.1em] font-black leading-[1.02] tracking-[-0.03em]" style={{ ["--ems" as string]: ems(value).toFixed(2) } as CSSProperties}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </In>
  );
}
