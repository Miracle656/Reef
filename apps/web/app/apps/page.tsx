"use client";

import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { MiniAppGrid } from "@/components/miniapp-grid";
import { Button } from "@/components/ui";
import { ManifestError, fetchMiniApp, listedMiniApps, miniAppOrigin } from "@/lib/miniapp";
import { openMiniApp, useYourApps } from "@/lib/miniapp-panel";

const GUIDE = "https://github.com/Miracle656/Reef/blob/main/docs/miniapps.md";
const label = "font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint";

/**
 * Apps: other people's Sui apps, opened inside ReeF with the account you
 * already have. They show as icons and open in the side panel; any app opens
 * by its address, listed or not.
 */
export default function AppsPage() {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const yours = useYourApps();
  // "Your apps" is what this browser has opened; until something has been, it is the same as the list.
  const opened = yours.filter((o) => !listedMiniApps.includes(o));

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
    <AppShell title="Apps" subtitle="Sui apps, inside ReeF">
      <div className="mx-auto max-w-2xl space-y-5 pb-4">
        <p className="text-sm leading-relaxed text-ink-soft">
          Mini apps are made by other people and open inside ReeF with the wallet you already have. An app sees your address only when you connect,
          and nothing is signed until you approve it here.
        </p>

        {opened.length ? (
          <section className="rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-5">
            <p className={`${label} mb-4`}>Opened by you</p>
            <MiniAppGrid origins={opened} columns={5} />
          </section>
        ) : null}

        <section className="rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-5">
          <p className={`${label} mb-4`}>All apps</p>
          <MiniAppGrid origins={listedMiniApps} columns={5} />
        </section>

        <section className="rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4">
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

        <section className="rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4">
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
    </AppShell>
  );
}
