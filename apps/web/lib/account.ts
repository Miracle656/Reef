"use client";

import { useMemo } from "react";
import { usePasskeyWallet } from "./passkey-wallet";

/**
 * Who is signed in. The account is a passkey, and it is the same account for
 * the wallet and for the feed: a passkey gives one address on every network.
 */
export function useSocialAccount(): { address: string } | null {
  const wallet = usePasskeyWallet();
  return useMemo(() => (wallet ? { address: wallet.address } : null), [wallet]);
}

/** The signed-in address, or null. */
export function useSignedInAddress(): string | null {
  return usePasskeyWallet()?.address ?? null;
}
