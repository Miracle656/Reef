import { useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Redirect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { type Post } from "@umbra/core";
import { palette } from "@umbra/ui";
import { FEED, imgUrl } from "@/lib/config";
import { useAuth } from "@/lib/auth";
import { useFeedReady } from "@/lib/gasless";
import { useUnreadNotifications } from "@/lib/notifications";
import { trpc } from "@/lib/trpc";
import { Avatar, Button, MONO, Spinner } from "@/components/ui";
import { PostCard } from "@/components/post-card";
import { NAV_SPACE, WalletNav } from "@/components/wallet-nav";
import { SeaLife } from "@/components/sea-life";

/**
 * Said wherever the feed is: it runs on Sui's test network, beside a wallet
 * that holds real money. People must be able to tell the two apart at a
 * glance, and know that what they post here may not last.
 */
export function FeedPreviewNote() {
  return (
    <View style={{ borderRadius: 16, borderWidth: 1, borderColor: palette.light.border, backgroundColor: palette.light.surfaceMuted, paddingHorizontal: 14, paddingVertical: 11 }}>
      <Text style={{ fontSize: 13, lineHeight: 19, color: palette.light.inkSoft }}>
        <Text style={{ fontFamily: "Expose-Bold", color: palette.light.ink }}>The feed is a preview.</Text> It runs on Sui&apos;s test network, so posts and profiles here may be reset. It
        never touches your money: your wallet is separate.
      </Text>
    </View>
  );
}

/** The feed, in the wallet build: the tab beside the wallet, signed by the same passkey (repo CLAUDE.md D-18). */
export default function Feed() {
  const { address } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const unread = useUnreadNotifications();
  const ready = useFeedReady();
  const [tab, setTab] = useState<"all" | "following">("all");

  const profile = useQuery({
    queryKey: ["profile-by-addr", address],
    queryFn: () => trpc.profileByAddress.query({ address: address! }),
    enabled: Boolean(address && FEED),
  });
  // Someone without a profile follows nobody, so they are shown everyone's posts.
  const scope = profile.data ? tab : "all";
  const feed = useQuery({
    queryKey: ["feed", scope, address],
    queryFn: () => trpc.feed.query({ address: address!, scope }),
    enabled: Boolean(address && FEED),
    refetchInterval: 20000,
  });

  if (!FEED || !address) return <Redirect href="/" />;

  const icon = { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" } as const;

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <SeaLife />
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: "Expose-Black", fontSize: 28, color: palette.light.ink }}>Feed</Text>
          <Text style={{ fontFamily: MONO, fontSize: 11, color: palette.light.inkFaint, marginTop: 1 }}>Preview · Sui testnet</Text>
        </View>
        <Pressable accessibilityLabel="Search" onPress={() => router.push("/search" as never)} style={icon} hitSlop={6}>
          <Ionicons name="search-outline" size={21} color={palette.light.ink} />
        </Pressable>
        <Pressable accessibilityLabel="Notifications" onPress={() => router.push("/notifications" as never)} style={icon} hitSlop={6}>
          <Ionicons name="notifications-outline" size={21} color={palette.light.ink} />
          {unread > 0 ? <View style={{ position: "absolute", top: 8, right: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: palette.light.accent, borderWidth: 1.5, borderColor: palette.light.background }} /> : null}
        </Pressable>
      </View>

      <FlatList
        data={feed.data ?? []}
        keyExtractor={(p: Post) => p.id}
        renderItem={({ item }) => <PostCard post={item} />}
        contentContainerStyle={{ paddingBottom: insets.bottom + NAV_SPACE + 12 }}
        refreshControl={<RefreshControl refreshing={feed.isRefetching} onRefresh={() => feed.refetch()} />}
        ListHeaderComponent={
          <View>
            <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
              <FeedPreviewNote />
              {ready.data?.up === false ? (
                <Text style={{ fontSize: 13, lineHeight: 19, color: palette.light.inkSoft }}>The feed can&apos;t be reached right now. Pull down to try again.</Text>
              ) : ready.data && !ready.data.canPost ? (
                <Text style={{ fontSize: 13, lineHeight: 19, color: palette.light.inkSoft }}>
                  <Text style={{ fontFamily: "Expose-Bold", color: palette.light.ink }}>Reading only for now.</Text> Posting, following and new profiles are switched on once the feed&apos;s gas
                  sponsor is set up.
                </Text>
              ) : null}
            </View>

            {profile.isLoading ? null : !profile.data ? (
              <View style={{ margin: 16, padding: 18, borderRadius: 20, borderWidth: 1, borderColor: palette.light.border, backgroundColor: palette.light.surface, gap: 6 }}>
                <Text style={{ fontFamily: "Expose-Bold", fontSize: 19, color: palette.light.ink }}>Pick a name to join in</Text>
                <Text style={{ fontSize: 14, lineHeight: 20, color: palette.light.inkSoft, marginBottom: 8 }}>Claim a handle and set up your profile to post, follow and like. It costs nothing.</Text>
                <Button label="Set up profile" onPress={() => router.push("/onboarding" as never)} />
              </View>
            ) : (
              <>
                <Pressable onPress={() => router.push("/compose" as never)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
                  <Avatar name={profile.data.handle} uri={profile.data.avatarBlobId ? imgUrl(profile.data.avatarBlobId) : null} size={42} />
                  <View style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: palette.light.surfaceMuted, justifyContent: "center", paddingHorizontal: 16 }}>
                    <Text style={{ fontSize: 14.5, color: palette.light.inkFaint }}>What is happening on the reef?</Text>
                  </View>
                </Pressable>
                <View className="flex-row border-b border-border" style={{ gap: 26, paddingHorizontal: 16 }}>
                  {(
                    [
                      ["all", "For you"],
                      ["following", "Following"],
                    ] as const
                  ).map(([key, label]) => {
                    const on = tab === key;
                    return (
                      <Pressable key={key} onPress={() => setTab(key)} style={{ paddingBottom: 11, borderBottomWidth: 2.5, borderBottomColor: on ? palette.light.accent : "transparent" }}>
                        <Text style={{ fontFamily: on ? "Expose-Bold" : "Expose-Medium", fontSize: 15, color: on ? palette.light.ink : palette.light.inkFaint }}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
          </View>
        }
        ListEmptyComponent={
          feed.isLoading ? (
            <View style={{ paddingVertical: 40, alignItems: "center" }}>
              <Spinner />
            </View>
          ) : feed.isError ? (
            <Text className="px-6 py-12 text-center text-ink-soft">The feed couldn&apos;t be loaded. Pull down to try again.</Text>
          ) : (
            <Text className="px-6 py-12 text-center text-ink-soft">{scope === "following" ? "Nothing yet from the people you follow." : "Nobody has posted yet."}</Text>
          )
        }
      />
      <WalletNav />
    </View>
  );
}
