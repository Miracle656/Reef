import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL, walletConfig } from "@/lib/config";
import type { HistoryItem } from "@/lib/wallet-data";
import { cardStyle, underwater, useWalletTheme } from "@/lib/wallet-theme";
import { ActivityRow, dayOf } from "@/components/activity-row";
import { MONO, Spinner } from "@/components/ui";
import { RowsSkeleton } from "@/components/skeleton";
import { NAV_SPACE, WalletNav } from "@/components/wallet-nav";
import { useMotionAllowed } from "@/lib/motion";
import { SeaLife } from "@/components/sea-life";

const timeOf = (at: number | null) => (at === null ? "" : new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));

/**
 * Everything that has happened in the wallet, newest first and grouped by day,
 * with older pages on request. Read from the web wallet's /api/activity, the
 * same history the browser shows.
 */
export default function Activity() {
  const insets = useSafeAreaInsets();
  const t = underwater(useWalletTheme(), useMotionAllowed());
  const { address } = useAuth();

  const history = useInfiniteQuery({
    queryKey: ["wallet-activity-all", address],
    enabled: Boolean(address),
    initialPageParam: null as string | null,
    getNextPageParam: (last: { older: string | null }) => last.older,
    queryFn: async ({ pageParam }): Promise<{ items: HistoryItem[]; older: string | null }> => {
      const res = await fetch(`${WALLET_API_URL}/api/activity?owner=${address}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ""}`);
      if (!res.ok) throw new Error("History can't be read right now.");
      const body = (await res.json()) as { items: HistoryItem[]; older?: string | null };
      return { items: body.items, older: body.older ?? null };
    },
  });

  if (!address || !walletConfig) return null;
  // A transaction that only cost its fee moved no money worth a line.
  const items = (history.data?.pages ?? []).flatMap((p) => p.items).filter((i) => i.kind !== "fee");

  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <SeaLife />
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView
        contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + NAV_SPACE, gap: 14 }}
        refreshControl={<RefreshControl tintColor={t.accent} refreshing={history.isRefetching && !history.isFetchingNextPage} onRefresh={() => void history.refetch()} />}
      >
        <Text style={{ fontFamily: "Expose-Black", fontSize: 28, color: t.ink, paddingHorizontal: 4, paddingTop: 4 }}>Activity</Text>
        <View style={{ ...cardStyle(t), padding: 8 }}>
          <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 }}>ALL ACTIVITY</Text>
          {history.isLoading ? (
            <RowsSkeleton t={t} rows={7} />
          ) : history.isError && items.length === 0 ? (
            <Text onPress={() => history.refetch()} style={{ padding: 14, fontSize: 13.5, color: t.soft }}>
              Your history can&apos;t be read right now. Your money isn&apos;t affected. Tap to try again.
            </Text>
          ) : items.length === 0 ? (
            <Text style={{ padding: 14, fontSize: 13.5, color: t.soft }}>Nothing yet. Payments you get, send or swap will show up here.</Text>
          ) : (
            items.map((item, index) => {
              const day = dayOf(item.at);
              const newDay = index === 0 || dayOf(items[index - 1]!.at) !== day;
              return (
                <View key={item.digest}>
                  {newDay ? <Text style={{ fontFamily: "Expose-Bold", fontSize: 13, color: t.soft, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 2 }}>{day}</Text> : null}
                  <ActivityRow t={t} item={item} detail={timeOf(item.at)} />
                </View>
              );
            })
          )}
          {items.length > 0 ? (
            history.hasNextPage ? (
              <Pressable
                onPress={() => void history.fetchNextPage()}
                disabled={history.isFetchingNextPage}
                style={{ alignSelf: "center", marginVertical: 8, height: 44, paddingHorizontal: 24, borderRadius: 22, backgroundColor: t.muted, flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                {history.isFetchingNextPage ? <Spinner /> : null}
                <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.ink }}>{history.isFetchingNextPage ? "Loading…" : "Show older"}</Text>
              </Pressable>
            ) : (
              <Text style={{ textAlign: "center", fontSize: 12, color: t.faint, paddingVertical: 12 }}>That is everything.</Text>
            )
          ) : null}
        </View>
      </ScrollView>
      <WalletNav />
    </View>
  );
}
