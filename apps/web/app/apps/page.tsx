"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueries } from "@tanstack/react-query";
import { AppShell } from "@/components/app-shell";
import { RowsSkeleton } from "@/components/skeleton";
import { Button } from "@/components/ui";
import { ManifestError, fetchMiniApp, listedMiniApps, miniAppOrigin, runUrl, type MiniApp } from "@/lib/miniapp";

const GUIDE = "https://github.com/Miracle656/Reef/blob/main/docs/miniapps.md";

function AppIcon({ app }: { app: MiniApp }) {
  const [broken, setBroken] = useState(false);
  return app.iconUrl && !broken ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={app.iconUrl} alt="" onError={() => setBroken(true)} className="h-12 w-12 shrink-0 rounded-[14px] border border-[color:var(--glass-border)] bg-surface object-cover" />
  ) : (
    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-surface-muted text-lg font-black">{app.name.slice(0, 1).toUpperCase()}</span>
  );
}

/**
 * Apps: other people's Sui apps, opened inside ReeF with the account you
 * already have. The list is short on purpose; any app opens by its address.
 */
export default function AppsPage() {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const listed = useQueries({
    queries: listedMiniApps.map((origin) => ({ queryKey: ["miniapp", origin], queryFn: () => fetchMiniApp(origin), staleTime: 5 * 60_000, retry: 1 })),
  });
  const apps = listed.map((q) => q.data).filter((a): a is MiniApp => Boolean(a));
  const loading = listed.some((q) => q.isLoading);

  async function open(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOpening(true);
    try {
      const origin = miniAppOrigin(typed);
      // Reading the manifest first means a wrong address says so here, not on a blank page.
      await fetchMiniApp(origin);
      router.push(runUrl(origin));
    } catch (err) {
      setError(err instanceof ManifestError ? err.message : "Couldn't open that app.");
      setOpening(false);
    }
  }

  return (
    <AppShell title="Apps" subtitle="Sui apps, inside ReeF">
      <div className="mx-auto max-w-2xl space-y-5 pb-4">
        <p className="text-sm leading-relaxed text-ink-soft">
          Mini apps are made by other people and open inside ReeF with the wallet you already have. An app sees your address only when you connect,
          and nothing is signed until you approve it here.
        </p>

        <section className="rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-2">
          <p className="px-3 pb-1 pt-3 font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Listed</p>
          {loading ? (
            <RowsSkeleton rows={listedMiniApps.length || 1} />
          ) : apps.length ? (
            apps.map((app) => (
              <Link key={app.origin} href={runUrl(app.origin)} className="flex items-center gap-3 rounded-[20px] px-3 py-3 transition-colors hover:bg-[color:color-mix(in_srgb,var(--ink)_5%,transparent)]">
                <AppIcon app={app} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-bold leading-tight">{app.name}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-ink-soft">{app.description || new URL(app.origin).host}</span>
                </span>
                <svg className="h-4 w-4 shrink-0 text-ink-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </Link>
            ))
          ) : (
            <p className="px-3 py-3 text-sm text-ink-soft">The list couldn&apos;t be loaded. You can still open an app by its address.</p>
          )}
        </section>

        <section className="rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4">
          <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Open by address</p>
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

        <section className="rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4">
          <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Build one</p>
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
    </AppShell>
  );
}
