import { useQuery } from "@tanstack/react-query";
import { wallet, type activity } from "@umbra/core";
import { WALLET_API_URL, walletConfig } from "./config";

/**
 * What the wallet screens read. All of it comes from the web wallet's API over
 * plain HTTPS (balances, SUI's price, history): the same numbers the web
 * wallet shows, without depending on the network's own protocol on a phone.
 */

async function getJson<T>(path: string): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(`${WALLET_API_URL}${path}`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`the wallet's server answered ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export function useBalances(address: string | null) {
  return useQuery({
    queryKey: ["wallet-balances", address],
    enabled: Boolean(address && walletConfig),
    refetchInterval: 20_000,
    queryFn: async (): Promise<wallet.WalletBalance[]> => {
      const body = await getJson<{ balances: { symbol: string; total: string; inCoins: string; inAddressBalance: string }[] }>(`/api/balances?owner=${address}`);
      // In the wallet's own order, and only the coins this build lists.
      return walletConfig!.coins.map((coin) => {
        const b = body.balances.find((x) => x.symbol === coin.symbol);
        return { coin, total: BigInt(b?.total ?? "0"), inCoins: BigInt(b?.inCoins ?? "0"), inAddressBalance: BigInt(b?.inAddressBalance ?? "0") };
      });
    },
  });
}

export function usePrices() {
  return useQuery({
    queryKey: ["usd-prices"],
    refetchInterval: 60_000,
    queryFn: async (): Promise<wallet.UsdPrices> => {
      try {
        const body = await getJson<{ sui?: string | null }>("/api/prices");
        return typeof body.sui === "string" && /^\d+$/.test(body.sui) ? { SUI: BigInt(body.sui) } : {};
      } catch {
        // no price: the total just leaves SUI out
        return {};
      }
    },
  });
}

export type HistoryItem = Omit<activity.ActivityItem, "changes"> & { changes: { symbol: string; decimals: number; amount: string }[] };

export function useHistory(address: string | null, limit = 8) {
  return useQuery({
    queryKey: ["wallet-activity", address],
    enabled: Boolean(address),
    refetchInterval: 45_000,
    queryFn: async () => (await getJson<{ items: HistoryItem[] }>(`/api/activity?owner=${address}`)).items.filter((i) => i.kind !== "fee").slice(0, limit),
  });
}

/** The sender's `.sui` name, if they have set one. Names are a mainnet thing here. */
export function useSenderName(address: string | null) {
  return useQuery({
    queryKey: ["sui-name", address],
    enabled: walletConfig?.network === "mainnet" && address !== null,
    staleTime: Infinity,
    // no name is not worth an error: the short address says who it was
    retry: false,
    queryFn: async () => (await getJson<{ name?: string | null }>(`/api/wrapped/who?q=${address}`)).name ?? null,
  });
}
