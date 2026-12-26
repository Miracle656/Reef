"use client";

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ManifestError, fetchMiniApp } from "@/lib/miniapp";
import { closeMiniApp, minimizeMiniApp, useMiniAppPanel, type FramedSite } from "@/lib/miniapp-panel";
import { AppBar, BarButton, BarLink } from "./miniapp-bar";
import { MiniAppHost } from "./miniapp-host";
import { Spinner } from "./ui";

/**
 * The open mini app: a phone-width window docked on the right of a wide screen,
 * the whole screen on a phone. It belongs to no page, so the feed or the wallet
 * stays where it was underneath and the app keeps running while the person
 * moves around. Minimised, it is a bar at the bottom and still running.
 */
export function MiniAppPanel() {
  const { origin, site, minimized } = useMiniAppPanel();
  const app = useQuery({ queryKey: ["miniapp", origin], queryFn: () => fetchMiniApp(origin!), enabled: Boolean(origin), staleTime: 5 * 60_000, retry: 1 });

  const onName = { label: minimized ? "Show the app" : "Minimise the app", run: () => minimizeMiniApp(!minimized) };
  const buttons = (
    <>
      <BarButton label={onName.label} onClick={onName.run} d={minimized ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
      <BarButton label="Close the app" onClick={closeMiniApp} d="M6 6l12 12M18 6 6 18" />
    </>
  );

  if (site) {
    return (
      <Window name={site.name} minimized={minimized}>
        <Site site={site} minimized={minimized} onName={onName}>
          {buttons}
        </Site>
      </Window>
    );
  }
  if (!origin) return null;
  // A page from ReeF's own address would share the wallet's browser storage: never frame one.
  const own = typeof window !== "undefined" && origin === window.location.origin;
  const problem = own ? "ReeF can't open a mini app from its own web address." : app.error ? (app.error instanceof ManifestError ? app.error.message : "Couldn't open that app.") : null;

  return (
    <Window name={app.data?.name ?? "Opening…"} minimized={minimized}>
      {app.data && !problem ? (
        <MiniAppHost key={app.data.origin} app={app.data} onClose={closeMiniApp} minimized={minimized} onName={onName}>
          {buttons}
        </MiniAppHost>
      ) : (
        <>
          <AppBar app={problem ? { name: "App", iconUrl: null } : null} host={new URL(origin).host} onName={onName}>
            {buttons}
          </AppBar>
          {minimized ? null : problem ? (
            <p className="p-5 text-[34px] font-black leading-none tracking-[-0.03em] [text-wrap:balance]">{problem}</p>
          ) : (
            <div className="grid flex-1 place-items-center">
              <Spinner className="h-8 w-8" />
            </div>
          )}
        </>
      )}
    </Window>
  );
}

/** Where the window is: docked, over the whole of a phone, or tucked away at the bottom. */
function Window({ name, minimized, children }: { name: string; minimized: boolean; children: ReactNode }) {
  return (
    <aside
      aria-label={name}
      className={`fixed z-40 flex flex-col overflow-hidden border border-[color:var(--glass-border)] bg-background shadow-[0_24px_70px_-20px_rgba(0,0,0,0.5)] ${
        minimized ? "inset-x-3 bottom-24 rounded-[34px] md:bottom-4 md:left-auto md:right-6 md:w-[360px]" : "inset-0 md:inset-auto md:bottom-4 md:right-6 md:top-4 md:w-[430px] md:rounded-[34px]"
      }`}
    >
      {children}
    </aside>
  );
}

/**
 * A listed app's own site in a frame. It is the site as anyone gets it: it
 * hasn't added ReeF, so ReeF's wallet isn't in it and nothing here can sign.
 * The frame is another site's page and can't read anything of ReeF's.
 */
function Site({ site, minimized, onName, children }: { site: FramedSite; minimized: boolean; onName: { label: string; run: () => void }; children: ReactNode }) {
  return (
    <>
      <AppBar
        app={site}
        host={new URL(site.url).host}
        onName={onName}
        note={minimized ? undefined : "Your ReeF wallet isn't connected to this app yet."}
        menu={
          minimized ? undefined : (
            <>
              <BarLink href={`/apps/app?id=${encodeURIComponent(site.id)}`}>Reviews</BarLink>
              <BarLink href={site.url} target="_blank" rel="noreferrer noopener">
                Open in browser
              </BarLink>
            </>
          )
        }
      >
        {children}
      </AppBar>
      {/* Kept mounted while minimised, so the app doesn't start again when it is brought back. */}
      <iframe
        key={site.url}
        src={site.url}
        title={site.name}
        referrerPolicy="origin"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
        className={minimized ? "hidden" : "min-h-0 w-full flex-1 border-0 bg-white"}
      />
    </>
  );
}
