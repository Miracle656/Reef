import { Image, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { walletConfig, WALLET_API_URL } from "@/lib/config";
import { installed, useAppRelease } from "@/lib/app-release";
import { useWalletTheme } from "@/lib/wallet-theme";
import { Bone } from "@/components/skeleton";
import { MONO } from "@/components/ui";
import { Line, Panel, Primary, ScreenHeader, Secondary } from "@/components/wallet-kit";

const day = (iso: string) => {
  const d = new Date(iso);
  return iso && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
};

/**
 * "About": which ReeF this is, and whether a newer one is out. The app isn't in
 * a store yet, so an update is a new app file: "Install update" downloads it in
 * the browser, and opening the download installs it over this one. The wallet
 * is its passkey, so nothing is lost by updating.
 */
export default function About() {
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const release = useAppRelease();
  const { update, latest } = release;

  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <ScreenHeader t={t} title="About" />

        <Panel t={t} gap={4}>
          <Image source={require("../assets/reef-wordmark.png")} style={{ width: 96, height: 28, resizeMode: "contain", tintColor: t.ink, marginBottom: 6 }} />
          <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>Your dollars on Sui: get paid, send, swap, earn and cash out to your bank.</Text>
          <View style={{ marginTop: 8 }}>
            <Line t={t} label="Version">
              {installed.version ? `${installed.version}${installed.build ? ` (${installed.build})` : ""}` : "Unknown"}
            </Line>
            <Line t={t} label="Network">
              {walletConfig?.network === "mainnet" ? "Sui" : "Sui testnet"}
            </Line>
            <Line t={t} label="Made by">
              Divinity Labs
            </Line>
          </View>
        </Panel>

        {/* ---- is there a newer one? ---- */}
        <Panel t={t}>
          <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint }}>UPDATES</Text>
          {installed.preview ? (
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>This is a preview inside Expo Go, so there is nothing to update. The installed app checks for a newer version here.</Text>
          ) : release.isLoading ? (
            <View accessibilityLabel="Checking for an update" style={{ gap: 10 }}>
              <Bone t={t} width="64%" height={20} />
              <Bone t={t} width="88%" height={12} />
              <Bone t={t} width="100%" height={56} radius={28} />
            </View>
          ) : release.isError ? (
            <>
              <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink }}>Couldn&apos;t check for an update</Text>
              <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>Check your connection and try again. The app you have keeps working.</Text>
              <Secondary t={t} label={release.isFetching ? "Checking…" : "Check again"} onPress={() => void release.refetch()} disabled={release.isFetching} />
            </>
          ) : update ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#16c784" }} />
                <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink, flex: 1 }}>Version {update.version} is out</Text>
              </View>
              {day(update.released) ? <Text style={{ fontSize: 13, color: t.faint }}>Released {day(update.released)}</Text> : null}
              {update.notes.length ? (
                <View style={{ gap: 6 }}>
                  {update.notes.map((note) => (
                    <View key={note} style={{ flexDirection: "row", gap: 8 }}>
                      <Text style={{ fontSize: 14, lineHeight: 20, color: t.faint }}>•</Text>
                      <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: t.soft }}>{note}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
              <Primary t={t} label="Install update" onPress={() => void Linking.openURL(update.url)} />
              <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.soft }}>
                This downloads the new app. Open the download when it finishes and tap Install; your phone may ask you to allow it first. Your wallet and money stay as they are: the wallet is its passkey, not this app.
              </Text>
            </>
          ) : (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Ionicons name="checkmark-circle" size={22} color="#16c784" />
                <Text style={{ fontFamily: "Expose-Black", fontSize: 20, color: t.ink, flex: 1 }}>You have the latest version</Text>
              </View>
              {latest && day(latest.released) ? <Text style={{ fontSize: 13, color: t.faint }}>Released {day(latest.released)}</Text> : null}
              <Secondary t={t} label={release.isFetching ? "Checking…" : "Check again"} onPress={() => void release.refetch()} disabled={release.isFetching} />
            </>
          )}
        </Panel>

        <Pressable onPress={() => void Linking.openURL(WALLET_API_URL)} style={{ alignSelf: "center", paddingVertical: 8 }}>
          <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.accent }}>{WALLET_API_URL.replace(/^https?:\/\//, "")}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
