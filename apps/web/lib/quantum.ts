"use client";

/**
 * The wallet's quantum-safe key, on this browser (the rules are `passkey` in
 * @umbra/core, packages/core/src/passkey/quantum.ts).
 *
 * Whether it is on is a fact on the chain: the wallet's alias list. This
 * browser only remembers which hybrid address its passkey makes, learned from
 * one prompt. That is public, and it is what tells "the hybrid is listed"
 * apart from "some other key is listed".
 */
import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ClientWithCoreApi } from "@mysten/sui/client";
import { passkey, readAliasState, type AliasState } from "@umbra/core";
import { QuantumReefPasskeyProvider } from "./passkey";

const KEY = (address: string) => `reef:wallet:quantum:${address}`;
const listeners = new Set<() => void>();
const memory = new Map<string, string>();
const parsed = new Map<string, { raw: string | null; info: passkey.QuantumKeyInfo | null }>();

function read(address: string): passkey.QuantumKeyInfo | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(KEY(address));
  } catch {
    raw = memory.get(address) ?? null;
  }
  const hit = parsed.get(address);
  if (hit && hit.raw === raw) return hit.info;
  let info: passkey.QuantumKeyInfo | null = null;
  try {
    const v = raw ? (JSON.parse(raw) as Partial<passkey.QuantumKeyInfo>) : null;
    if (v && typeof v.hybridAddress === "string" && typeof v.quantumPublicKey === "string") info = { hybridAddress: v.hybridAddress, quantumPublicKey: v.quantumPublicKey };
  } catch {
    /* unreadable: as if never asked */
  }
  parsed.set(address, { raw, info });
  return info;
}

export const quantumKeys = {
  read,
  remember(address: string, info: passkey.QuantumKeyInfo) {
    const raw = JSON.stringify(info);
    memory.set(address, raw);
    try {
      window.localStorage.setItem(KEY(address), raw);
    } catch {
      /* kept for this tab only */
    }
    for (const notify of listeners) notify();
  },
};

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

/** What this browser knows of the wallet's quantum-safe key, or null when its passkey was never asked here. */
export function useQuantumKey(address: string | null): passkey.QuantumKeyInfo | null {
  return useSyncExternalStore(
    subscribe,
    () => (address ? read(address) : null),
    () => null,
  );
}

export const aliasListKey = (address: string | null) => ["wallet-alias-list", address] as const;

/** The wallet's alias list, read from the chain and kept fresh. */
export function useAliasList(client: ClientWithCoreApi | null, address: string | null) {
  return useQuery<AliasState>({
    queryKey: aliasListKey(address),
    enabled: Boolean(client && address),
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: () => readAliasState(client!, address!),
  });
}

/** Whether the wallet signs with its quantum-safe key. "off" until the chain has answered. */
export function useQuantumStatus(client: ClientWithCoreApi | null, address: string | null) {
  const list = useAliasList(client, address);
  const key = useQuantumKey(address);
  const status: passkey.QuantumStatus = list.data ? passkey.quantumStatus(list.data, key?.hybridAddress ?? null) : "off";
  return { status, list: list.data ?? null, key, loading: list.isLoading, refetch: list.refetch };
}

/** The WebAuthn side that also asks the passkey for its secret. */
export function quantumPasskeyProvider(): QuantumReefPasskeyProvider {
  return new QuantumReefPasskeyProvider("ReeF wallet");
}
