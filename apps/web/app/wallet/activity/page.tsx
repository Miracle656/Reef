"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Spinner } from "@/components/ui";
import { WalletActivity } from "@/components/wallet-activity";
import { walletConfig } from "@/lib/config";
import { useWalletOwner } from "@/lib/wallet";

const HIDE_KEY = "reef:wallet:hide-balance";

/** Everything that has happened in the wallet, newest first, with older pages on request. */
export default function ActivityPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    setMounted(true);
    try {
      // the home screen's "hide amounts" choice holds here too
      setHidden(localStorage.getItem(HIDE_KEY) === "1");
    } catch {
      /* private window: amounts just show */
    }
  }, []);
  const { address } = useWalletOwner();

  // Nobody signed in: the wallet home deals with that.
  useEffect(() => {
    if (mounted && (!walletConfig || !address)) router.replace("/wallet");
  }, [mounted, address, router]);

  if (!mounted || !walletConfig || !address) {
    return (
      <AppShell bare>
        <div className="flex items-center gap-2 text-sm text-ink-faint">
          <Spinner /> Loading…
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-4 pb-4">
        <div className="relative flex h-11 items-center justify-center">
          <Link href="/wallet" aria-label="Back to wallet" className="absolute left-0 grid h-11 w-11 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
          </Link>
          <h1 className="text-[17px] font-bold">Activity</h1>
        </div>
        <WalletActivity address={address} config={walletConfig} hidden={hidden} />
      </div>
    </AppShell>
  );
}
