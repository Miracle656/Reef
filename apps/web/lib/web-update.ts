"use client";

import { useQuery } from "@tanstack/react-query";
import { isAnother, newestBuild } from "./build";

/** Whether ReeF was updated since this page was loaded, asked again whenever somebody comes back to the tab. */
export function useWebUpdate() {
  const query = useQuery({ queryKey: ["web-version"], staleTime: 60_000, refetchOnWindowFocus: true, queryFn: newestBuild });
  return { ...query, update: isAnother(query.data?.build) };
}
