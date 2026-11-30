"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSignedInAddress } from "@/lib/account";
import { Landing } from "@/components/landing";

/**
 * The front door. Signed out, it is the way in (a passkey). Signed in, the
 * wallet is home; the feed is the tab beside it (/feed).
 */
export default function HomePage() {
  const signedIn = useSignedInAddress();
  const router = useRouter();
  useEffect(() => {
    if (signedIn) router.replace("/wallet");
  }, [signedIn, router]);
  return signedIn ? null : <Landing />;
}
