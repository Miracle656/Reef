import * as SecureStore from "expo-secure-store";
import { useQuery } from "@tanstack/react-query";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { ANSWER_MS, PAYOUT_MS, fetchWithin, onramp, passkey } from "@umbra/core";
import { WALLET_API_URL, walletConfig } from "./config";
import { passkeyMessage, walletPasskeyProvider } from "./passkey";
import { NotSignedError } from "./wallet-actions";

/**
 * The phone's side of "Add money": talks to ReeF's own `/api/onramp`, never to
 * the payment partner. The wallet signs one message to confirm who it is, and
 * that confirmation goes with every request for the next half hour. The same
 * orders as on the web (apps/web/lib/onramp.ts).
 */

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
    };

export function useOnrampInfo(address: string | null) {
  return useQuery({
    queryKey: ["onramp-info", address],
    enabled: Boolean(address && walletConfig),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
    queryFn: async (): Promise<OnrampInfo> => {
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/onramp?owner=${encodeURIComponent(normalizeSuiAddress(address!))}`);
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

/** A confirmation is needed and this isn't the moment to ask: the call came from a timer, not a tap. */
export class OnrampLockedError extends Error {
  constructor() {
    super("Confirm it's you to carry on.");
    this.name = "OnrampLockedError";
  }
}

type Draft<T> = T extends unknown ? Omit<T, "owner" | "timestamp"> : never;
export type OnrampDraft = Draft<onramp.OnrampMessage>;
type ResponseFor<A extends onramp.OnrampMessage["action"]> = Extract<onramp.OnrampResponse, { action: A }>;

/** Use a confirmation for a little less time than the server allows it. */
const SESSION_USE_MS = onramp.ONRAMP_SESSION_MS - 2 * 60_000;
/** Memory only: restarting the app asks again. */
const sessions = new Map<string, onramp.OnrampSession>();

export function forgetOnrampSessions() {
  sessions.clear();
}

/** Send one request. Pass `{ quiet: true }` from anything that isn't a tap: it never prompts. */
export async function onrampCall<D extends OnrampDraft>(owner: passkey.PasskeyWallet | null, address: string, draft: D, opts: { quiet?: boolean } = {}): Promise<ResponseFor<D["action"]>> {
  const who = normalizeSuiAddress(address);
  let session = sessions.get(who);
  if (session && Date.now() - session.issuedAt > SESSION_USE_MS) session = undefined;
  if (!session) {
    if (opts.quiet) throw new OnrampLockedError();
    if (!owner || !walletConfig) throw new Error("Open your wallet with its passkey to add money.");
    const issuedAt = Date.now();
    let signature: string;
    try {
      signature = await passkey.signMessageWithPasskey(owner, walletPasskeyProvider(), onramp.canonicalOnrampSessionBytes(walletConfig.network, who, issuedAt));
    } catch (e) {
      throw new NotSignedError(passkeyMessage(e, "confirm"));
    }
    session = { issuedAt, signature };
    sessions.set(who, session);
  }
  let res: Response;
  try {
    res = await fetchWithin(PAYOUT_MS, `${WALLET_API_URL}/api/onramp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: { ...draft, owner: who, timestamp: Date.now() }, session }),
    });
  } catch {
    throw new OnrampApiError("Couldn't reach ReeF. Check your connection and try again.", "network", 0);
  }
  const json = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
  if (!res.ok || !json) {
    if (res.status === 401) sessions.delete(who);
    throw new OnrampApiError(json?.error ?? "Adding money isn't answering. Try again in a minute.", json?.code ?? "provider", res.status);
  }
  return json as ResponseFor<D["action"]>;
}

/** The order in progress, remembered, so opening the app again comes back to its bank details. */
const activeKey = (address: string) => `reef.onramp.active.${normalizeSuiAddress(address)}`;
export const activeOnrampOrder = {
  get(address: string): string | null {
    try {
      return SecureStore.getItem(activeKey(address));
    } catch {
      return null;
    }
  },
  set(address: string, orderId: string | null) {
    const key = activeKey(address);
    // Nothing to remember it in: the order is still safe on the server.
    void (orderId ? SecureStore.setItemAsync(key, orderId) : SecureStore.deleteItemAsync(key)).catch(() => undefined);
  },
};
