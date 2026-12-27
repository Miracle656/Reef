import { useCallback, useMemo, useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ANSWER_MS, apps, fetchWithin, passkey } from "@umbra/core";
import { KIND } from "@umbra/ui/app-looks";
import { useAuth } from "./auth";
import { WALLET_API_URL } from "./config";
import { pageOrigin } from "./dapp-browser";
import { passkeyMessage, walletPasskeyProvider } from "./passkey";

/**
 * Other people's apps: the list of them and their reviews, read from ReeF's
 * server, and the ones this phone has opened. The phone's version of the web's
 * lib/apps.ts; the rules are `apps` in @umbra/core.
 */

export type App = apps.DirectoryApp;

/** ReeF's own site, the one address ReeF can answer for. */
export const OUR_SITE = "intodreef.xyz";

async function getJson<T>(path: string): Promise<T> {
  const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}${path}`);
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? "That can't be read right now.");
  return json;
}

/** The apps on Sui, biggest first. */
export function useDirectory() {
  return useQuery({ queryKey: ["apps", "directory"], queryFn: async () => (await getJson<{ apps: App[] }>("/api/apps/directory")).apps, staleTime: 30 * 60_000, retry: 1 });
}

export type Ratings = Map<string, apps.AppRating>;
/** The rating of every app that has reviews, by the app's id. */
export function useAppRatings(): Ratings {
  const q = useQuery({ queryKey: ["apps", "ratings"], queryFn: async () => (await getJson<{ ratings: apps.AppRating[] }>("/api/apps/reviews")).ratings, staleTime: 60_000, retry: 1 });
  return useMemo(() => new Map((q.data ?? []).map((r) => [r.app, r])), [q.data]);
}

/** What a mini app says about itself, in the small file at its own web address; ReeF's server has checked it. */
interface MiniApp {
  origin: string;
  name: string;
  description: string;
  homeUrl: string;
  iconUrl: string | null;
  networks: ("mainnet" | "testnet")[];
  developer: string | null;
}
/** The same for an app known by its web address (`web:<host>`). Most sites have no such file, and open all the same. */
export function useMiniApp(id: string | null) {
  const origin = pageOrigin(id ? apps.originForAppId(id) : null);
  return useQuery({ queryKey: ["miniapp", origin], queryFn: async () => (await getJson<{ app: MiniApp }>(`/api/miniapp/manifest?origin=${encodeURIComponent(origin!)}`)).app, enabled: Boolean(origin), staleTime: 5 * 60_000, retry: 0 });
}

// ---- reviews ------------------------------------------------------------------------

export interface AppReviews {
  rating: apps.AppRating;
  reviews: apps.AppReview[];
  /** set when reviews are switched off on the server, with the reason */
  off?: string;
}
const reviewsOf = (app: string) => ["apps", "reviews", app];

export function useAppReviews(app: string | null) {
  return useQuery({ queryKey: reviewsOf(app ?? ""), queryFn: () => getJson<AppReviews>(`/api/apps/reviews?app=${encodeURIComponent(app!)}`), enabled: Boolean(app), staleTime: 30_000, retry: 1 });
}

/** Write, change or remove (`null`) this wallet's review of an app. The wallet signs the review itself: one passkey prompt, so call it from a tap. */
export function useSubmitReview() {
  const { passkeyWallet } = useAuth();
  const queryClient = useQueryClient();
  return useCallback(
    async (app: string, review: { rating: number; text: string } | null): Promise<void> => {
      if (!passkeyWallet) throw new Error("Open your wallet first.");
      const owner = passkeyWallet.address;
      const message = apps.ReviewMessageSchema.parse(review ? { action: "review", app, owner, rating: review.rating, text: review.text.trim(), timestamp: Date.now() } : { action: "remove", app, owner, timestamp: Date.now() });
      let signature: string;
      try {
        signature = await passkey.signMessageWithPasskey(passkeyWallet, walletPasskeyProvider(), apps.canonicalReviewBytes(message));
      } catch (e) {
        throw new Error(passkeyMessage(e, "confirm"));
      }
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/apps/reviews`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, signature }) }).catch(() => null);
      const json = (await res?.json().catch(() => null)) as (AppReviews & { error?: string }) | null | undefined;
      if (!res?.ok || !json) throw new Error(json?.error ?? `The review couldn't be ${review ? "saved" : "removed"}. Check your connection, then try again.`);
      queryClient.setQueryData(reviewsOf(app), json);
      void queryClient.invalidateQueries({ queryKey: ["apps", "ratings"] });
    },
    [passkeyWallet, queryClient],
  );
}

// ---- which ones were opened (this phone only) -------------------------------------------

const VISITED = "reef.apps.visited";
const MOST = 12;
const listeners = new Set<() => void>();
let visited: string[] = [];
try {
  // Read at once, so the front page doesn't change under the person.
  const kept = JSON.parse(SecureStore.getItem(VISITED) ?? "[]") as unknown;
  if (Array.isArray(kept)) visited = kept.filter((id): id is string => apps.AppIdSchema.safeParse(id).success).slice(0, MOST);
} catch {
  /* nothing kept, or junk in it */
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Remember that an app was opened: `llama:<slug>` for a listed one, `web:<host>` for any other site. */
export function noteVisit(id: string) {
  if (!apps.AppIdSchema.safeParse(id).success) return;
  visited = [id, ...visited.filter((was) => was !== id)].slice(0, MOST);
  listeners.forEach((l) => l());
  void SecureStore.setItemAsync(VISITED, JSON.stringify(visited)).catch(() => undefined);
}
/** What was opened before, newest first. */
export const useVisited = () => useSyncExternalStore(subscribe, () => visited);

// ---- finding one ------------------------------------------------------------------------

const hostOf = (url: string) => new URL(url).host.replace(/^www\./, "");
/** What the app holds: "$91M on Sui". Nothing when that isn't known. */
export const heldBy = (app: App) => {
  const held = apps.formatTvl(app.tvlUsd);
  return held && `${held} on Sui`;
};
/** Its name without the word for what kind of thing it is, for where there is little room. */
export const shortName = (app: App) => app.name.replace(/ (Lending|Protocol|LST|CLMM|Sui Lending|Protocol V2)$/, "");

/**
 * The listed app whose site this is: the page is on the web address in its
 * listing, or on one under it (cetus.zone, app.cetus.zone). Only the address
 * counts. What a page or a link says it is called is never asked. Several apps
 * can share an address: `id` is the one that was opened, when it is among them.
 */
export function listedAt(list: App[] | undefined, origin: string | null, id?: string): App | null {
  if (!list || !origin) return null;
  const host = hostOf(origin);
  const there = list.filter((a) => host === hostOf(a.url) || host.endsWith(`.${hostOf(a.url)}`));
  return there.find((a) => a.id === id) ?? there.sort((a, b) => hostOf(b.url).length - hostOf(a.url).length)[0] ?? null;
}

/** Words people type for each kind of app, beyond its name (the web's app/apps/page.tsx). */
const ALSO: Partial<Record<apps.AppCategory, string>> = {
  Trading: "swap exchange dex buy sell",
  Lending: "borrow loan lend interest",
  Staking: "stake sui",
  Yield: "earn vault savings interest",
  Derivatives: "perps futures leverage long short",
  Stablecoins: "dollar usd stable",
  Bridge: "move transfer ethereum solana",
  Games: "play bet game",
  RWA: "funds stocks",
};

/** What was typed, looked for in the list: its name first, then what it is for, its address and its description. Before anything is typed, the biggest. */
export function findApps(list: App[], typed: string): App[] {
  const q = typed.trim().toLowerCase();
  if (!q) return list.slice(0, 8);
  const site = q.replace(/^https?:\/\//, "").replace(/^www\./, "");
  const score = (a: App) => {
    const name = a.name.toLowerCase();
    if (name.startsWith(q)) return 4;
    if (`${a.category} ${KIND[a.category].name} ${ALSO[a.category] ?? ""}`.toLowerCase().includes(q)) return 3;
    if (name.includes(q) || (site && hostOf(a.url).includes(site))) return 2;
    return a.description.toLowerCase().includes(q) ? 1 : 0;
  };
  return list
    .map((a) => ({ a, s: score(a) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || y.a.tvlUsd - x.a.tvlUsd)
    .map((x) => x.a);
}
