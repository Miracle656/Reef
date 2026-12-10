"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { apps } from "@umbra/core";
import { AppShell } from "@/components/app-shell";
import { RatingChip } from "@/components/app-reviews";
import { MiniAppGrid, MiniAppIcon } from "@/components/miniapp-grid";
import { RowsSkeleton } from "@/components/skeleton";
import { Button } from "@/components/ui";
import { useAppRatings, useDirectory } from "@/lib/apps";
import { ManifestError, fetchMiniApp, listedMiniApps, miniAppOrigin } from "@/lib/miniapp";
import { openMiniApp, useYourApps } from "@/lib/miniapp-panel";

const GUIDE = "https://github.com/Miracle656/Reef/blob/main/docs/miniapps.md";
const label = "font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint";
const card = "rounded-[28px] border border-[color:var(--glass-border)] bg-surface";
const SHOW_FIRST = 30;

type Filter = "All" | "Top rated" | apps.AppCategory;

/**
 * Apps: mini apps that open inside ReeF, and the directory of apps on Sui with
 * reviews signed by wallets (ATLANTIS's discovery, built in).
 */
export default function AppsPage() {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const yours = useYourApps();
  const opened = yours.filter((o) => !listedMiniApps.includes(o));

  const directory = useDirectory();
  const ratings = useAppRatings();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [all, setAll] = useState(false);

  // Only the categories that have apps in them.
  const filters = useMemo<Filter[]>(() => {
    const have = new Set((directory.data ?? []).map((a) => a.category));
    return ["All", "Top rated", ...apps.APP_CATEGORIES.filter((c) => have.has(c))];
  }, [directory.data]);

  const found = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = (directory.data ?? []).filter((a) => !q || a.name.toLowerCase().includes(q) || a.category.toLowerCase().includes(q));
    if (filter === "Top rated") {
      list = list
        .filter((a) => ratings.get(a.id)?.count)
        .sort((a, b) => ratings.get(b.id)!.average - ratings.get(a.id)!.average || ratings.get(b.id)!.count - ratings.get(a.id)!.count);
    } else if (filter !== "All") {
      list = list.filter((a) => a.category === filter);
    }
    return list;
  }, [directory.data, ratings, search, filter]);
  const narrowed = Boolean(search.trim()) || filter !== "All";
  const visible = all || narrowed ? found : found.slice(0, SHOW_FIRST);

  async function open(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOpening(true);
    try {
      const origin = miniAppOrigin(typed);
      // Reading the manifest first means a wrong address says so here, not in an empty panel.
      await fetchMiniApp(origin);
      openMiniApp(origin);
      setTyped("");
    } catch (err) {
      setError(err instanceof ManifestError ? err.message : "Couldn't open that app.");
    } finally {
      setOpening(false);
    }
  }

  return (
    <AppShell title="Apps" subtitle="Find, open and review apps on Sui" bare>
      {/* The page fills its frame: the directory on the left, mini apps and the smaller cards down the right. On a phone they stack, mini apps first. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 pb-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className={`${card} order-2 lg:col-start-1 lg:row-start-1`}>
          <div className="px-5 pt-5">
            <p className={label}>Discover</p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">Apps on Sui, biggest first. Reviews are signed by wallets, and the Sui network itself shows which reviewers used the app.</p>
            <div className="relative mt-3">
              <svg className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search apps"
                aria-label="Search apps"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="h-12 w-full rounded-full border border-[color:var(--glass-border)] bg-background pl-11 pr-4 text-sm outline-none focus:border-accent"
              />
            </div>
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                aria-pressed={filter === f}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold transition-colors ${filter === f ? "bg-ink text-background" : "bg-surface-muted text-ink-soft hover:text-ink"}`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="px-2 pb-3 pt-2">
            {directory.isLoading ? (
              <div className="px-3 py-2">
                <RowsSkeleton rows={6} />
              </div>
            ) : directory.error ? (
              <p className="px-3 py-4 text-sm text-ink-soft">The app list can&apos;t be read right now. Mini apps above still open.</p>
            ) : !visible.length ? (
              <p className="px-3 py-4 text-sm text-ink-soft">{filter === "Top rated" ? "No app has a review yet. Open one and leave the first." : "No app matches that."}</p>
            ) : (
              <ul className="grid gap-x-2 xl:grid-cols-2">
                {visible.map((a, i) => (
                  <li key={a.id}>
                    <Link href={`/apps/app?id=${encodeURIComponent(a.id)}`} className="flex items-center gap-3.5 rounded-2xl px-3 py-2.5 transition-colors hover:bg-surface-muted">
                      {!narrowed ? <span className="w-5 shrink-0 text-right font-mono text-[12px] text-ink-faint">{i + 1}</span> : null}
                      <MiniAppIcon app={a} size={44} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-bold leading-tight">{a.name}</span>
                        <span className="mt-0.5 block truncate text-[12.5px] text-ink-soft">
                          {a.category}
                          {apps.formatTvl(a.tvlUsd) ? ` · ${apps.formatTvl(a.tvlUsd)} on Sui` : ""}
                        </span>
                      </span>
                      <RatingChip rating={ratings.get(a.id)} />
                      <svg className="h-4 w-4 shrink-0 text-ink-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {!narrowed && !all && found.length > SHOW_FIRST ? (
              <div className="px-3 pt-2">
                <Button variant="ghost" onClick={() => setAll(true)}>
                  Show all {found.length}
                </Button>
              </div>
            ) : null}
            {directory.data ? <p className="px-3 pt-3 text-[11.5px] text-ink-faint">The list and the dollar figures come from DefiLlama. Being listed isn&apos;t an endorsement.</p> : null}
          </div>
        </section>

        {/* One column of smaller cards on a wide screen. On a phone its cards join the page's own order. */}
        <div className="contents lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col lg:gap-5">
        <section className={`${card} order-1 p-5`}>
          <p className={label}>Open inside ReeF</p>
          <p className="mb-4 mt-1.5 text-sm leading-relaxed text-ink-soft">
            Mini apps run here with the wallet you already have. An app sees your address only when you connect, and nothing is signed until you approve it.
          </p>
          <MiniAppGrid origins={[...opened, ...listedMiniApps]} columns={4} />
        </section>

        <section className={`${card} order-3 p-5`}>
          <p className={label}>Open by address</p>
          <p className="mt-1.5 text-sm text-ink-soft">Any site with a ReeF manifest opens, listed or not. Open only apps you trust.</p>
          <form onSubmit={open} className="mt-3 flex flex-wrap gap-2">
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="app.example.com"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-label="The app's web address"
              className="h-12 min-w-0 flex-1 rounded-full border border-[color:var(--glass-border)] bg-background px-4 font-mono text-sm outline-none focus:border-accent"
            />
            <Button type="submit" size="lg" disabled={opening || !typed.trim()}>
              Open
            </Button>
          </form>
          {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
        </section>

        <section className={`${card} order-3 p-5`}>
          <p className={label}>Build one</p>
          <p className="mt-1.5 text-[18px] font-black leading-tight tracking-tight">Your Sui app, in front of ReeF&apos;s users</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            A mini app is a web page plus one small file that names it. Add the ReeF script and an app built with dapp-kit finds ReeF as its wallet,
            with nothing else to change.
          </p>
          <a href={GUIDE} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-bold text-accent hover:underline">
            Read the guide
          </a>
        </section>
        </div>
      </div>
    </AppShell>
  );
}
