"use client";

import { useSyncExternalStore } from "react";

/**
 * When somebody last looked at their notifications, on this device. What came
 * after that is new: the bell counts it, and the page puts it first.
 */
const key = (address: string) => `reef:notif-seen:${address}`;

/** Clocks differ a little. Further ahead than this, a time is wrong or made up, and doesn't count. */
const AHEAD_MS = 10 * 60_000;

// Also kept here: a browser that stores nothing would call everything new again on every page.
const looked = new Map<string, number>();
const watching = new Set<() => void>();
const subscribe = (told: () => void) => {
  watching.add(told);
  window.addEventListener("storage", told);
  return () => {
    watching.delete(told);
    window.removeEventListener("storage", told);
  };
};

export function readSeen(address: string | undefined): number {
  if (!address) return 0;
  let stored = 0;
  try {
    stored = Number(localStorage.getItem(key(address))) || 0;
  } catch {
    // nothing can be read here
  }
  const seen = Math.max(stored, looked.get(address) ?? 0);
  // A mark from a day when this device's clock was ahead would keep the bell quiet until that day comes.
  return seen > Date.now() + AHEAD_MS ? 0 : seen;
}

/** They have these in front of them now. The mark is the newest one's own time, not this device's: one that was on its way when the page was opened is still new after. */
export function markSeen(address: string, shown: readonly { createdAtMs: number }[]) {
  const now = Date.now();
  const at = Math.max(0, ...shown.map((n) => n.createdAtMs).filter((t) => t < now + AHEAD_MS));
  if (at <= readSeen(address)) return;
  looked.set(address, at);
  try {
    localStorage.setItem(key(address), String(at));
  } catch {
    // kept until the page is closed, then
  }
  watching.forEach((told) => told());
}

export const isNew = (n: { createdAtMs: number }, seen: number) => n.createdAtMs > seen && n.createdAtMs < Date.now() + AHEAD_MS;

export const useSeen = (address: string | undefined) =>
  useSyncExternalStore(
    subscribe,
    () => readSeen(address),
    () => 0,
  );
