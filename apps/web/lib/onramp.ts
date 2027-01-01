"use client";

/**
 * Client side of "Add money": talks to ReeF's own `/api/onramp`, never to the
 * payment partner. The wallet signs one message to confirm who it is, and that
 * confirmation goes with every request for the next half hour.
 */
import { useCallback } from "react";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, PAYOUT_MS, fetchWithin, onramp } from "@umbra/core";
import { SIGN_IN, WALLET_NETWORK } from "./config";
import { useWalletSignMessage } from "./wallet";

export type OnrampInfo =
  | { available: false; reason?: string }
  | {
      available: true;
      /** "mock" = rehearsal: made-up bank details, no money moves */
      mode: "live" | "mock";
      network: string;
      minCents: string;
      maxCents: string;
      /** naira per dollar right now (an estimate; the order locks its own) */
      rate: number | null;
      /** who to ask whether an email is somebody's (lib/google-trip.ts); null where there is nobody to ask */
      google: string | null;
    };

export function useOnrampInfo(address: string | null) {
  return useQuery({
    queryKey: ["onramp-info", address],
    enabled: Boolean(WALLET_NETWORK && address),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
    queryFn: async (): Promise<OnrampInfo> => {
      const res = await fetchWithin(ANSWER_MS, `/api/onramp?owner=${encodeURIComponent(normalizeSuiAddress(address!))}`, { cache: "no-store" });
      // A hiccup isn't a "no": what was read before stays, and so does a screen somebody is half-way through.
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as OnrampInfo;
    },
  });
}

export class OnrampApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "OnrampApiError";
  }
}

/** A confirmation is needed and this isn't the moment to ask: the call came from a timer, and a passkey prompt needs a tap. */
export class OnrampLockedError extends Error {
  constructor() {
    super("Confirm it's you to carry on.");
    this.name = "OnrampLockedError";
  }
}

type Draft<T> = T extends unknown ? Omit<T, "owner" | "timestamp"> : never;
export type OnrampDraft = Draft<onramp.OnrampMessage>;
type ResponseFor<A extends onramp.OnrampMessage["action"]> = Extract<onramp.OnrampResponse, { action: A }>;

const SESSION_USE_MS = onramp.ONRAMP_SESSION_MS - 2 * 60_000;
/** Memory only: a reload asks again. `signing` lets requests that start together share one prompt. */
const sessions = new Map<string, onramp.OnrampSession>();
const signing = new Map<string, Promise<onramp.OnrampSession>>();

export function forgetOnrampSessions() {
  sessions.clear();
}

/** `call(address, draft)` sends one request. Pass `{ quiet: true }` from anything that isn't a tap. */
export function useOnrampApi() {
  const sign = useWalletSignMessage();
  return useCallback(
    async <D extends OnrampDraft>(address: string, draft: D, opts: { quiet?: boolean } = {}): Promise<ResponseFor<D["action"]>> => {
      const owner = normalizeSuiAddress(address);
      let session = sessions.get(owner);
      if (session && Date.now() - session.issuedAt > SESSION_USE_MS) session = undefined;
      if (!session) {
        if (opts.quiet && SIGN_IN === "passkey") throw new OnrampLockedError();
        let pending = signing.get(owner);
        if (!pending) {
          const issuedAt = Date.now();
          pending = sign(onramp.canonicalOnrampSessionBytes(WALLET_NETWORK ?? "", owner, issuedAt))
            .then((signature) => {
              const made = { issuedAt, signature };
              sessions.set(owner, made);
              return made;
            })
            .finally(() => signing.delete(owner));
          signing.set(owner, pending);
        }
        session = await pending;
      }
      const res = await fetchWithin(PAYOUT_MS, "/api/onramp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: { ...draft, owner, timestamp: Date.now() }, session }),
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
      if (!res.ok || !json) {
        if (res.status === 401) sessions.delete(owner);
        throw new OnrampApiError(json?.error ?? "Adding money isn't answering. Try again in a minute.", json?.code ?? "provider", res.status);
      }
      return json as ResponseFor<D["action"]>;
    },
    [sign],
  );
}

/** Remember the order in progress, so a reload comes back to its bank details. */
const activeKey = (address: string) => `reef:onramp:active:${normalizeSuiAddress(address)}`;
export const activeOnrampOrder = {
  get(address: string): string | null {
    try {
      return localStorage.getItem(activeKey(address));
    } catch {
      return null;
    }
  },
  set(address: string, orderId: string | null) {
    try {
      if (orderId) localStorage.setItem(activeKey(address), orderId);
      else localStorage.removeItem(activeKey(address));
    } catch {
      /* storage blocked: the order is still safe on the server */
    }
  },
};
