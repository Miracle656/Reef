import { useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Redirect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cashout, wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { WALLET_ONLY, walletConfig } from "@/lib/config";
import { heldReceived } from "@/lib/received";
import { useSenderName, type HistoryItem } from "@/lib/wallet-data";
import { useWalletTheme, type WalletTheme } from "@/lib/wallet-theme";
import { ReceivedPicture } from "@/components/received-picture";
import { ShareSheet } from "@/components/share-picture";
import { ScreenHeader } from "@/components/wallet-kit";

function Received({ t, item }: { t: WalletTheme; item: HistoryItem }) {
  const [hideSender, setHideSender] = useState(false);
  const name = useSenderName(item.counterparty);
  const card = cashout.receivedCardOf(item, { senderName: name.data ?? null, hideSender });
  if (!card) return null;
  return (
    <ShareSheet t={t} fileStem={card.fileStem} waiting={name.isLoading} hide={{ label: "Hide sender and transaction ID", checked: hideSender, onChange: setHideSender }}>
      {(tone, k, still) => <ReceivedPicture card={card} tone={tone} k={k} still={still} />}
    </ShareSheet>
  );
}

/** Dollars that came in, opened from Activity. */
export default function ReceivedScreen() {
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const { address } = useAuth();

  if (!WALLET_ONLY) return <Redirect href="/" />;
  if (!address || !walletConfig) return null;
  const item = heldReceived(address);
  if (!item) return <Redirect href="/" />;

  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <ScreenHeader t={t} title="Received" />
        <Received key={item.digest} t={t} item={item} />
        <Text onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, item.digest))} style={{ textAlign: "center", fontFamily: "Expose-Bold", fontSize: 13, color: t.faint, padding: 4 }}>
          View the transfer on Sui
        </Text>
      </ScrollView>
    </View>
  );
}
