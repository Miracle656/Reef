import { useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { FEED, walletConfig } from "@/lib/config";
import { trpc } from "@/lib/trpc";
import { installed, useAppRelease } from "@/lib/app-release";
import { useBalances, usePrices } from "@/lib/wallet-data";
import { cardStyle, toggleWalletTheme, underwater, useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { toast } from "@/components/toaster";
import { MONO } from "@/components/ui";
import { NAV_SPACE, WalletNav } from "@/components/wallet-nav";
import { useMotionAllowed } from "@/lib/motion";
import { SeaLife } from "@/components/sea-life";

/** One line of the profile list: what it is, a word about it, and where it goes. */
/** The way from the wallet's profile to the person's page on the feed, or to making one. */
function FeedProfileRow({ t, address }: { t: WalletTheme; address: string }) {
  const router = useRouter();
  const profile = useQuery({ queryKey: ["profile-by-addr", address], queryFn: () => trpc.profileByAddress.query({ address }), retry: 1 });
  const p = profile.data;
  return (
    <Row
      t={t}
      title={p ? `@${p.handle}` : "Your name on the feed"}
      hint={p ? "Your page on the feed (preview, Sui testnet)" : "Pick a handle to post, follow and like. It costs nothing."}
      glyph="newspaper-outline"
      onPress={() => router.push((p ? `/u/${p.handle}` : "/onboarding") as never)}
    />
  );
}

function Row({ t, title, hint, glyph, onPress, danger, dot }: { t: WalletTheme; title: string; hint: string; glyph: keyof typeof Ionicons.glyphMap; onPress: () => void; danger?: boolean; dot?: boolean }) {
  return (
    <Pressable onPress={onPress} style={{ ...cardStyle(t), borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18, paddingVertical: 15 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: "Expose-Bold", fontSize: 16, color: danger ? t.danger : t.ink }}>{title}</Text>
        <Text style={{ fontSize: 13, color: t.soft, marginTop: 2 }}>{hint}</Text>
      </View>
      {dot ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#16c784" }} /> : null}
      <Ionicons name={glyph} size={20} color={danger ? t.danger : t.ink} />
    </Pressable>
  );
}

/**
 * "Profile": the wallet's address, what it holds in total, how it opens and how
 * to keep it, and the way out. The account is a passkey, so there is no name,
 * email or password to manage here.
 */
export default function Profile() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const t = underwater(useWalletTheme(), useMotionAllowed());
  const { address, signOut, passkeyWallet } = useAuth();
  const balances = useBalances(address);
  const prices = usePrices();
  const [passkeyOpen, setPasskeyOpen] = useState(false);
  const { update } = useAppRelease();

  if (!address || !walletConfig) return null;
  const value = balances.data ? wallet.walletValue(balances.data, prices.data) : null;
  const facts: [string, string][] = [
    [value ? `$${wallet.formatAmount(value.total, 6)}` : "$ --", "In this wallet"],
    [walletConfig.network === "mainnet" ? "Sui" : "Testnet", "Network"],
    ["$0", "Fee on dollars"],
  ];
  const copy = async () => {
    await Clipboard.setStringAsync(address);
    toast("Address copied");
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <SeaLife />
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView contentContainerStyle={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: insets.bottom + NAV_SPACE, gap: 12 }}>
        <Text style={{ fontFamily: "Expose-Black", fontSize: 28, color: t.ink, paddingHorizontal: 4 }}>Profile</Text>

        <View style={{ borderRadius: 26, padding: 20, backgroundColor: t.dark ? "#121214" : "#15151a", borderWidth: t.dark ? 1 : 0, borderColor: t.cardBorder }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: "Expose-Black", fontSize: 22, color: "#fff" }}>Your wallet</Text>
              <Text style={{ fontSize: 13, color: "rgba(255,255,255,.7)", marginTop: 2 }}>{passkeyWallet ? "Opens with your passkey" : "Preview: not signed in on this phone"}</Text>
              <Text style={{ fontSize: 12, fontFamily: "Expose-Bold", color: "rgba(255,255,255,.7)", marginTop: 16 }}>Your wallet address</Text>
              <Text style={{ fontFamily: MONO, fontSize: 16, color: "#fff", marginTop: 3 }}>
                {address.slice(0, 6)}…{address.slice(-4)}
              </Text>
              <Pressable onPress={copy} style={{ alignSelf: "flex-start", marginTop: 12, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(255,255,255,.15)", paddingVertical: 9, paddingHorizontal: 16, borderRadius: 999 }}>
                <Ionicons name="copy-outline" size={15} color="#fff" />
                <Text style={{ fontFamily: "Expose-Bold", fontSize: 14, color: "#fff" }}>Copy</Text>
              </Pressable>
            </View>
            {/* The address as a code, dark on white so every scanner reads it. Tap for the full Receive screen. */}
            <Pressable accessibilityLabel="Show my QR code" onPress={() => router.push("/receive" as never)} style={{ backgroundColor: "#fff", padding: 9, borderRadius: 18 }}>
              <QRCode value={address} size={104} color="#0b0b0f" backgroundColor="#ffffff" ecl="M" />
            </Pressable>
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          {facts.map(([big, small]) => (
            <View key={small} style={{ ...cardStyle(t), borderRadius: 22, flex: 1, alignItems: "center", paddingVertical: 14, paddingHorizontal: 6 }}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: "Expose-Black", fontSize: 17, color: t.ink }}>
                {big}
              </Text>
              <Text style={{ fontSize: 12, color: t.soft, marginTop: 2 }}>{small}</Text>
            </View>
          ))}
        </View>

        <Row t={t} title="Your passkey" hint="How this wallet opens, and how to keep it" glyph={passkeyOpen ? "chevron-up" : "lock-closed-outline"} onPress={() => setPasskeyOpen((v) => !v)} />
        {passkeyOpen ? (
          <View style={{ ...cardStyle(t), borderRadius: 22, padding: 18, gap: 8 }}>
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>
              This wallet opens with a passkey kept by the password manager on your phone (Google Password Manager, iCloud Keychain and the like). ReeF holds no copy and can&apos;t reset it.
            </Text>
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>
              If the passkey is deleted, nobody can reach the money in this wallet. Keep it, and keep your password manager&apos;s sync or backup on.
            </Text>
          </View>
        ) : null}

        {passkeyWallet ? <Row t={t} title="Quantum-safe signing" hint="A second key, made by your passkey. A preview." glyph="shield-checkmark-outline" onPress={() => router.push("/quantum" as never)} /> : null}
        <Row t={t} title={t.dark ? "Light mode" : "Dark mode"} hint="How the wallet looks on this phone" glyph={t.dark ? "sunny-outline" : "moon-outline"} onPress={() => toggleWalletTheme(t.dark)} />
        {FEED ? <FeedProfileRow t={t} address={address} /> : null}
        <Row t={t} title="Shop" hint="Your price list, your sales and refunds" glyph="storefront-outline" onPress={() => router.push("/shop" as never)} />
        <Row t={t} title="Earn" hint="Lend your dollars on NAVI" glyph="trending-up-outline" onPress={() => router.push("/earn" as never)} />
        <Row t={t} title="Cash out" hint="Naira, to your bank account" glyph="arrow-forward" onPress={() => router.push("/cashout" as never)} />
        <Row t={t} title="Activity" hint="Everything that has come in and gone out" glyph="receipt-outline" onPress={() => router.replace("/activity" as never)} />
        <Row t={t} title="See it on Sui" hint="This wallet on the public explorer" glyph="open-outline" onPress={() => void Linking.openURL(wallet.explorerAddressUrl(walletConfig!.network, address))} />
        <Row t={t} dot={Boolean(update)} title="About" hint={update ? `Version ${update.version} is ready to install` : installed.version ? `ReeF ${installed.version}, and updates` : "This app, and updates"} glyph="information-circle-outline" onPress={() => router.push("/about" as never)} />
        <Row
          t={t}
          danger
          title="Sign out"
          hint="This phone forgets the wallet. Your passkey and money stay."
          glyph="log-out-outline"
          onPress={async () => {
            await signOut();
            router.replace("/" as never);
          }}
        />
        <Text style={{ fontSize: 12, lineHeight: 17, color: t.faint, paddingHorizontal: 6 }}>&ldquo;I already have a wallet&rdquo; opens it again after signing out.</Text>
      </ScrollView>
      <WalletNav />
    </View>
  );
}
