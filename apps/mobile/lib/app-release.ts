import { Platform } from "react-native";
import * as Application from "expo-application";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, fetchWithin } from "@umbra/core";
import { WALLET_API_URL } from "./config";

/** The newest app there is to install, as the web wallet lists it (`/api/app-release`). */
export interface AppRelease {
  version: string;
  /** Android's version code: one higher with every build */
  build: number;
  url: string;
  released: string;
  notes: string[];
}

/** Inside Expo Go the "installed app" is Expo Go itself, so its version says nothing about ReeF. */
const IN_EXPO_GO = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/** What is installed on this phone. */
export const installed = {
  version: IN_EXPO_GO ? (Constants.expoConfig?.version ?? "") : (Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? ""),
  /** null when it can't be known (a preview in Expo Go) */
  build: IN_EXPO_GO ? null : Number.parseInt(Application.nativeBuildVersion ?? "", 10) || null,
  preview: IN_EXPO_GO,
};

function readRelease(body: unknown): AppRelease | null {
  const r = (body as Record<string, unknown> | null)?.[Platform.OS] as Partial<AppRelease> | undefined;
  if (!r || typeof r.version !== "string" || typeof r.build !== "number" || !Number.isInteger(r.build) || typeof r.url !== "string") return null;
  // The download is opened in the browser: only ever a plain https link.
  if (!/^https:\/\/[^\s]+$/.test(r.url)) return null;
  return {
    version: r.version,
    build: r.build,
    url: r.url,
    released: typeof r.released === "string" ? r.released : "",
    notes: Array.isArray(r.notes) ? r.notes.filter((n): n is string => typeof n === "string").slice(0, 8) : [],
  };
}

/**
 * The newest release for this phone, and whether it is newer than what is
 * installed. Asked when a screen that shows it opens, and at most every ten
 * minutes after that.
 */
export function useAppRelease() {
  const query = useQuery({
    queryKey: ["app-release"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/app-release`, { headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(`release ${res.status}`);
      return readRelease(await res.json());
    },
  });
  const latest = query.data ?? null;
  const update = latest && installed.build !== null && latest.build > installed.build ? latest : null;
  return { ...query, latest, update };
}
