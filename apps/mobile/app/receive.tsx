import { ScrollView, Share, Pressable, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { walletConfig } from "@/lib/config";
import { useWalletTheme } from "@/lib/wallet-theme";
import { toast } from "@/components/toaster";
import { MONO } from "@/components/ui";
import { Panel, ScreenHeader } from "@/components/wallet-kit";

/**
 * "Receive", on a screen of its own: the wallet's address as a QR code to be
 * scanned and as text to copy or share. The code holds the bare address, which
 * is what every Sui wallet's scanner reads.
 */
export default function Receive() {
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const { address } = useAuth();

  if (!address || !walletConfig) return null;
  const symbols = walletConfig.coins.map((c) => c.symbol);
  const coins = symbols.length > 1 ? `${symbols.slice(0, -1).join(", ")} or ${symbols[symbols.length - 1]}` : symbols[0];
  const test = walletConfig.network === "testnet";

  const copy = async () => {
    await Clipboard.setStringAsync(address);
    toast("Address copied");
  };
  const button = { flex: 1, height: 52, borderRadius: 26, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 } as const;

  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <ScreenHeader t={t} title="Receive" />
        <Panel t={t} gap={16}>
          <View style={{ gap: 4 }}>
            <Text style={{ fontFamily: "Expose-Black", fontSize: 22, color: t.ink }}>Get paid</Text>
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>
              Show this code or share the address to get paid in {coins} on {test ? "Sui testnet" : "Sui"}.
            </Text>
          </View>

          {/* Always dark on white, whatever the theme, so every scanner reads it. */}
          <View style={{ alignSelf: "center", backgroundColor: "#fff", padding: 16, borderRadius: 26 }}>
            <QRCode value={address} size={212} color="#0b0b0f" backgroundColor="#ffffff" ecl="M" />
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.8, color: t.faint }}>YOUR ADDRESS</Text>
            <Text selectable style={{ fontFamily: MONO, fontSize: 12.5, lineHeight: 19, color: t.ink, backgroundColor: t.muted, padding: 12, borderRadius: 14, overflow: "hidden" }}>
              {address}
            </Text>
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable onPress={copy} style={{ ...button, backgroundColor: t.accent }}>
              <Ionicons name="copy-outline" size={17} color="#fff" />
              <Text style={{ fontFamily: "Expose-Black", fontSize: 15, color: "#fff" }}>Copy</Text>
            </Pressable>
            <Pressable onPress={() => void Share.share({ message: address }).catch(() => undefined)} style={{ ...button, borderWidth: 1, borderColor: t.cardBorder }}>
              <Ionicons name="share-outline" size={17} color={t.ink} />
              <Text style={{ fontFamily: "Expose-Black", fontSize: 15, color: t.ink }}>Share</Text>
            </Pressable>
          </View>

          <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.soft }}>
            {test
              ? "This is test money. Send only Sui testnet coins here."
              : "Use the Sui network only. Money sent to this address on another network (Ethereum, Base, BNB, Solana) can't be recovered."}
          </Text>
        </Panel>
      </ScrollView>
    </View>
  );
}
