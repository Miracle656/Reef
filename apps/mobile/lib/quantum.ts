/**
 * The wallet's quantum-safe key, on this phone (the rules are `passkey` in
 * @umbra/core, packages/core/src/passkey/quantum.ts).
 *
 * Whether it is on is a fact on the chain: the wallet's list of keys (its
 * address aliases). This phone only remembers which two-key signer its passkey
 * makes. That is public, and it is what tells "our signer is listed" apart
 * from "some other key is listed".
 */
import { useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";
import { useQuery } from "@tanstack/react-query";
import { passkey, readAliasState, type AliasState } from "@umbra/core";
import { passkeyMessage, quantumPasskeyProvider, walletPasskeyProvider } from "./passkey";
import { walletClient } from "./wallet-client";

const KEY = (address: string) => `reef.wallet.quantum.${address}`;
const known = new Map<string, passkey.QuantumKeyInfo | null>();
const listeners = new Set<() => void>();
const loading = new Set<string>();

function load(address: string) {
  if (known.has(address) || loading.has(address)) return;
  loading.add(address);
  void SecureStore.getItemAsync(KEY(address))
    .then((raw) => {
      let info: passkey.QuantumKeyInfo | null = null;
      try {
        const v = raw ? (JSON.parse(raw) as Partial<passkey.QuantumKeyInfo>) : null;
        if (v && typeof v.hybridAddress === "string" && typeof v.quantumPublicKey === "string") info = { hybridAddress: v.hybridAddress, quantumPublicKey: v.quantumPublicKey };
      } catch {
        /* unreadable: as if never asked */
      }
      // a prompt may have answered while this was read
      if (!known.get(address)) known.set(address, info);
    })
    .catch(() => known.set(address, known.get(address) ?? null))
    .finally(() => {
      loading.delete(address);
      listeners.forEach((l) => l());
    });
}

export const quantumKeys = {
  read(address: string): passkey.QuantumKeyInfo | null {
    load(address);
    return known.get(address) ?? null;
  },
  remember(address: string, info: passkey.QuantumKeyInfo) {
    const before = known.get(address);
    if (before && before.hybridAddress === info.hybridAddress) return;
    known.set(address, info);
    void SecureStore.setItemAsync(KEY(address), JSON.stringify(info)).catch(() => undefined);
    listeners.forEach((l) => l());
  },
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** What this phone knows of the wallet's quantum-safe key, or null when its passkey was never asked here. */
export function useQuantumKey(address: string | null): passkey.QuantumKeyInfo | null {
  return useSyncExternalStore(subscribe, () => (address ? quantumKeys.read(address) : null));
}

// ---- the wallet's list of keys ---------------------------------------------

const LIST_FRESH_MS = 20_000;
const lists = new Map<string, { at: number; list: AliasState }>();

/**
 * The wallet's list of keys, read from the chain (or a copy under 20 seconds
 * old). When the chain can't be reached, the last copy this run saw; null when
 * there is none.
 */
export async function aliasListNow(address: string, fresh = false): Promise<AliasState | null> {
  const hit = lists.get(address);
  if (!fresh && hit && Date.now() - hit.at < LIST_FRESH_MS) return hit.list;
  if (!walletClient) return null;
  try {
    const list = await readAliasState(walletClient, address);
    lists.set(address, { at: Date.now(), list });
    return list;
  } catch {
    return hit?.list ?? null;
  }
}

export const aliasListKey = (address: string | null) => ["wallet-alias-list", address] as const;

export function useAliasList(address: string | null) {
  return useQuery<AliasState>({
    queryKey: aliasListKey(address),
    enabled: Boolean(walletClient && address),
    staleTime: LIST_FRESH_MS,
    refetchInterval: 60_000,
    queryFn: async () => {
      const list = await readAliasState(walletClient!, address!);
      lists.set(address!, { at: Date.now(), list });
      return list;
    },
  });
}

/** Whether the wallet signs with its quantum-safe key. "off" until the chain has answered. */
export function useQuantumStatus(address: string | null) {
  const list = useAliasList(address);
  const key = useQuantumKey(address);
  const status: passkey.QuantumStatus = list.data ? passkey.quantumStatus(list.data, key?.hybridAddress ?? null) : "off";
  return { status, list: list.data ?? null, key, loading: list.isLoading, refetch: list.refetch };
}

// ---- signing ---------------------------------------------------------------

/**
 * Sign transaction bytes for the wallet, the way its list of keys calls for:
 * with both keys when the two-key signer is listed, with the passkey alone
 * otherwise. One prompt either way. A wallet that never switched its list on
 * is asked nothing extra.
 *
 * Throws what the passkey prompt throws; turn it into a sentence with
 * `passkeyMessage`.
 */
export async function signWalletTransaction(owner: passkey.PasskeyWallet, bytes: Uint8Array): Promise<string> {
  const list = await aliasListNow(owner.address);
  if (!list?.enabled) return passkey.signTransactionWithPasskey(owner, walletPasskeyProvider(), bytes);
  const out = await passkey.signTransactionForWallet(owner, quantumPasskeyProvider(), bytes, list);
  if (out.key) quantumKeys.remember(owner.address, out.key);
  return out.signature;
}

/** Ask the passkey once whether it can make a second key, and remember which signer it makes. Moves nothing. */
export async function checkQuantumKey(owner: passkey.PasskeyWallet): Promise<passkey.QuantumKeyInfo> {
  try {
    const info = await passkey.learnQuantumKey(owner, quantumPasskeyProvider());
    quantumKeys.remember(owner.address, info);
    return info;
  } catch (e) {
    throw new Error(e instanceof passkey.PasskeyError ? e.message : passkeyMessage(e, "check"));
  }
}
