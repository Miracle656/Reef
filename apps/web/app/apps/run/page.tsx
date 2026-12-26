"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/app-shell";
import { GoLink, JobPage, JobStuck } from "@/components/job";
import { AppBar, BarBack } from "@/components/miniapp-bar";
import { MiniAppHost } from "@/components/miniapp-host";
import { Spinner } from "@/components/ui";
import { ManifestError, fetchMiniApp, miniAppOrigin } from "@/lib/miniapp";

/** One mini app, running: /apps/run?app=https://app.example.com */
export default function RunMiniAppPage() {
  // The address is in the link, which only the browser knows.
  const [origin, setOrigin] = useState<string | null | undefined>(undefined);
  const [bad, setBad] = useState<string | null>(null);
  useEffect(() => {
    try {
      const o = miniAppOrigin(new URLSearchParams(window.location.search).get("app") ?? "");
      // A page from ReeF's own address would share the wallet's browser storage: never frame one.
      if (o === window.location.origin) throw new ManifestError("ReeF can't open a mini app from its own web address.");
      setOrigin(o);
    } catch (e) {
      setOrigin(null);
      setBad(e instanceof ManifestError ? e.message : "That isn't an app ReeF can open.");
    }
  }, []);

  const app = useQuery({ queryKey: ["miniapp", origin], queryFn: () => fetchMiniApp(origin!), enabled: Boolean(origin), staleTime: 5 * 60_000, retry: 1 });
  const problem = bad ?? (app.error ? (app.error instanceof ManifestError ? app.error.message : "Couldn't open that app.") : null);

  if (problem) {
    return (
      <JobPage href="/apps">
        <JobStuck tone="plain" title="App" action={<GoLink href="/apps">Back to Apps</GoLink>}>
          {problem}
        </JobStuck>
      </JobPage>
    );
  }
  const back = <BarBack href="/apps" label="Back to Apps" />;
  return (
    <AppShell bare flush>
      {app.data ? (
        <MiniAppHost app={app.data} lead={back} />
      ) : (
        <div className="flex h-full flex-col">
          <AppBar app={null} host={origin ? new URL(origin).host : ""} lead={back} />
          <div className="grid flex-1 place-items-center">
            <Spinner className="h-8 w-8" />
          </div>
        </div>
      )}
    </AppShell>
  );
}
