"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { JobPage, JobSkeleton } from "@/components/job";
import { ActivityHistory } from "@/components/wallet-activity";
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

  return (
    <JobPage>
      {!mounted || !walletConfig || !address ? <JobSkeleton tone="activity" title="Activity" /> : <ActivityHistory address={address} config={walletConfig} hidden={hidden} />}
    </JobPage>
  );
}
