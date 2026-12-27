import { useQuery } from "@tanstack/react-query";
import { ANSWER_MS, fetchWithin } from "@umbra/core";
import { WALLET_API_URL } from "./config";

/** SUI's price over time, from the web wallet's /api/chart. For showing only: nothing that moves money is worked out from it. */
export type Points = [ms: number, price: number][];
export type Range = "1h" | "1d" | "1w" | "1m";

export function useSuiPrices(range: Range, on = true) {
  return useQuery({
    queryKey: ["sui-chart", range],
    enabled: on,
    staleTime: 60_000,
    // The line for the last choice stays until the next one is here.
    placeholderData: (before: Points | undefined) => before,
    queryFn: async (): Promise<Points> => {
      const res = await fetchWithin(ANSWER_MS, `${WALLET_API_URL}/api/chart?range=${range}`);
      if (!res.ok) throw new Error("The chart can't be loaded right now.");
      return ((await res.json()) as { points: Points }).points;
    },
  });
}

/** How far the price has moved over these points, in per cent. */
export const moved = (points: Points | undefined): number | null => (points && points.length > 1 ? ((points[points.length - 1]![1] - points[0]![1]) / points[0]![1]) * 100 : null);
