import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apps } from "@umbra/core";
import { WALLET_API_URL } from "@/lib/config";
import { typedAddress } from "@/lib/dapp-browser";
import { underwater, useWalletTheme } from "@/lib/wallet-theme";
import { RowsSkeleton } from "@/components/skeleton";
import { MONO } from "@/components/ui";
import { Panel } from "@/components/wallet-kit";
import { NAV_SPACE, WalletNav } from "@/components/wallet-nav";
import { useMotionAllowed } from "@/lib/motion";
import { SeaLife } from "@/components/sea-life";

type Filter = "All" | "Top rated" | apps.AppCategory;
const SHOW_FIRST = 40;

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${WALLET_API_URL}${path}`);
  if (!res.ok) throw new Error("That can't be read right now.");
  return (await res.json()) as T;
}

/**
 * Apps: the apps on Sui (the same directory and ratings as the web), each one
 * opening in ReeF's own browser with the wallet ready to connect. Any other
 * site opens from the address box.
 */
export default function Apps() {
  const insets = useSafeAreaInsets();
  const t = underwater(useWalletTheme(), useMotionAllowed());
  const router = useRouter();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [all, setAll] = useState(false);

  const directory = useQuery({ queryKey: ["apps", "directory"], queryFn: async () => (await getJson<{ apps: apps.DirectoryApp[] }>("/api/apps/directory")).apps, staleTime: 30 * 60_000, retry: 1 });
  const ratingList = useQuery({ queryKey: ["apps", "ratings"], queryFn: async () => (await getJson<{ ratings: apps.AppRating[] }>("/api/apps/reviews")).ratings, staleTime: 60_000, retry: 1 });
  const ratings = useMemo(() => new Map((ratingList.data ?? []).map((r) => [r.app, r])), [ratingList.data]);

  const filters = useMemo<Filter[]>(() => {
    const have = new Set((directory.data ?? []).map((a) => a.category));
    return ["All", "Top rated", ...apps.APP_CATEGORIES.filter((c) => have.has(c))];
  }, [directory.data]);

  // The box is both a search and an address bar: something that reads as a site can be opened.
  const address = /\./.test(text) ? typedAddress(text) : null;
  const found = useMemo(() => {
    const q = text.trim().toLowerCase();
    let list = (directory.data ?? []).filter((a) => !q || a.name.toLowerCase().includes(q) || a.category.toLowerCase().includes(q));
    if (filter === "Top rated") {
      list = list.filter((a) => ratings.get(a.id)?.count).sort((a, b) => ratings.get(b.id)!.average - ratings.get(a.id)!.average || ratings.get(b.id)!.count - ratings.get(a.id)!.count);
    } else if (filter !== "All") {
      list = list.filter((a) => a.category === filter);
    }
    return list;
  }, [directory.data, ratings, text, filter]);
  const narrowed = Boolean(text.trim()) || filter !== "All";
  const visible = all || narrowed ? found : found.slice(0, SHOW_FIRST);

  const open = (url: string, name?: string) => router.push({ pathname: "/browser", params: { url, ...(name ? { name } : {}) } } as never);

  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <SeaLife />
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: insets.bottom + NAV_SPACE + 12, gap: 14 }}>
        <View style={{ gap: 4, paddingHorizontal: 4 }}>
          <Text style={{ fontFamily: "Expose-Black", fontSize: 28, color: t.ink }}>Apps</Text>
          <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>Apps on Sui open here with your ReeF wallet. Nothing is signed until you approve it.</Text>
        </View>

        <View style={{ height: 50, borderRadius: 25, backgroundColor: t.card, borderWidth: 1, borderColor: t.cardBorder, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 16, paddingRight: 6 }}>
          <Ionicons name="search" size={17} color={t.faint} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Search apps, or type a site address"
            placeholderTextColor={t.faint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={() => (address ? open(address) : undefined)}
            style={{ flex: 1, fontSize: 14.5, color: t.ink, paddingVertical: 0 }}
          />
          {address ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Open this site" onPress={() => open(address)} style={{ height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: "#fff" }}>Open</Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }} style={{ marginHorizontal: -2, flexGrow: 0 }}>
          {filters.map((f) => {
            const on = filter === f;
            return (
              <Pressable key={f} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setFilter(f)} style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: on ? t.ink : t.muted, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: "Expose-Bold", fontSize: 13, color: on ? t.background : t.soft }}>{f}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Panel t={t} gap={4}>
          {directory.isLoading ? (
            <RowsSkeleton t={t} rows={6} />
          ) : directory.error ? (
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>The app list can&apos;t be read right now. You can still open a site from the box above.</Text>
          ) : !visible.length ? (
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>{address ? "Tap Open to go to that site." : filter === "Top rated" ? "No app has a review yet." : "No app matches that."}</Text>
          ) : (
            visible.map((a) => {
              const tvl = apps.formatTvl(a.tvlUsd);
              const rating = ratings.get(a.id);
              return (
                <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={`Open ${a.name}`} onPress={() => open(a.url, a.name)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9 }}>
                  {a.iconUrl ? (
                    <Image source={{ uri: a.iconUrl }} style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.muted }} contentFit="cover" />
                  ) : (
                    <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.muted, alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ fontFamily: "Expose-Black", fontSize: 18, color: t.ink }}>{a.name.slice(0, 1).toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontFamily: "Expose-Bold", fontSize: 15.5, color: t.ink }}>
                      {a.name}
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: 12.5, color: t.soft, marginTop: 1 }}>
                      {a.category}
                      {tvl ? ` · ${tvl} on Sui` : ""}
                    </Text>
                  </View>
                  {rating?.count ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                      <Ionicons name="star" size={12} color="#e8a11c" />
                      <Text style={{ fontFamily: MONO, fontSize: 12, color: t.soft }}>{rating.average.toFixed(1)}</Text>
                    </View>
                  ) : null}
                  <Pressable accessibilityRole="button" accessibilityLabel={`About ${a.name}, and its reviews`} onPress={() => router.push({ pathname: "/app", params: { id: a.id } } as never)} hitSlop={10} style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: t.muted }}>
                    <Ionicons name="information" size={16} color={t.ink} />
                  </Pressable>
                </Pressable>
              );
            })
          )}
          {!narrowed && !all && found.length > SHOW_FIRST ? (
            <Pressable onPress={() => setAll(true)} style={{ paddingVertical: 10 }}>
              <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>Show all {found.length}</Text>
            </Pressable>
          ) : null}
        </Panel>

        {directory.data ? (
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.faint, paddingHorizontal: 4 }}>
            The list and the dollar figures come from DefiLlama. Being listed isn&apos;t an endorsement: ReeF didn&apos;t make these apps and hasn&apos;t checked them.
          </Text>
        ) : null}
      </ScrollView>
      <WalletNav />
    </View>
  );
}
