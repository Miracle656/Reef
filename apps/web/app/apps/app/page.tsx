"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, apps, fetchWithin } from "@umbra/core";
import { AppReviews, RatingChip } from "@/components/app-reviews";
import { Big, Fact, Glyph, GoLink, Job, JobPage, JobSkeleton, JobStuck, Notice } from "@/components/job";
import { MiniAppIcon } from "@/components/miniapp-grid";
import { Sign } from "@/components/shopfront";
import { Button } from "@/components/ui";
import { KIND, lineOf, pageTint } from "@/lib/app-looks";
import { useAppRatings, useDirectory } from "@/lib/apps";
import { fetchMiniApp } from "@/lib/miniapp";
import { noteVisit, openMiniApp, openSite } from "@/lib/miniapp-panel";
import { TONE } from "@/lib/tones";

/** An app's web address, at the size of a sentence: the way out to it. */
const Out = ({ href, solid, onClick, children }: { href: string; solid: boolean; onClick: () => void; children: ReactNode }) => (
  <a href={href} onClick={onClick} target="_blank" rel="noreferrer noopener" className={`inline-flex h-14 items-center justify-center gap-2.5 rounded-full px-7 text-base font-bold transition-transform active:scale-[0.97] ${solid ? "bg-ink text-on-ink" : "bg-black/10"}`}>
    {children}
    <Glyph d="M8 16 16 8M9 8h7v7" className="h-[18px] w-[18px]" />
  </a>
);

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
  const rating = useAppRatings().get(id ?? "");
  const mini = useQuery({ queryKey: ["miniapp", origin], queryFn: () => fetchMiniApp(origin!), enabled: Boolean(origin), staleTime: 5 * 60_000, retry: 1 });
  // A listed app that isn't a mini app can still open here if its site allows a frame.
  const frame = useQuery({
    queryKey: ["apps", "frame", id],
    queryFn: async () => ((await (await fetchWithin(ANSWER_MS, `/api/apps/frame?id=${encodeURIComponent(id!)}`)).json()) as { frame?: string | null }).frame ?? null,
    enabled: Boolean(id && !origin),
    staleTime: 30 * 60_000,
    retry: 0,
  });

  const m = origin ? mini.data : undefined;
  const d = origin ? undefined : directory.data?.find((a) => a.id === id);
  const loading = id === undefined || (origin ? mini.isLoading : directory.isLoading);

  if (loading) {
    return (
      <JobPage href="/apps">
        <JobSkeleton tone="plain" title="App" />
      </JobPage>
    );
  }
  if (!id || (!m && !d)) {
    const failed = origin ? mini.isError : directory.isError;
    return (
      <JobPage href="/apps">
        <JobStuck tone="plain" title="App" onRetry={id && failed ? () => void (origin ? mini.refetch() : directory.refetch()) : undefined} action={<GoLink href="/apps" quiet={Boolean(id && failed)}>Back to Apps</GoLink>}>
          {!id ? "That isn't an app ReeF knows." : "This app can't be found right now."}
        </JobStuck>
      </JobPage>
    );
  }

  const app = m ?? d!;
  const host = new URL(m ? m.origin : d!.url).host;
  const held = d ? apps.formatTvl(d.tvlUsd) : "";
  const about = app.description.trim();

  return (
    <JobPage href="/apps">
      <Job
        tone={d ? pageTint(d) : TONE.home}
        title={app.name}
        kicker={d ? <Link href={`/apps#${encodeURIComponent(d.category)}`}>{KIND[d.category].name}</Link> : "Mini app"}
        right={<RatingChip rating={rating} />}
        step="app"
        top={
          <>
            <div className="@container">
              <span className="block w-[46cqw] max-w-[250px] drop-shadow-[0_18px_30px_rgba(0,0,0,0.22)]">
                <MiniAppIcon app={app} size="fill" />
              </span>
            </div>
            <div aria-hidden className="mt-5">
              <Sign text={app.name} tall={62} max={210} />
            </div>
            <p className="mt-3 max-w-[560px] text-[19px] font-bold leading-[1.15] tracking-[-0.015em] [text-wrap:balance] md:text-[26px] md:font-black md:tracking-[-0.03em]">{d ? lineOf(d) : about || "Opens inside ReeF, with your wallet ready."}</p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              {m ? (
                <Button size="lg" onClick={() => openMiniApp(m.origin)}>
                  Open
                </Button>
              ) : (
                <>
                  {frame.data ? (
                    <Button
                      size="lg"
                      onClick={() => {
                        noteVisit(id);
                        openSite({ id, name: app.name, iconUrl: app.iconUrl, url: frame.data! });
                      }}
                    >
                      Open here
                    </Button>
                  ) : null}
                  <Out href={d!.url} solid={!frame.data} onClick={() => noteVisit(id)}>
                    Open site
                  </Out>
                </>
              )}
            </div>
          </>
        }
      >
        {held ? (
          <div className="mb-2">
            <p className="text-[16px] font-bold">Held on Sui</p>
            <Big text={held} max={132} />
          </div>
        ) : null}
        <dl>
          <Fact label="Web address">
            <span className="[overflow-wrap:anywhere]">{host}</span>
          </Fact>
          {m?.developer ? <Fact label="Made by">{m.developer}</Fact> : null}
          <Fact label="Opens">{m ? "Inside ReeF, with your wallet" : frame.isLoading ? "…" : frame.data ? "Beside ReeF, or in its own tab" : "In its own tab"}</Fact>
          {m ? <Fact label="Network">{m.networks.includes("mainnet") ? "Sui" : "Sui testnet, test money"}</Fact> : null}
        </dl>
        {about && d ? (
          <div className="mt-5">
            <h2 className="text-[18px] font-black tracking-[-0.02em]">What it is</h2>
            <p className="mt-1.5 text-[17px] leading-snug text-ink-soft [overflow-wrap:anywhere]">{about}</p>
            <p className="mt-1.5 text-[14px] text-ink-soft">{held ? "These words and the dollar figure come" : "These words come"} from DefiLlama.</p>
          </div>
        ) : null}
        <div className="mt-5">
          <Notice>
            {d ? "ReeF lists this app but didn't make it and hasn't checked it." : "ReeF didn't make this app and hasn't checked it."}{" "}
            <span className="font-medium">
              {d
                ? frame.data
                  ? `"Open here" shows ${host} in a window beside ReeF, without your ReeF wallet: this app hasn't added ReeF yet.`
                  : frame.isLoading
                    ? ""
                    : `${host} doesn't allow being shown inside another site, so it opens in a new tab.`
                : "It can't move anything: every transaction needs your approval."}
            </span>
          </Notice>
        </div>
        <section className="mt-9">
          <h2 className="mb-4 text-[28px] font-black leading-none tracking-[-0.03em]">Reviews</h2>
          <AppReviews app={id} />
        </section>
      </Job>
    </JobPage>
  );
}
