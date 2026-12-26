"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apps } from "@umbra/core";
import { AppShell } from "@/components/app-shell";
import { AppReviews } from "@/components/app-reviews";
import { MiniAppIcon } from "@/components/miniapp-grid";
import { PageSkeleton } from "@/components/skeleton";
import { Button } from "@/components/ui";
import { useDirectory } from "@/lib/apps";
import { fetchMiniApp } from "@/lib/miniapp";
import { noteVisit, openMiniApp, openSite } from "@/lib/miniapp-panel";

const label = "font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint";
const card = "rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-5";

interface Shown {
  name: string;
  description: string;
  iconUrl: string | null;
  /** what sits under the name */
  facts: string[];
  /** a mini app opens inside ReeF; anything else opens its own site */
  open: { inside: string } | { site: string };
  iconFor: { name: string; iconUrl: string | null };
  host: string;
}

/** One app: what it is, a way to open it, and its reviews. /apps/app?id=llama:suilend */
export default function AppPage() {
  // The id is in the link, which only the browser knows.
  const [id, setId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("id") ?? "";
    setId(apps.AppIdSchema.safeParse(raw).success ? raw : null);
  }, []);

  const origin = id ? apps.originForAppId(id) : null;
  const directory = useDirectory();
  const mini = useQuery({ queryKey: ["miniapp", origin], queryFn: () => fetchMiniApp(origin!), enabled: Boolean(origin), staleTime: 5 * 60_000, retry: 1 });

  let shown: Shown | null = null;
  if (origin && mini.data) {
    const m = mini.data;
    shown = {
      name: m.name,
      description: m.description,
      iconUrl: m.iconUrl,
      facts: ["Mini app", ...(m.developer ? [`by ${m.developer}`] : [])],
      open: { inside: m.origin },
      iconFor: m,
      host: new URL(m.origin).host,
    };
  } else if (id && !origin) {
    const d = directory.data?.find((a) => a.id === id);
    if (d) {
      const tvl = apps.formatTvl(d.tvlUsd);
      shown = { name: d.name, description: d.description, iconUrl: d.iconUrl, facts: [d.category, ...(tvl ? [`${tvl} held on Sui`] : [])], open: { site: d.url }, iconFor: d, host: new URL(d.url).host };
    }
  }
  // A listed app that isn't a mini app can still open here if its site allows a frame.
  const frame = useQuery({
    queryKey: ["apps", "frame", id],
    queryFn: async () => ((await (await fetch(`/api/apps/frame?id=${encodeURIComponent(id!)}`)).json()) as { frame?: string | null }).frame ?? null,
    enabled: Boolean(id && !origin),
    staleTime: 30 * 60_000,
    retry: 0,
  });
  const loading = id === undefined || (origin ? mini.isLoading : directory.isLoading);

  return (
    <AppShell title={shown?.name ?? "App"} back="/apps" bare>
      <div className="max-w-3xl space-y-4 pb-4">
        {loading ? (
          <PageSkeleton />
        ) : !id || !shown ? (
          <div className={card}>
            <p className="text-sm text-ink-soft">{!id ? "That isn't an app ReeF knows." : "This app can't be found right now."}</p>
            <Link href="/apps" className="mt-3 inline-block text-sm font-bold text-accent hover:underline">
              Back to Apps
            </Link>
          </div>
        ) : (
          <>
            <section className={card}>
              <div className="flex items-start gap-4">
                <MiniAppIcon app={shown} size={72} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[24px] font-black leading-tight tracking-tight">{shown.name}</h2>
                  <p className="mt-0.5 text-[13px] text-ink-soft">{shown.facts.join(" · ")}</p>
                  <p className="mt-0.5 truncate font-mono text-[11.5px] text-ink-faint">{shown.host}</p>
                </div>
              </div>
              {shown.description ? <p className="mt-4 text-sm leading-relaxed text-ink-soft">{shown.description}</p> : null}
              <div className="mt-4">
                {"inside" in shown.open ? (
                  <Button size="lg" onClick={() => openMiniApp((shown!.open as { inside: string }).inside)}>
                    Open
                  </Button>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                    {frame.data ? (
                      <Button
                        size="lg"
                        onClick={() => {
                          noteVisit(id!);
                          openSite({ id: id!, name: shown!.name, iconUrl: shown!.iconFor.iconUrl, url: frame.data! });
                        }}
                      >
                        Open here
                      </Button>
                    ) : null}
                    <a href={shown.open.site} onClick={() => noteVisit(id!)} target="_blank" rel="noreferrer noopener" className={`inline-flex h-14 items-center justify-center gap-2 rounded-full px-7 text-base font-semibold ${frame.data ? "border border-[color:var(--glass-border)] text-ink" : "bg-ink text-background"}`}>
                      Open site
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M8 16 16 8M9 8h7v7" />
                      </svg>
                    </a>
                    </div>
                    <p className="mt-2.5 text-[12px] leading-relaxed text-ink-faint">
                      {frame.data
                        ? `"Open here" shows ${shown.host} in a panel beside ReeF, without your ReeF wallet: this app hasn't added ReeF yet. `
                        : frame.isLoading
                          ? ""
                          : `${shown.host} doesn't allow being shown inside another site, so it opens in a new tab. `}
                      ReeF lists this app but didn&apos;t make it and hasn&apos;t checked it.
                    </p>
                  </>
                )}
              </div>
            </section>

            <section className={card}>
              <p className={`${label} mb-3`}>Reviews</p>
              <AppReviews app={id} />
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
