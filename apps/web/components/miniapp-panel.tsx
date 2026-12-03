"use client";

import { useQuery } from "@tanstack/react-query";
import { ManifestError, fetchMiniApp } from "@/lib/miniapp";
import { closeMiniApp, minimizeMiniApp, useMiniAppPanel } from "@/lib/miniapp-panel";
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
  const { origin, minimized } = useMiniAppPanel();
  const app = useQuery({ queryKey: ["miniapp", origin], queryFn: () => fetchMiniApp(origin!), enabled: Boolean(origin), staleTime: 5 * 60_000, retry: 1 });
  if (!origin) return null;
  // A page from ReeF's own address would share the wallet's browser storage: never frame one.
  const own = typeof window !== "undefined" && origin === window.location.origin;
  const problem = own ? "ReeF can't open a mini app from its own web address." : app.error ? (app.error instanceof ManifestError ? app.error.message : "Couldn't open that app.") : null;
  const host = new URL(origin).host;

  return (
    <aside
      aria-label={app.data?.name ?? "Mini app"}
      className={`fixed z-40 flex flex-col overflow-hidden border border-[color:var(--glass-border)] bg-background shadow-[0_30px_80px_-20px_rgba(0,0,0,0.55)] ${
        minimized
          ? "bottom-24 right-3 h-[60px] w-[min(340px,calc(100vw-24px))] rounded-[22px] md:bottom-4 md:right-6"
          : "inset-0 md:inset-auto md:bottom-4 md:right-6 md:top-4 md:w-[420px] md:rounded-[26px]"
      }`}
    >
      <div className="flex shrink-0 items-center gap-3 px-3 py-2.5">
        <button type="button" onClick={() => minimizeMiniApp(!minimized)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={minimized ? "Show the app" : "Minimise the app"}>
          {app.data ? <MiniAppIcon app={app.data} size={38} /> : <span className="h-[38px] w-[38px] shrink-0 rounded-xl bg-surface-muted" />}
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-black leading-tight">{app.data?.name ?? "Opening…"}</span>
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
      <div className={`min-h-0 flex-1 border-t border-[color:var(--glass-border)] ${minimized ? "hidden" : ""}`}>
        {problem ? (
          <p className="p-5 text-sm text-ink-soft">{problem}</p>
        ) : app.data ? (
          <MiniAppHost key={app.data.origin} app={app.data} onClose={closeMiniApp} />
        ) : (
          <div className="grid h-full place-items-center">
            <Spinner />
          </div>
        )}
      </div>
    </aside>
  );
}
