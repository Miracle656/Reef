import * as SecureStore from "expo-secure-store";
import { normalizeSuiAddress } from "@mysten/sui/utils";

/** The cash-out in progress, remembered, so opening the app again comes back to it (`activeOrder` on the web). */
const keyOf = (address: string) => `reef.cashout.active.${normalizeSuiAddress(address)}`;

export const activeCashout = {
  get(address: string): string | null {
    try {
      return SecureStore.getItem(keyOf(address));
    } catch {
      return null;
    }
  },
  set(address: string, orderId: string | null) {
    const key = keyOf(address);
    // Nothing to remember it in: the order is still safe on the server.
    void (orderId ? SecureStore.setItemAsync(key, orderId) : SecureStore.deleteItemAsync(key)).catch(() => undefined);
  },
};
