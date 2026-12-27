"use client";

/**
 * Apps: the directory of Sui apps and their reviews, for the screens. The
 * rules are `apps` in `@umbra/core`; the server half is `/api/apps/*`.
 */
import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ANSWER_MS, apps, fetchWithin } from "@umbra/core";
import { useWalletSignMessage } from "./wallet";

async function getJson<T>(url: string): Promise<T> {
  const res = await fetchWithin(ANSWER_MS, url, { cache: "no-store" });
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? "That can't be read right now.");
  return json;
}

/** The apps on Sui, biggest first. */
export function useDirectory() {
  return useQuery({
    queryKey: ["apps", "directory"],
    queryFn: async () => (await getJson<{ apps: apps.DirectoryApp[] }>("/api/apps/directory")).apps,
    staleTime: 30 * 60_000,
    retry: 1,
  });
}

/** The rating of every app that has reviews, by app id. */
export function useAppRatings() {
  const q = useQuery({
    queryKey: ["apps", "ratings"],
    queryFn: async () => (await getJson<{ ratings: apps.AppRating[] }>("/api/apps/reviews")).ratings,
    staleTime: 60_000,
    retry: 1,
  });
  return useMemo(() => new Map((q.data ?? []).map((r) => [r.app, r])), [q.data]);
}

export interface AppReviews {
  rating: apps.AppRating;
  reviews: apps.AppReview[];
  /** set when reviews are switched off on this server, with the reason */
  off?: string;
}

const reviewsKey = (app: string) => ["apps", "reviews", app];

export function useAppReviews(app: string | null) {
  return useQuery({
    queryKey: reviewsKey(app ?? ""),
    queryFn: () => getJson<AppReviews>(`/api/apps/reviews?app=${encodeURIComponent(app!)}`),
    enabled: Boolean(app),
    staleTime: 30_000,
    retry: 1,
  });
}

/**
 * Write, replace or remove the signed-in wallet's review of an app. The wallet
 * signs the review itself, so this is one passkey prompt and must be called
 * from a tap.
 */
export function useSubmitReview() {
  const sign = useWalletSignMessage();
  const queryClient = useQueryClient();
  return useCallback(
    async (owner: string, draft: { app: string; rating: number; text: string } | { app: string; remove: true }): Promise<AppReviews> => {
      const message = apps.ReviewMessageSchema.parse(
        "remove" in draft
          ? { action: "remove", app: draft.app, owner, timestamp: Date.now() }
          : { action: "review", app: draft.app, owner, rating: draft.rating, text: draft.text.trim(), timestamp: Date.now() },
      );
      const signature = await sign(apps.canonicalReviewBytes(message));
      const res = await fetchWithin(ANSWER_MS, "/api/apps/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, signature }),
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as (AppReviews & { error?: string }) | null;
      if (!res.ok || !json) throw new Error(json?.error ?? "The review couldn't be saved. Try again.");
      queryClient.setQueryData(reviewsKey(draft.app), json);
      void queryClient.invalidateQueries({ queryKey: ["apps", "ratings"] });
      return json;
    },
    [sign, queryClient],
  );
}
