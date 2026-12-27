import { useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";

/**
 * The eye on the wallet home. What it hides is hidden on every screen that
 * shows what is in the wallet, and the phone remembers it.
 */
const KEY = "reef.hide-amounts";
const listeners = new Set<() => void>();
let hidden = false;
try {
  // Read at once, so no amount shows for a moment first.
  hidden = SecureStore.getItem(KEY) === "1";
} catch {
  /* nothing kept: amounts just show */
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function toggleHidden() {
  hidden = !hidden;
  listeners.forEach((l) => l());
  void SecureStore.setItemAsync(KEY, hidden ? "1" : "0").catch(() => undefined);
}

export const useHidden = () => useSyncExternalStore(subscribe, () => hidden);

/** An amount in words, with its figures covered. */
export const mask = (text: string, on: boolean) => (on ? text.replace(/[\d,.]+/g, "••••") : text);
