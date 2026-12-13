"use client";

/**
 * Cash-out receipts this browser has seen, by wallet. They let Activity name
 * who was paid, and a receipt open, without asking the passkey again. A copy
 * only: the server's order is the truth. Signing out forgets them.
 */
import { useMemo, useSyncExternalStore } from "react";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { cashout } from "@umbra/core";

const PREFIX = "reef:cashout:receipts:";
const EVENT = "reef:receipts-change";
const keyOf = (owner: string) => `${PREFIX}${normalizeSuiAddress(owner)}`;

/** Held here too, so receipts still work where storage is blocked (private windows). */
const memory = new Map<string, string>();

function raw(owner: string): string {
  const key = keyOf(owner);
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? "";
  } catch {
    return memory.get(key) ?? "";
  }
}

function parse(text: string): cashout.KeptReceipts {
  try {
    const value = JSON.parse(text || "{}") as unknown;
    return value && typeof value === "object" ? (value as cashout.KeptReceipts) : {};
  } catch {
    return {};
  }
}

export function saveReceipts(owner: string, orders: readonly cashout.CashoutOrderView[]) {
  const text = JSON.stringify(cashout.keepReceipts(parse(raw(owner)), orders));
  memory.set(keyOf(owner), text);
  try {
    localStorage.setItem(keyOf(owner), text);
  } catch {
    /* kept for this visit only */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function forgetReceipts() {
  memory.clear();
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch {
    /* nothing was stored */
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** This wallet's kept receipts, updated as new ones arrive. */
export function useKeptReceipts(owner: string): cashout.KeptReceipts {
  const text = useSyncExternalStore(
    subscribe,
    () => raw(owner),
    () => "",
  );
  return useMemo(() => parse(text), [text]);
}
