"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQueries } from "@tanstack/react-query";
import { apps } from "@umbra/core";
import { AppShell } from "@/components/app-shell";
import { RatingChip } from "@/components/app-reviews";
import { MiniAppIcon } from "@/components/miniapp-grid";
import { Bone, RowsSkeleton } from "@/components/skeleton";
import { useAppRatings, useDirectory } from "@/lib/apps";
import { ManifestError, fetchMiniApp, listedMiniApps, miniAppOrigin } from "@/lib/miniapp";
import { openMiniApp, useVisited, useYourApps } from "@/lib/miniapp-panel";

const GUIDE = "https://github.com/Miracle656/Reef/blob/main/docs/miniapps.md";
type App = apps.DirectoryApp;

/** Apps shown large, picked by hand, each with a line of our own that says only what the app does. `em` is how wide its name is, so it can fill the card. */
const FEATURED: { id: string; name: string; line: string; tint: string; em: number }[] = [
  { id: "llama:suilend", name: "Suilend", line: "Lend what you hold, or borrow against it.", tint: "#8cb0ff", em: 2.84 },
  { id: "llama:magma", name: "Magma", line: "Swap one coin for another.", tint: "#ff8f5c", em: 2.94 },
  { id: "llama:cetus-clmm", name: "Cetus", line: "One of the first places to swap on Sui.", tint: "#5fe3b8", em: 2.1 },
  { id: "llama:haedal-protocol", name: "Haedal", line: "Stake SUI and keep using it.", tint: "#edc497", em: 2.67 },
  { id: "llama:bluefin-spot", name: "Bluefin", line: "Buy and sell coins, first time or pro.", tint: "#8fa9ff", em: 2.71 },
  { id: "llama:scallop-lend", name: "Scallop", line: "Lend your coins and earn interest.", tint: "#efb3a4", em: 2.75 },
];
/** For someone who hasn't opened anything yet: a thing to do, and one app that does it. */
const START: { id: string; doing: string; name: string }[] = [
  { id: "llama:bluefin-spot", doing: "Swap", name: "Bluefin" },
  { id: "llama:springsui", doing: "Stake", name: "SpringSui" },
  { id: "llama:navi-lending", doing: "Borrow", name: "NAVI" },
  { id: "llama:portal", doing: "Move", name: "Portal" },
];
/** What each kind of app is for, in plain words, and its colour. */
const KIND: Record<apps.AppCategory, { name: string; line: string; tint: string }> = {
  Trading: { name: "Trading", line: "Swap one coin for another", tint: "#ffb796" },
  Lending: { name: "Lending", line: "Lend or borrow coins", tint: "#a9c1ff" },
  Staking: { name: "Staking", line: "Help run Sui and earn for it", tint: "#edc9a0" },
  Yield: { name: "Yield", line: "Deposit coins and aim to earn", tint: "#d5c4fb" },
  Derivatives: { name: "Derivatives", line: "Bet on price moves. High risk", tint: "#9fe3ce" },
  Stablecoins: { name: "Stablecoins", line: "Coins that hold a dollar", tint: "#f3d58a" },
  Prediction: { name: "Prediction", line: "Take a view on what happens", tint: "#a8dcf5" },
  Bridge: { name: "Bridge", line: "Move coins between networks", tint: "#a5e6b2" },
  RWA: { name: "Real world", line: "Funds and assets from outside crypto", tint: "#c3cdf6" },
  Launchpad: { name: "Launchpad", line: "New coins, early", tint: "#f6bfd3" },
  Games: { name: "Games", line: "Play", tint: "#d0e08c" },
  Other: { name: "Other", line: "Everything else", tint: "#dcc6ef" },
};

/** A tile's colour, picked to sit well with the app's own icon. Any other app takes its kind's colour. */
const TINT: Record<string, string> = {
  "llama:suilend": "#8cb0ff",
  "llama:fluid-lending": "#a9c8ff",
  "llama:navi-lending": "#5fdcc0",
  "llama:current-lending": "#86c9f7",
  "llama:avalon-sui-lending": "#d9d3c6",
  "llama:springsui": "#bfe6f2",
  "llama:ember": "#c3c8f2",
  "llama:bucket-protocol-v2": "#d3dae2",
};

const page = (id: string) => `/apps/app?id=${encodeURIComponent(id)}`;
const held = (a: App) => (apps.formatTvl(a.tvlUsd) ? `${apps.formatTvl(a.tvlUsd)} on Sui` : "");

type View = { name: "home" } | { name: "search" } | { name: "kind"; kind: apps.AppCategory | "All" | "Top rated" };
/** The view lives after the `#`, so the phone's back button steps out of a list instead of out of the page. */
function viewFrom(hash: string): View {
  const v = decodeURIComponent(hash.replace(/^#/, ""));
  if (v === "search") return { name: "search" };
  if (v === "All" || v === "Top rated" || (apps.APP_CATEGORIES as readonly string[]).includes(v)) return { name: "kind", kind: v as apps.AppCategory };
  return { name: "home" };
}

const Icon = ({ d, className = "h-5 w-5" }: { d: string; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const SEARCH = "M16.500 16.500 21 21M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z";
const BACK = "m15 5-7 7 7 7";

/** The front door to other people's apps: big, colourful, and quiet about how it works. */
export default function AppsPage() {
  const directory = useDirectory();
  const ratings = useAppRatings();
  const [view, setView] = useState<View>({ name: "home" });
  useEffect(() => {
    const read = () => setView(viewFrom(window.location.hash));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const top = useRef<HTMLDivElement>(null);
  const go = useCallback((next: View) => {
    const hash = next.name === "search" ? "#search" : next.name === "kind" ? `#${encodeURIComponent(next.kind)}` : "";
    window.history.pushState({ apps: true }, "", hash || window.location.pathname);
    setView(next);
    top.current?.scrollIntoView();
  }, []);
  const back = useCallback(() => {
    if ((window.history.state as { apps?: boolean } | null)?.apps) window.history.back();
    else {
      window.history.replaceState(null, "", window.location.pathname);
      setView({ name: "home" });
    }
  }, []);

  const list = directory.data;
  return (
    <AppShell bare flush>
      <div ref={top} className="md:p-5">
        {view.name === "search" ? (
          <Search list={list ?? []} ratings={ratings} onBack={back} />
        ) : view.name === "kind" ? (
          <Kind kind={view.kind} list={list} failed={directory.isError} ratings={ratings} onBack={back} onKind={(kind) => go({ name: "kind", kind })} onSearch={() => go({ name: "search" })} />
        ) : (
          <Home list={list} failed={directory.isError} onKind={(kind) => go({ name: "kind", kind })} onSearch={() => go({ name: "search" })} />
        )}
      </div>
    </AppShell>
  );
}

const Title = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => (
  <div className="mb-4 flex items-baseline justify-between gap-4">
    <h2 className="text-[24px] font-black leading-none tracking-[-0.03em] md:text-[30px]">{children}</h2>
    {aside ? <p className="text-right text-[13px] text-ink-soft">{aside}</p> : null}
  </div>
);

function Home({ list, failed, onKind, onSearch }: { list: App[] | undefined; failed: boolean; onKind: (k: apps.AppCategory | "All") => void; onSearch: () => void }) {
  const byId = useMemo(() => new Map((list ?? []).map((a) => [a.id, a])), [list]);
  const kinds = useMemo(() => {
    const groups = new Map<apps.AppCategory, App[]>();
    for (const a of list ?? []) groups.set(a.category, [...(groups.get(a.category) ?? []), a]);
    return [...groups].sort((a, b) => Number(a[0] === "Other") - Number(b[0] === "Other") || b[1].length - a[1].length);
  }, [list]);

  return (
    <div>
      <Hero byId={byId} count={list?.length ?? null} onSearch={onSearch} />
      <div className="space-y-11 px-4 pb-6 pt-7 md:space-y-14 md:px-1 md:pt-9">
        {failed ? <p className="rounded-[24px] bg-surface-muted p-4 text-[15px]">The list of apps can&apos;t be read right now. Try again in a minute.</p> : null}
        <Yours byId={byId} />

        <section>
          <Title>What do you want to do?</Title>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3.5 lg:grid-cols-4">
            {list
              ? kinds.map(([kind, all], i) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => onKind(kind)}
                    className={`group relative flex min-h-[148px] flex-col justify-between overflow-hidden rounded-[26px] p-4 text-left text-[#15151a] transition-transform duration-300 active:scale-[0.98] ${i === 0 ? "col-span-2 md:col-span-1" : ""}`}
                    style={{ background: KIND[kind].tint }}
                  >
                    <span>
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-[20px] font-black leading-none tracking-[-0.025em]">{KIND[kind].name}</span>
                        <span className="text-[13px] font-bold tabular-nums">{all.length}</span>
                      </span>
                      <span className="mt-1.5 block text-[13px] font-medium leading-snug">{KIND[kind].line}</span>
                    </span>
                    <span className="mt-4 flex gap-1.5">
                      {all.slice(0, i === 0 ? 6 : 3).map((a) => (
                        <span key={a.id} className="shrink-0 transition-transform duration-300 group-hover:-translate-y-1">
                          <MiniAppIcon app={a} size={46} />
                        </span>
                      ))}
                    </span>
                  </button>
                ))
              : Array.from({ length: 6 }, (_, i) => <Bone key={i} className="h-[148px] rounded-[26px]" />)}
          </div>
        </section>

        {list ? <Biggest list={list} onAll={() => onKind("All")} /> : null}
        <Builders />
      </div>
    </div>
  );
}

/** Six apps, one at a time, each filling the top of the page with its own colour. */
function Hero({ byId, count, onSearch }: { byId: Map<string, App>; count: number | null; onSearch: () => void }) {
  const shown = FEATURED.filter((f) => byId.has(f.id));
  const [at, setAt] = useState(0);
  const [still, setStill] = useState(false);
  useEffect(() => setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);
  useEffect(() => {
    if (still || shown.length < 2) return;
    const timer = setTimeout(() => !document.hidden && setAt((i) => (i + 1) % shown.length), 6000);
    return () => clearTimeout(timer);
  }, [at, still, shown.length]);
  const now = shown[at % Math.max(1, shown.length)];
  const app = now ? byId.get(now.id)! : null;

  return (
    <section
      aria-label="Featured apps"
      className="apps-hero relative overflow-hidden rounded-b-[34px] px-4 pb-4 pt-4 text-[#15151a] transition-[background-color] duration-700 md:grid md:grid-cols-[1.25fr_1fr] md:gap-x-8 md:rounded-[34px] md:p-7"
      style={{ backgroundColor: now?.tint ?? FEATURED[0]!.tint }}
    >
      <div aria-hidden className="apps-rings pointer-events-none absolute left-1/2 top-[170px] md:left-[31%] md:top-[46%]" />
      <div className="relative z-10 flex h-11 items-center justify-between md:col-span-2">
        <h1 className="text-[28px] font-black tracking-[-0.035em] md:text-[34px]">
          Apps{count ? <sup className="ml-1 text-[13px] font-bold tracking-normal">{count}</sup> : null}
        </h1>
        <button type="button" onClick={onSearch} aria-label="Search apps" className="flex h-11 w-11 items-center justify-center gap-3 rounded-full bg-black/10 md:w-[300px] md:justify-start md:px-4">
          <Icon d={SEARCH} />
          <span className="hidden text-[15px] font-medium md:inline">Search or type an address</span>
        </button>
      </div>
      {now && app ? (
        <Link href={page(now.id)} key={now.id} className="apps-in relative z-10 mt-1 block md:row-start-2">
          <span className="mx-auto block w-fit drop-shadow-[0_18px_30px_rgba(0,0,0,0.22)] ">
            <MiniAppIcon app={app} size={208} />
          </span>
          <span className="relative mt-1 block whitespace-nowrap text-center font-black leading-[0.9] tracking-[-0.055em]" style={{ fontSize: `min(${(89 / now.em).toFixed(1)}vw, ${Math.round(560 / now.em)}px, 190px)` }}>
            {now.name}
          </span>
        </Link>
      ) : (
        <div className="h-[300px]" />
      )}
      <div className="relative z-10 mt-4 md:col-start-2 md:row-start-2 md:self-end">
        <div className="flex min-h-[52px] items-center justify-between gap-4 md:block">
          <span className="block">
            <span className="block text-[17px] font-bold leading-[1.15] tracking-[-0.015em] [text-wrap:balance] md:text-[34px] md:font-black md:leading-[1.02] md:tracking-[-0.035em]">{now?.line}</span>
            <span className="mt-1 block text-[13px] font-medium md:mt-3 md:text-[15px]">{app ? [KIND[app.category].name, held(app)].filter(Boolean).join(" · ") : ""}</span>
          </span>
          {now ? (
            <Link href={page(now.id)} className="inline-flex h-12 shrink-0 items-center rounded-full bg-[#15151a] px-6 text-[15px] font-bold text-[#f6f5f1] transition-transform active:scale-95 md:mt-6">
              Take a look
            </Link>
          ) : null}
        </div>
        <div className="mt-4 flex items-center gap-2 md:mt-8">
          {shown.map((f, i) => (
            <button key={f.id} type="button" aria-label={`Show ${f.name}`} aria-pressed={i === at} onClick={() => setAt(i)} className="grid h-11 w-11 shrink-0 place-items-center">
              <span className={`relative block transition-transform duration-300 ${i === at ? "scale-100" : "scale-[0.86]"}`}>
                <MiniAppIcon app={byId.get(f.id)!} size={40} />
                {i === at ? <span className="absolute -inset-[3.500px] rounded-[15px] border-[2.500px] border-[#15151a]" /> : null}
              </span>
            </button>
          ))}
          {shown.length > 1 ? (
            <button type="button" onClick={() => setStill((v) => !v)} aria-label={still ? "Play" : "Pause"} className="ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black/10">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                {still ? <path d="M7 4.500v15l13-7.500z" /> : <path d="M6 4h4v16H6zM14 4h4v16h-4z" />}
              </svg>
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** What this person opened before; until then, four things to try. */
function Yours({ byId }: { byId: Map<string, App> }) {
  const visited = useVisited()
    .map((id) => byId.get(id))
    .filter((a): a is App => Boolean(a));
  const opened = useYourApps().filter((o) => !listedMiniApps.includes(o));
  const minis = useQueries({ queries: opened.slice(0, 8).map((origin) => ({ queryKey: ["miniapp", origin], queryFn: () => fetchMiniApp(origin), staleTime: 5 * 60_000, retry: 1 })) }).flatMap((r) => (r.data ? [r.data] : []));
  const some = visited.length + minis.length > 0;
  const cell = "flex w-[76px] shrink-0 flex-col items-center gap-2 text-center transition-transform active:scale-95";
  const name = (first: string, second: string) => (
    <span className="block w-full">
      <span className="block truncate text-[13.5px] font-bold leading-tight">{first}</span>
      <span className="block truncate text-[12px] text-ink-soft">{second}</span>
    </span>
  );
  const start = START.filter((s) => byId.has(s.id));
  if (!some && start.length === 0) return null;
  return (
    <section>
      <Title aside={some ? undefined : "The apps you open will wait here."}>{some ? "Your apps" : "Start here"}</Title>
      <div className={`flex gap-3 ${some ? "-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden" : "justify-between md:justify-start md:gap-10"}`}>
        {some ? (
          <>
            {minis.map((m) => (
              <button key={m.origin} type="button" onClick={() => openMiniApp(m.origin)} className={cell}>
                <MiniAppIcon app={m} size={64} />
                {name(m.name, "Opens here")}
              </button>
            ))}
            {visited.map((a) => (
              <Link key={a.id} href={page(a.id)} className={cell}>
                <MiniAppIcon app={a} size={64} />
                {name(a.name, KIND[a.category].name)}
              </Link>
            ))}
          </>
        ) : (
          start.map((s) => (
            <Link key={s.id} href={page(s.id)} className={cell}>
              <MiniAppIcon app={byId.get(s.id)!} size={64} />
              {name(s.doing, s.name)}
            </Link>
          ))
        )}
      </div>
    </section>
  );
}

function BigTile({ app, large }: { app: App; large: boolean }) {
  const tint = TINT[app.id] ?? KIND[app.category].tint;
  return (
    <Link href={page(app.id)} className={`flex flex-col justify-between rounded-[24px] p-3.5 text-[#15151a] transition-[transform,background-color] duration-500 active:scale-[0.98] ${large ? "col-span-3 min-h-[172px] md:col-span-2 md:row-span-2" : "col-span-2 min-h-[132px] md:col-span-1"}`} style={{ background: tint }}>
      <MiniAppIcon app={app} size={large ? 72 : 44} />
      <span className="mt-3 block min-w-0">
        <span className={`block truncate font-black leading-tight tracking-[-0.02em] ${large ? "text-[20px]" : "text-[14.5px]"}`}>{app.name.replace(/ (Lending|Protocol|LST|CLMM|Sui Lending|Protocol V2)$/, "")}</span>
        <span className={`block font-bold tabular-nums ${large ? "text-[17px]" : "text-[13px]"}`}>{apps.formatTvl(app.tvlUsd)}</span>
      </span>
    </Link>
  );
}

function Biggest({ list, onAll }: { list: App[]; onAll: () => void }) {
  return (
    <section>
      <Title aside="By dollars held on Sui">The biggest</Title>
      <div className="grid grid-cols-6 gap-2.5 md:grid-cols-7 md:gap-3">
        {list.slice(0, 8).map((a, i) => (
          <BigTile key={a.id} app={a} large={i < 2} />
        ))}
      </div>
      <button type="button" onClick={onAll} className="mt-3 flex h-14 w-full items-center justify-center rounded-full border border-[color:var(--glass-border)] bg-surface text-[15px] font-bold">
        See all {list.length}, biggest first
      </button>
    </section>
  );
}

function Builders() {
  return (
    <section className="border-t border-[color:var(--glass-border)] pt-7">
      <h2 className="text-[19px] font-black tracking-[-0.02em]">Put your app here</h2>
      <p className="mt-1 max-w-md text-[14px] leading-relaxed text-ink-soft">A mini app is a web page and one small file that names it. It opens inside ReeF with the wallet ready.</p>
      <div className="mt-1 flex flex-wrap gap-x-6">
        <a href={GUIDE} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center text-[14px] font-bold underline underline-offset-4">
          Read the guide
        </a>
        {listedMiniApps[0] ? (
          <button type="button" onClick={() => openMiniApp(listedMiniApps[0]!)} className="inline-flex h-11 items-center text-[14px] font-bold underline underline-offset-4">
            Try the sample
          </button>
        ) : null}
      </div>
      <p className="mt-3 text-[12.5px] leading-relaxed text-ink-soft">Most apps here open in their own tab, without your ReeF wallet inside. The list and the dollar figures come from DefiLlama. Being listed isn&apos;t an endorsement.</p>
    </section>
  );
}

type Ratings = ReturnType<typeof useAppRatings>;
function Row({ app, ratings, kind = true }: { app: App; ratings: Ratings; kind?: boolean }) {
  return (
    <Link href={page(app.id)} className="flex items-center gap-3.5 rounded-[22px] p-2 transition-colors hover:bg-surface-muted active:bg-surface-muted">
      <MiniAppIcon app={app} size={60} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-black leading-tight tracking-[-0.015em]">{app.name}</span>
        <span className="mt-0.5 line-clamp-2 text-[13.5px] leading-snug text-ink-soft">{app.description}</span>
        <span className="mt-0.5 block text-[13px] font-semibold">{[kind ? KIND[app.category].name : "", held(app)].filter(Boolean).join(" · ")}</span>
      </span>
      <RatingChip rating={ratings.get(app.id)} />
    </Link>
  );
}
const ROWS = "grid gap-1 px-2 pb-6 pt-4 md:grid-cols-2 md:px-0 xl:grid-cols-3";

function Kind({ kind, list, failed, ratings, onBack, onKind, onSearch }: { kind: apps.AppCategory | "All" | "Top rated"; list: App[] | undefined; failed: boolean; ratings: Ratings; onBack: () => void; onKind: (k: apps.AppCategory | "All" | "Top rated") => void; onSearch: () => void }) {
  const rated = (list ?? []).some((a) => ratings.get(a.id)?.count);
  const have = apps.APP_CATEGORIES.filter((c) => (list ?? []).some((a) => a.category === c));
  const shown =
    kind === "All"
      ? (list ?? [])
      : kind === "Top rated"
        ? (list ?? []).filter((a) => ratings.get(a.id)?.count).sort((a, b) => ratings.get(b.id)!.average - ratings.get(a.id)!.average || ratings.get(b.id)!.count - ratings.get(a.id)!.count)
        : (list ?? []).filter((a) => a.category === kind);
  const look = kind === "All" ? { name: "All apps", line: "Everything on Sui we know of", tint: "#b9d4ff" } : kind === "Top rated" ? { name: "Top rated", line: "By people who signed their review", tint: "#ffd166" } : KIND[kind];
  const chips = ["All" as const, ...(rated ? ["Top rated" as const] : []), ...have];
  return (
    <div>
      <section className="overflow-hidden rounded-b-[34px] pb-4 pt-4 text-[#15151a] transition-[background-color] duration-500 md:rounded-[34px]" style={{ background: look.tint }}>
        <div className="flex items-center justify-between px-4 md:px-6">
          <button type="button" onClick={onBack} aria-label="Back to Apps" className="grid h-11 w-11 place-items-center rounded-full bg-black/10">
            <Icon d={BACK} />
          </button>
          <button type="button" onClick={onSearch} aria-label="Search apps" className="grid h-11 w-11 place-items-center rounded-full bg-black/10">
            <Icon d={SEARCH} />
          </button>
        </div>
        <div aria-hidden className="mt-3 flex items-end gap-2.5 px-4 md:px-6">
          {shown.slice(0, 6).map((a, i) => (
            <span key={a.id} className="apps-in shrink-0" style={{ animationDelay: `${i * 45}ms` }}>
              <MiniAppIcon app={a} size={96 - i * 5} />
            </span>
          ))}
        </div>
        <h1 className="mt-3 px-4 text-[58px] font-black leading-[0.9] tracking-[-0.05em] md:px-6 md:text-[84px]">{look.name}</h1>
        <div className="mt-3 flex items-end justify-between gap-4 px-4 md:px-6">
          <p className="text-[15px] font-bold leading-snug">{look.line}</p>
          <p className="shrink-0 text-[13px] font-medium">{shown.length} {shown.length === 1 ? "app" : "apps"}</p>
        </div>
        <div className="mt-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:flex-wrap md:px-6 [&::-webkit-scrollbar]:hidden">
          {chips.map((c) => (
            <button key={c} type="button" aria-pressed={c === kind} onClick={() => onKind(c)} className={`h-11 shrink-0 rounded-full px-4 text-[14px] font-bold ${c === kind ? "bg-[#15151a] text-[#f6f5f1]" : "bg-black/10"}`}>
              {c === "All" || c === "Top rated" ? c : KIND[c].name}
            </button>
          ))}
        </div>
      </section>
      {!list ? failed ? <p className="p-5 text-[15px]">The list of apps can&apos;t be read right now. Try again in a minute.</p> : <RowsSkeleton rows={7} /> : (
        <div className={ROWS}>
          {shown.map((a) => (
            <Row key={a.id} app={a} ratings={ratings} kind={kind === "All" || kind === "Top rated"} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Words people type for each kind of app, beyond its name. */
const ALSO: Partial<Record<apps.AppCategory, string>> = {
  Trading: "swap exchange dex buy sell",
  Lending: "borrow loan lend interest",
  Staking: "stake sui",
  Yield: "earn vault savings interest",
  Derivatives: "perps futures leverage long short",
  Stablecoins: "dollar usd stable",
  Bridge: "move transfer ethereum solana",
  Games: "play bet game",
  RWA: "funds stocks",
};

/** Search, and the place to open any site by its address. */
function Search({ list, ratings, onBack }: { list: App[]; ratings: Ratings; onBack: () => void }) {
  const [typed, setTyped] = useState("");
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = typed.trim().toLowerCase();
  const found = useMemo(() => {
    if (!q) return list.slice(0, 8);
    const score = (a: App) => (a.name.toLowerCase().startsWith(q) ? 4 : `${a.category} ${ALSO[a.category] ?? ""}`.toLowerCase().includes(q) ? 3 : a.name.toLowerCase().includes(q) ? 2 : a.description.toLowerCase().includes(q) ? 1 : 0);
    return list
      .map((a) => ({ a, s: score(a) }))
      .filter((x) => x.s > 0)
      .sort((x, y) => y.s - x.s || y.a.tvlUsd - x.a.tvlUsd)
      .map((x) => x.a);
  }, [list, q]);
  const address = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(typed.trim()) ? typed.trim() : null;

  async function open() {
    setError(null);
    setOpening(true);
    try {
      const origin = miniAppOrigin(address!);
      // Reading the manifest first means a wrong address says so here, not in an empty panel.
      await fetchMiniApp(origin);
      openMiniApp(origin);
    } catch (e) {
      setError(e instanceof ManifestError ? e.message : "Couldn't open that app.");
    } finally {
      setOpening(false);
    }
  }

  return (
    <div>
      <form
        role="search"
        className="flex items-center gap-2 px-3 pt-4 md:px-0 md:pt-0"
        onSubmit={(e) => {
          e.preventDefault();
          if (address && !opening) void open();
        }}
      >
        <button type="button" onClick={onBack} aria-label="Back to Apps" className="grid h-12 w-11 shrink-0 place-items-center">
          <Icon d={BACK} className="h-6 w-6" />
        </button>
        <label className="flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full border-2 border-ink bg-surface px-5">
          <Icon d={SEARCH} className="h-5 w-5 shrink-0" />
          <input
            autoFocus
            type="search"
            value={typed}
            onChange={(e) => (setTyped(e.target.value), setError(null))}
            placeholder="Search or type an address"
            aria-label="Search apps, or type a site's address"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-ink-soft [&::-webkit-search-cancel-button]:hidden"
          />
          {typed ? (
            <button type="button" aria-label="Clear" onClick={() => setTyped("")} className="-mr-3 grid h-11 w-11 shrink-0 place-items-center">
              <Icon d="M6 6l12 12M18 6 6 18" />
            </button>
          ) : null}
        </label>
      </form>
      {address ? (
        <div className="px-4 pt-4 md:px-0">
          <button type="button" onClick={open} disabled={opening} className="flex w-full items-center justify-between gap-3 rounded-[24px] bg-ink px-5 py-4 text-left text-on-ink disabled:opacity-60">
            <span className="min-w-0">
              <span className="block truncate text-[16px] font-bold">{opening ? "Opening…" : `Open ${address.replace(/^https?:\/\//, "")}`}</span>
              <span className="block text-[13px]">Any site with a ReeF manifest. Open only apps you trust.</span>
            </span>
            <Icon d="M5 12h14M13 6l6 6-6 6" className="h-5 w-5 shrink-0" />
          </button>
          {error ? <p className="mt-2 px-1 text-[14px] text-danger">{error}</p> : null}
        </div>
      ) : null}
      {found.length ? (
        <div className={ROWS}>
          {found.map((a) => (
            <Row key={a.id} app={a} ratings={ratings} />
          ))}
        </div>
      ) : address ? null : (
        <p className="px-6 pt-8 text-center text-[16px]">Nothing called &ldquo;{typed.trim()}&rdquo;. Try what you want to do, like swap or stake.</p>
      )}
    </div>
  );
}
