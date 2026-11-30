"use client";

import { useQuery } from "@tanstack/react-query";
import { BUILD_ID } from "./build";

/** The newest build the server has, to compare with the one this page was loaded from. */
export function useWebUpdate() {
  const query = useQuery({
    queryKey: ["web-version"],
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const res = await fetch("/api/version", { cache: "no-store" });
      if (!res.ok) throw new Error(`version ${res.status}`);
      return (await res.json()) as { build?: string; builtAt?: string };
    },
  });
  const newest = query.data?.build;
  // "dev" is a local run: there is nothing to compare.
  return { ...query, update: Boolean(newest && newest !== "dev" && BUILD_ID !== "dev" && newest !== BUILD_ID) };
}
