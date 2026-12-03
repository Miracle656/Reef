import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apps, passkey } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { WALLET_API_URL } from "@/lib/config";
import { passkeyMessage, walletPasskeyProvider } from "@/lib/passkey";
import { useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { RowsSkeleton } from "@/components/skeleton";
import { toast } from "@/components/toaster";
import { MONO } from "@/components/ui";
import { Panel, Primary, ScreenHeader, Secondary } from "@/components/wallet-kit";

interface AppReviews {
  rating: apps.AppRating;
  reviews: apps.AppReview[];
  /** set when reviews are switched off on the server, with the reason */
  off?: string;
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${WALLET_API_URL}${path}`);
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? "That can't be read right now.");
  return json;
}

const STAR = "#e8a11c";
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

function Stars({ value, size = 14, onPick, t }: { value: number; size?: number; onPick?: (n: number) => void; t: WalletTheme }) {
  return (
    <View style={{ flexDirection: "row", gap: onPick ? 8 : 2 }}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = <Ionicons name={n <= Math.round(value) ? "star" : "star-outline"} size={size} color={n <= Math.round(value) ? STAR : t.faint} />;
        return onPick ? (
          <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} star${n > 1 ? "s" : ""}`} onPress={() => onPick(n)} hitSlop={6}>
            {star}
          </Pressable>
        ) : (
          <View key={n}>{star}</View>
        );
      })}
    </View>
  );
}

/**
 * One app's page (repo CLAUDE.md D-20): what it is, a button that opens it in
 * ReeF's browser, and its reviews. A review is signed by the wallet's passkey
 * (one prompt, on the Post button) and kept by the server; "Used this app" is
 * read from the chain by the server, never claimed.
 */
export default function AppPage() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = apps.AppIdSchema.safeParse(params.id).success ? String(params.id) : null;
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { passkeyWallet } = useAuth();

  const directory = useQuery({ queryKey: ["apps", "directory"], queryFn: async () => (await getJson<{ apps: apps.DirectoryApp[] }>("/api/apps/directory")).apps, staleTime: 30 * 60_000, retry: 1 });
  const reviews = useQuery({ queryKey: ["apps", "reviews", id], queryFn: () => getJson<AppReviews>(`/api/apps/reviews?app=${encodeURIComponent(id!)}`), enabled: Boolean(id), staleTime: 30_000, retry: 1 });

  const listed = directory.data?.find((a) => a.id === id) ?? null;
  const origin = id ? apps.originForAppId(id) : null;
  const url = listed?.url ?? origin;
  const name = listed?.name ?? (origin ? new URL(origin).host : "This app");
  const tvl = listed ? apps.formatTvl(listed.tvlUsd) : null;

  const mine = passkeyWallet ? reviews.data?.reviews.find((r) => r.owner === passkeyWallet.address) ?? null : null;
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!mine) return;
    setRating(mine.rating);
    setText(mine.text);
  }, [mine]);

  /** Write, replace or remove this wallet's review. One passkey prompt: call it from a tap. */
  async function send(remove: boolean) {
    if (!id || !passkeyWallet) return;
    setBusy(true);
    setError(null);
    try {
      const message = apps.ReviewMessageSchema.parse(
        remove ? { action: "remove", app: id, owner: passkeyWallet.address, timestamp: Date.now() } : { action: "review", app: id, owner: passkeyWallet.address, rating, text: text.trim(), timestamp: Date.now() },
      );
      let signature: string;
      try {
        signature = await passkey.signMessageWithPasskey(passkeyWallet, walletPasskeyProvider(), apps.canonicalReviewBytes(message));
      } catch (e) {
        throw new Error(passkeyMessage(e, "confirm"));
      }
      const res = await fetch(`${WALLET_API_URL}/api/apps/reviews`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, signature }) });
      const json = (await res.json().catch(() => null)) as (AppReviews & { error?: string }) | null;
      if (!res.ok || !json) throw new Error(json?.error ?? "The review couldn't be saved. Try again.");
      qc.setQueryData(["apps", "reviews", id], json);
      void qc.invalidateQueries({ queryKey: ["apps", "ratings"] });
      if (remove) {
        setRating(0);
        setText("");
      }
      toast(remove ? "Review removed" : "Review posted");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The review couldn't be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!id) {
    return (
      <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top + 12, paddingHorizontal: 16, gap: 14 }}>
        <ScreenHeader t={t} title="App" />
        <Text style={{ fontSize: 14, color: t.soft }}>That isn&apos;t an app ReeF knows.</Text>
      </View>
    );
  }

  const r = reviews.data;
  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: insets.bottom + 40, gap: 14 }}>
        <ScreenHeader t={t} title="App" />

        <Panel t={t}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            {listed?.iconUrl ? (
              <Image source={{ uri: listed.iconUrl }} style={{ width: 60, height: 60, borderRadius: 16, backgroundColor: t.muted }} contentFit="cover" />
            ) : (
              <View style={{ width: 60, height: 60, borderRadius: 16, backgroundColor: t.muted, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: "Expose-Black", fontSize: 24, color: t.ink }}>{name.slice(0, 1).toUpperCase()}</Text>
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontFamily: "Expose-Black", fontSize: 21, color: t.ink }}>
                {name}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 13, color: t.soft, marginTop: 2 }}>
                {listed ? `${listed.category}${tvl ? ` · ${tvl} on Sui` : ""}` : "Mini app"}
              </Text>
              {r?.rating.count ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
                  <Stars t={t} value={r.rating.average} />
                  <Text style={{ fontFamily: MONO, fontSize: 12, color: t.soft }}>
                    {r.rating.average.toFixed(1)} · {r.rating.count} review{r.rating.count > 1 ? "s" : ""}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
          {listed?.description ? <Text style={{ fontSize: 14, lineHeight: 21, color: t.soft }}>{listed.description}</Text> : null}
          {url ? (
            <>
              <Primary t={t} label="Open" onPress={() => router.push({ pathname: "/browser", params: { url, name } } as never)} />
              <Secondary t={t} label="Open in my browser instead" onPress={() => void Linking.openURL(url).catch(() => undefined)} />
            </>
          ) : null}
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: t.faint }}>ReeF didn&apos;t make this app and hasn&apos;t checked it. Nothing is signed until you approve it.</Text>
        </Panel>

        <Panel t={t}>
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: t.ink }}>{mine ? "Your review" : "Write a review"}</Text>
          {r?.off ? (
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>Reviews are switched off right now.</Text>
          ) : !passkeyWallet ? (
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>Open your wallet to write one. Your wallet signs it, so a review can&apos;t be faked.</Text>
          ) : (
            <>
              <Stars t={t} value={rating} size={30} onPick={setRating} />
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="What was it like to use? (optional)"
                placeholderTextColor={t.faint}
                multiline
                maxLength={500}
                style={{ minHeight: 84, borderRadius: 16, backgroundColor: t.muted, padding: 14, fontSize: 14.5, lineHeight: 20, color: t.ink, textAlignVertical: "top" }}
              />
              <Text style={{ fontSize: 12, lineHeight: 17, color: t.faint }}>
                Posting shows your wallet address beside the review. If the chain shows this wallet used the app, the review says so.
              </Text>
              {error ? <Text style={{ fontSize: 14, lineHeight: 20, color: t.danger }}>{error}</Text> : null}
              <Primary t={t} label={mine ? "Save changes" : "Post review"} onPress={() => void send(false)} busy={busy} disabled={rating < 1 || busy} />
              {mine ? <Secondary t={t} label="Remove my review" onPress={() => void send(true)} disabled={busy} /> : null}
            </>
          )}
        </Panel>

        <Panel t={t} gap={16}>
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: t.ink }}>Reviews</Text>
          {reviews.isLoading ? (
            <RowsSkeleton t={t} rows={3} />
          ) : reviews.error ? (
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>Reviews can&apos;t be read right now.</Text>
          ) : !r?.reviews.length ? (
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>No reviews yet. Be the first.</Text>
          ) : (
            r.reviews.map((rev) => (
              <View key={rev.owner} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Stars t={t} value={rev.rating} size={13} />
                  <Text style={{ fontFamily: MONO, fontSize: 12, color: t.soft }}>{short(rev.owner)}</Text>
                  {rev.used ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: t.muted, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>
                      <Ionicons name="checkmark-circle" size={12} color="#19b37d" />
                      <Text style={{ fontFamily: "Expose-Bold", fontSize: 11, color: t.ink }}>Used this app</Text>
                    </View>
                  ) : null}
                  <Text style={{ fontSize: 12, color: t.faint }}>{new Date(rev.updatedAtMs).toLocaleDateString()}</Text>
                </View>
                {rev.text ? <Text style={{ fontSize: 14, lineHeight: 21, color: t.ink }}>{rev.text}</Text> : null}
              </View>
            ))
          )}
        </Panel>
      </ScrollView>
    </View>
  );
}
