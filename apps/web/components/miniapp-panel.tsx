"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ManifestError, fetchMiniApp } from "@/lib/miniapp";
import { closeMiniApp, minimizeMiniApp, useMiniAppPanel, type FramedSite } from "@/lib/miniapp-panel";
import { MiniAppHost } from "./miniapp-host";
import { MiniAppIcon } from "./miniapp-grid";
import { Spinner } from "./ui";

const iconProps = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const barButton = "grid h-9 w-9 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink";

/**
 * The open mini app: a phone-width panel docked on the right of a wide screen,
 * the whole screen on a phone. It belongs to no page, so the feed or the wallet
 * stays where it was underneath and the app keeps running while the person
 * moves around. Minimised, it is a bar at the bottom and still running.
 */
export function MiniAppPanel() {
  const { origin, site, minimized } = useMiniAppPanel();
  const app = useQuery({ queryKey: ["miniapp", origin], queryFn: () => fetchMiniApp(origin!), enabled: Boolean(origin), staleTime: 5 * 60_000, retry: 1 });
  if (site) return <SitePanel site={site} minimized={minimized} />;
  if (!origin) return null;
  // A page from ReeF's own address would share the wallet's browser storage: never frame one.
  const own = typeof window !== "undefined" && origin === window.location.origin;
  const problem = own ? "ReeF can't open a mini app from its own web address." : app.error ? (app.error instanceof ManifestError ? app.error.message : "Couldn't open that app.") : null;
  const host = new URL(origin).host;

  return (
    <Shell name={app.data?.name ?? "Opening…"} icon={app.data ?? null} host={host} minimized={minimized}>
        {problem ? (
          <p className="p-5 text-sm text-ink-soft">{problem}</p>
        ) : app.data ? (
          <MiniAppHost key={app.data.origin} app={app.data} onClose={closeMiniApp} />
        ) : (
          <div className="grid h-full place-items-center">
            <Spinner />
          </div>
        )}
    </Shell>
  );
}

/** The panel's frame: the bar with the app's name, minimise and close, and the app underneath. */
function Shell({ name, icon, host, minimized, children }: { name: string; icon: { name: string; iconUrl: string | null } | null; host: string; minimized: boolean; children: React.ReactNode }) {
  return (
    <aside
      aria-label={name}
      className={`fixed z-40 flex flex-col overflow-hidden border border-[color:var(--glass-border)] bg-background shadow-[0_30px_80px_-20px_rgba(0,0,0,0.55)] ${
        minimized
          ? "bottom-24 right-3 h-[60px] w-[min(340px,calc(100vw-24px))] rounded-[22px] md:bottom-4 md:right-6"
          : "inset-0 md:inset-auto md:bottom-4 md:right-6 md:top-4 md:w-[420px] md:rounded-[26px]"
      }`}
    >
      <div className="flex shrink-0 items-center gap-3 px-3 py-2.5">
        <button type="button" onClick={() => minimizeMiniApp(!minimized)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={minimized ? "Show the app" : "Minimise the app"}>
          {icon ? <MiniAppIcon app={icon} size={38} /> : <span className="h-[38px] w-[38px] shrink-0 rounded-xl bg-surface-muted" />}
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-black leading-tight">{name}</span>
            <span className="block truncate font-mono text-[11px] text-ink-faint">{host}</span>
          </span>
        </button>
        <button type="button" onClick={() => minimizeMiniApp(!minimized)} className={barButton} aria-label={minimized ? "Show the app" : "Minimise the app"}>
          <svg className="h-[18px] w-[18px]" {...iconProps}>
            <path d={minimized ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
          </svg>
        </button>
        <button type="button" onClick={closeMiniApp} className={barButton} aria-label="Close the app">
          <svg className="h-[18px] w-[18px]" {...iconProps}>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      {/* Kept mounted while minimised, so the app doesn't start again when it is brought back. */}
      <div className={`min-h-0 flex-1 border-t border-[color:var(--glass-border)] ${minimized ? "hidden" : ""}`}>{children}</div>
    </aside>
  );
}

/**
 * A listed app's own site in a frame. It is the site as anyone gets it: it
 * hasn't added ReeF, so ReeF's wallet isn't in it and nothing here can sign.
 * The frame is another site's page and can't read anything of ReeF's.
 */
function SitePanel({ site, minimized }: { site: FramedSite; minimized: boolean }) {
  const host = new URL(site.url).host;
  return (
    <Shell name={site.name} icon={site} host={host} minimized={minimized}>
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-center gap-3 border-b border-[color:var(--glass-border)] px-4 py-2 text-xs text-ink-soft">
          <span className="min-w-0 flex-1">Your ReeF wallet isn&apos;t connected to this app yet.</span>
          <Link href={`/apps/app?id=${encodeURIComponent(site.id)}`} className="shrink-0 font-semibold text-ink hover:underline">
            Reviews
          </Link>
          <a href={site.url} target="_blank" rel="noreferrer noopener" className="shrink-0 font-semibold text-ink hover:underline">
            Open in browser
          </a>
        </div>
        <iframe
          key={site.url}
          src={site.url}
          title={site.name}
          referrerPolicy="origin"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          className="min-h-0 w-full flex-1 border-0 bg-white"
        />
      </div>
    </Shell>
  );
}
