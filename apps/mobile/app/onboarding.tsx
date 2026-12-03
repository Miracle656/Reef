import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { buildOnboardTx, buildUpdateProfileTx } from "@umbra/core";
import { palette } from "@umbra/ui";
import { SUINS_MINT_URL, WALLET_ONLY, imgUrl, umbraConfig } from "@/lib/config";
import { useAuth } from "@/lib/auth";
import { useFeedReady, useGasless } from "@/lib/gasless";
import { pickImage, uploadImage, type PickedImage } from "@/lib/media";
import { trpc } from "@/lib/trpc";
import { Avatar, Button, Field, Spinner } from "@/components/ui";
import { toast } from "@/components/toaster";

/**
 * Making a feed profile, or changing one. A profile is made once per account
 * (the handle is claimed on-chain), so someone who has one gets the edit form:
 * name, bio and picture. One passkey prompt either way, and no fee.
 */
export default function Onboarding() {
  const { address } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const run = useGasless();
  const qc = useQueryClient();
  const ready = useFeedReady();

  const existing = useQuery({
    queryKey: ["profile-by-addr", address],
    queryFn: () => trpc.profileByAddress.query({ address: address! }),
    enabled: Boolean(address),
  });
  const mine = existing.data ?? null;

  const [handle, setHandle] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState<PickedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editing starts from what is there now.
  useEffect(() => {
    if (!mine) return;
    setDisplayName(mine.displayName ?? "");
    setBio(mine.bio ?? "");
  }, [mine]);

  const handleOk = /^[a-z0-9_]{3,20}$/.test(handle);
  const cantPost = ready.data ? !ready.data.canPost : false;

  async function submit() {
    if (!address) return;
    setBusy(true);
    setError(null);
    try {
      const uploaded = avatar ? await uploadImage(avatar) : null;
      if (mine) {
        await run(buildUpdateProfileTx(umbraConfig, { profileId: mine.id, displayName: displayName.trim() || mine.handle, bio: bio.trim(), avatarBlobId: uploaded ?? mine.avatarBlobId ?? null }));
        toast("Profile saved. It shows up in a few seconds.");
      } else {
        let suinsName: string | null = null;
        try {
          const res = await fetch(SUINS_MINT_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ handle, address }) });
          if (res.ok) suinsName = (await res.json()).subname ?? null;
        } catch {
          /* a .sui name is optional */
        }
        await run(buildOnboardTx(umbraConfig, { handle, displayName: displayName.trim() || handle, bio: bio.trim(), avatarBlobId: uploaded, suinsName }));
        toast("Welcome. Your profile shows up in a few seconds.");
      }
      const bump = () => ["profile-by-addr", "profile-by-handle", "feed"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      bump();
      setTimeout(bump, 4000);
      setTimeout(bump, 9000);
      if (router.canGoBack()) router.back();
      else router.replace((WALLET_ONLY ? "/feed" : "/") as never);
    } catch (e) {
      const said = e instanceof Error ? e.message : "";
      setError(/handle|EHandleTaken|taken/i.test(said) && !mine ? "That handle is taken. Try another." : said || "That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40, gap: 16 }}>
      <Pressable accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/" as never))} hitSlop={10} style={{ width: 40, height: 40, justifyContent: "center" }}>
        <Ionicons name="arrow-back" size={22} color={palette.light.ink} />
      </Pressable>
      <View style={{ gap: 4 }}>
        <Text className="text-2xl font-bold text-ink">{mine ? "Edit your profile" : "Pick a name to join in"}</Text>
        <Text style={{ fontSize: 14, lineHeight: 20, color: palette.light.inkSoft }}>
          {mine ? "Your handle stays as it is." : "Your handle is how people find you on the feed. It costs nothing."} The feed is a preview on Sui&apos;s test network.
        </Text>
      </View>

      {existing.isLoading ? (
        <View style={{ paddingVertical: 30, alignItems: "center" }}>
          <Spinner />
        </View>
      ) : (
        <>
          <Pressable onPress={async () => setAvatar(await pickImage())} className="flex-row items-center gap-4">
            <Avatar name={mine?.handle ?? (handle || "u")} uri={avatar?.uri ?? (mine?.avatarBlobId ? imgUrl(mine.avatarBlobId) : null)} size={64} />
            <Text className="font-medium text-accent">{avatar || mine?.avatarBlobId ? "Change picture" : "Add a picture"}</Text>
          </Pressable>

          {mine ? (
            <View className="gap-1">
              <Text className="font-medium text-ink">Handle</Text>
              <Text style={{ fontSize: 15, color: palette.light.inkSoft }}>@{mine.handle}</Text>
            </View>
          ) : (
            <View className="gap-1">
              <Text className="font-medium text-ink">Handle</Text>
              <Field value={handle} onChangeText={(v) => setHandle(v.toLowerCase().replace(/\s/g, ""))} placeholder="lagoskid" autoCapitalize="none" autoCorrect={false} maxLength={20} />
              {handle && !handleOk ? <Text className="text-xs text-danger">3 to 20 characters: a to z, 0 to 9 and _</Text> : null}
            </View>
          )}

          <View className="gap-1">
            <Text className="font-medium text-ink">Name</Text>
            <Field value={displayName} onChangeText={setDisplayName} maxLength={50} placeholder={mine?.handle ?? "What people call you"} />
          </View>

          <View className="gap-1">
            <Text className="font-medium text-ink">Bio</Text>
            <Field value={bio} onChangeText={setBio} multiline maxLength={280} style={{ minHeight: 70 }} />
          </View>

          {cantPost ? <Text style={{ fontSize: 13, lineHeight: 19, color: palette.light.inkSoft }}>Profiles can&apos;t be saved yet: the feed&apos;s gas sponsor isn&apos;t set up.</Text> : null}
          {error ? <Text className="text-danger">{error}</Text> : null}
          <Button label={mine ? "Save" : `Claim @${handle || "handle"}`} variant="accent" onPress={submit} disabled={cantPost || (!mine && !handleOk)} loading={busy} />
        </>
      )}
    </ScrollView>
  );
}
