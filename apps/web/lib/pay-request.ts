"use client";

/** What the "request a payment" and "pay a request" screens read: the newest page of the wallet's history. */
import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, fetchWithin, type activity } from "@umbra/core";
import { WALLET_NETWORK } from "./config";

type Wire = Omit<activity.ActivityItem, "changes"> & { changes: { symbol: string; decimals: number; amount: string }[] };

/**
 * The newest payments in and out, from /api/activity. `everyMs` is how often to
 * look again: quick while a till is waiting to learn who just paid, slow otherwise.
 */
export function useNewestActivity(address: string | null, everyMs = 45_000) {
  return useQuery({
    queryKey: ["wallet-activity-newest", WALLET_NETWORK, address],
    enabled: Boolean(address),
    staleTime: 3_000,
    refetchInterval: everyMs,
    queryFn: async (): Promise<{ items: activity.ActivityItem[]; more: boolean }> => {
      const res = await fetchWithin(ANSWER_MS, `/api/activity?owner=${address}`);
      if (!res.ok) throw new Error("History can't be read right now.");
      const body = (await res.json()) as { items: Wire[]; older?: string | null };
      return { items: body.items.map((i) => ({ ...i, changes: i.changes.map((c) => ({ ...c, amount: BigInt(c.amount) })) })), more: Boolean(body.older) };
    },
  });
}

const PAID_KEY = "reef:paid:";

/** Remember, on this device, that a request was paid, so opening the same link again says so. */
export function rememberPaid(query: string, digest: string) {
  try {
    localStorage.setItem(PAID_KEY + query, JSON.stringify({ digest, at: Date.now() }));
  } catch {
    /* no storage: the reminder is simply not there */
  }
}

/** When this exact request was last paid from this device, if it was. */
export function paidBefore(query: string): { digest: string; at: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(PAID_KEY + query) ?? "null") as { digest?: unknown; at?: unknown } | null;
    return v && typeof v.digest === "string" && typeof v.at === "number" ? { digest: v.digest, at: v.at } : null;
  } catch {
    return null;
  }
}
