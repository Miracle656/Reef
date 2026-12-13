/**
 * Cash-out receipts this phone has seen, by wallet. They let Activity name who
 * was paid, and a receipt open, without asking the passkey again. A copy only:
 * the server's order is the truth. Signing out forgets them.
 *
 * Kept in a file in the app's private folder (a receipt list is too big for the
 * secure store), the same way lib/messaging/kv.ts keeps its cache.
 */
import { useMemo, useSyncExternalStore } from "react";
import { File, Paths } from "expo-file-system";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { cashout } from "@umbra/core";

type ByOwner = Record<string, cashout.KeptReceipts>;

let file: File | null = null;
try {
  file = new File(Paths.document, "reef-receipts.json");
} catch {
  file = null;
}

function read(): ByOwner {
  try {
    if (file?.exists) return JSON.parse(file.textSync()) as ByOwner;
  } catch {
    /* damaged: start again, the server still has the orders */
  }
  return {};
}

let all: ByOwner = read();
const listeners = new Set<() => void>();

function write(next: ByOwner) {
  all = next;
  if (file) {
    try {
      if (!file.exists) file.create();
      file.write(JSON.stringify(all));
    } catch {
      /* kept until the app closes */
    }
  }
  listeners.forEach((l) => l());
}

export function saveReceipts(owner: string, orders: readonly cashout.CashoutOrderView[]) {
  const who = normalizeSuiAddress(owner);
  write({ ...all, [who]: cashout.keepReceipts(all[who] ?? {}, orders) });
}

export function forgetReceipts() {
  write({});
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const NONE: cashout.KeptReceipts = {};

/** This wallet's kept receipts, updated as new ones arrive. */
export function useKeptReceipts(owner: string | null): cashout.KeptReceipts {
  const who = useMemo(() => (owner ? normalizeSuiAddress(owner) : null), [owner]);
  return useSyncExternalStore(subscribe, () => (who ? (all[who] ?? NONE) : NONE));
}
