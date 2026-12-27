import { useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";

/**
 * When somebody last looked at their notifications, on this phone. What came
 * after that is new: the bell counts it, and the page puts it first. The same
 * as the web's (apps/web/lib/notif-seen.ts).
 */
const key = (address: string) => `reef.notif-seen.${address}`;

/** Clocks differ a little. Further ahead than this, a time is wrong or made up, and doesn't count. */
const AHEAD_MS = 10 * 60_000;

const looked = new Map<string, number>();
const watching = new Set<() => void>();
const subscribe = (told: () => void) => {
  watching.add(told);
  return () => void watching.delete(told);
};

export function readSeen(address: string | null | undefined): number {
  if (!address) return 0;
  let at = looked.get(address);
  if (at === undefined) {
    try {
      // Read at once, and only the first time, so nothing is called new for a moment and then isn't.
      at = Number(SecureStore.getItem(key(address))) || 0;
    } catch {
      at = 0;
    }
    looked.set(address, at);
  }
  // A mark from a day when this phone's clock was ahead would keep the bell quiet until that day comes.
  return at > Date.now() + AHEAD_MS ? 0 : at;
}

/** They have these in front of them now. The mark is the newest one's own time, not this phone's: one that was on its way when the page was opened is still new after. */
export function markSeen(address: string, shown: readonly { createdAtMs: number }[]) {
  const now = Date.now();
  const at = Math.max(0, ...shown.map((n) => n.createdAtMs).filter((t) => t < now + AHEAD_MS));
  if (at <= readSeen(address)) return;
  looked.set(address, at);
  void SecureStore.setItemAsync(key(address), String(at)).catch(() => undefined);
  watching.forEach((told) => told());
}

export const isNew = (n: { createdAtMs: number }, seen: number) => n.createdAtMs > seen && n.createdAtMs < Date.now() + AHEAD_MS;

export const useSeen = (address: string | null | undefined) => useSyncExternalStore(subscribe, () => readSeen(address));
