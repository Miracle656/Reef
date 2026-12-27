/** What the "request a payment" and "pay a request" screens read, and the phone's note of what it has paid. */
import * as SecureStore from "expo-secure-store";
import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, fetchWithin, type activity } from "@umbra/core";
import { WALLET_API_URL } from "./config";

type Wire = Omit<activity.ActivityItem, "changes"> & { changes: { symbol: string; decimals: number; amount: string }[] };

/**
 * The newest payments in and out, from the web wallet's /api/activity. `everyMs`
 * is how often to look again: quick while a till is waiting to learn who just
 * paid, slow otherwise.
 */
export function useNewestActivity(address: string | null, everyMs = 45_000) {
  return useQuery({
    queryKey: ["wallet-activity-newest", address],
    enabled: Boolean(address),
    staleTime: 3_000,
    refetchInterval: everyMs,
    queryFn: async (): Promise<{ items: activity.ActivityItem[]; more: boolean }> => {
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/activity?owner=${address}`);
      if (!res.ok) throw new Error("History can't be read right now.");
      const body = (await res.json()) as { items: Wire[]; older?: string | null };
      return { items: body.items.map((i) => ({ ...i, changes: i.changes.map((c) => ({ ...c, amount: BigInt(c.amount) })) })), more: Boolean(body.older) };
    },
  });
}

// ---- requests this phone has paid: so opening the same link again says so ----

const PAID_KEY = "reef.paid.requests";
const KEEP = 40;
type Paid = Record<string, { digest: string; at: number }>;

async function readPaid(): Promise<Paid> {
  try {
    const v = JSON.parse((await SecureStore.getItemAsync(PAID_KEY)) ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as Paid) : {};
  } catch {
    return {};
  }
}

/** Remember, on this phone, that a request was paid. */
export async function rememberPaid(query: string, digest: string): Promise<void> {
  const all = await readPaid();
  all[query] = { digest, at: Date.now() };
  const newest = Object.fromEntries(
    Object.entries(all)
      .sort(([, a], [, b]) => b.at - a.at)
      .slice(0, KEEP),
  );
  await SecureStore.setItemAsync(PAID_KEY, JSON.stringify(newest)).catch(() => undefined);
}

/** When this exact request was last paid from this phone, if it was. */
export async function paidBefore(query: string): Promise<{ digest: string; at: number } | null> {
  const v = (await readPaid())[query];
  return v && typeof v.digest === "string" && typeof v.at === "number" ? v : null;
}
