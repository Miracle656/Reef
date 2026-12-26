"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueries } from "@tanstack/react-query";
import { fetchMiniApp, type MiniApp } from "@/lib/miniapp";
import { openMiniApp, useYourApps } from "@/lib/miniapp-panel";
import { Card } from "./ui";

/** An app's icon, `size` pixels wide, or as wide as what it is in. */
export function MiniAppIcon({ app, size = 56 }: { app: Pick<MiniApp, "name" | "iconUrl">; size?: number | "fill" }) {
  const [broken, setBroken] = useState(false);
  const fills = size === "fill";
  const box = fills ? { width: "100%", aspectRatio: 1, borderRadius: "28%" } : { width: size, height: size, borderRadius: Math.round(size * 0.28) };
  return app.iconUrl && !broken ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={app.iconUrl} alt="" onError={() => setBroken(true)} style={box} className="shrink-0 border border-[color:var(--glass-border)] bg-surface object-cover" />
  ) : (
    <span style={{ ...box, fontSize: fills ? undefined : size * 0.4 }} className={`grid shrink-0 place-items-center bg-surface-muted font-black ${fills ? "@container" : ""}`}>
      {fills ? <span className="text-[44cqw] leading-none">{app.name.slice(0, 1).toUpperCase()}</span> : app.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/**
 * Apps as a grid of icons, the way a phone's home screen shows them. A tap
 * opens the app in the side panel. An app whose manifest can't be read is left out.
 */
export function MiniAppGrid({ origins, columns = 4 }: { origins: string[]; columns?: 3 | 4 | 5 }) {
  const results = useQueries({
    queries: origins.map((origin) => ({ queryKey: ["miniapp", origin], queryFn: () => fetchMiniApp(origin), staleTime: 5 * 60_000, retry: 1 })),
  });
  const cols = columns === 3 ? "grid-cols-3" : columns === 5 ? "grid-cols-4 sm:grid-cols-5" : "grid-cols-4";
  const loading = results.some((r) => r.isLoading);
  const apps = results.map((r) => r.data).filter((a): a is MiniApp => Boolean(a));

  if (!loading && !apps.length) return <p className="px-1 py-2 text-sm text-ink-soft">No apps to show yet.</p>;
  return (
    <div className={`grid ${cols} gap-x-2 gap-y-4`}>
      {apps.map((app) => (
        <button key={app.origin} type="button" onClick={() => openMiniApp(app.origin)} title={app.description || app.name} className="lift flex min-w-0 flex-col items-center gap-1.5">
          <MiniAppIcon app={app} />
          <span className="w-full truncate text-center text-[12.5px] font-semibold leading-tight">{app.name}</span>
        </button>
      ))}
      {loading
        ? results
            .filter((r) => r.isLoading)
            .map((_, i) => (
              <span key={i} className="flex flex-col items-center gap-1.5" aria-hidden>
                <span className="h-14 w-14 animate-pulse rounded-2xl bg-surface-muted" />
                <span className="h-2.5 w-12 animate-pulse rounded-full bg-surface-muted" />
              </span>
            ))
        : null}
    </div>
  );
}

/** "Your apps" for the right-hand column: the ones opened before, then the listed ones. */
export function YourApps() {
  const origins = useYourApps();
  return (
    <Card className="p-0">
      <div className="flex items-center justify-between px-5 pb-3 pt-4">
        <h3 className="text-[17px] font-black">Your apps</h3>
        <Link href="/apps" aria-label="All apps" className="text-ink-soft transition-colors hover:text-ink">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
            <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
            <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
            <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
          </svg>
        </Link>
      </div>
      <div className="px-4 pb-5">
        <MiniAppGrid origins={origins.slice(0, 12)} />
      </div>
    </Card>
  );
}
