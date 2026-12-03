"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/app-shell";
import { MiniAppHost } from "@/components/miniapp-host";
import { PageSkeleton } from "@/components/skeleton";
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

  return (
    <AppShell title={app.data?.name ?? "App"} subtitle={app.data?.developer ? `by ${app.data.developer}` : undefined} back="/apps" flush>
      {problem ? (
        <div className="px-6 py-5">
          <p className="text-sm text-ink-soft">{problem}</p>
          <Link href="/apps" className="mt-3 inline-block text-sm font-bold text-accent hover:underline">
            Back to Apps
          </Link>
        </div>
      ) : app.data ? (
        <MiniAppHost app={app.data} />
      ) : (
        <div className="px-6 py-5">
          <PageSkeleton />
        </div>
      )}
    </AppShell>
  );
}
