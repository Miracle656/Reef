import { useCallback, useEffect, useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cashout, wallet } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { WALLET_ONLY, walletConfig } from "@/lib/config";
import { useKeptReceipts } from "@/lib/kept-receipts";
import { CashoutLockedError, cashoutCall, problemText } from "@/lib/wallet-actions";
import { useWalletTheme } from "@/lib/wallet-theme";
import { CashoutReceipt } from "@/components/cashout-receipt";
import { RowsSkeleton } from "@/components/skeleton";
import { Panel, Primary, ScreenHeader, Secondary } from "@/components/wallet-kit";

/**
 * A cash-out's receipt, opened from Activity: from what this phone kept, or
 * fetched from the server. `to` is the one-time address the cash-out paid.
 */
export default function ReceiptScreen() {
  const insets = useSafeAreaInsets();
  const t = useWalletTheme();
  const { to, digest } = useLocalSearchParams<{ to?: string; digest?: string }>();
  const { address, passkeyWallet } = useAuth();
  const receipts = useKeptReceipts(address);
  const order = to ? receipts[cashout.receiptKey(to)] : undefined;
  const [busy, setBusy] = useState(false);
  /** a fetch needs the passkey, which only a tap may ask for */
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unfinished = order === undefined || !cashout.isTerminal(order.status);

  const orderId = order?.id;
  const load = useCallback(
    async (quiet: boolean) => {
      if (!address) return;
      setBusy(true);
      setError(null);
      try {
        // the answer is kept by cashoutCall, which is what this screen reads
        if (orderId) await cashoutCall(passkeyWallet, address, { action: "get", orderId }, { quiet });
        else await cashoutCall(passkeyWallet, address, { action: "list" }, { quiet });
        setLocked(false);
      } catch (e) {
        if (e instanceof CashoutLockedError) setLocked(true);
        else setError(problemText(e, "cash-out"));
      } finally {
        setBusy(false);
      }
    },
    [address, passkeyWallet, orderId],
  );

  // One fresh look for anything that can still change. Never prompts.
  useEffect(() => {
    if (unfinished) void load(true);
    // once per order: a finished one stops here, and the answer must not start another
  }, [address, orderId]);

  if (!WALLET_ONLY) return <Redirect href="/" />;
  if (!address || !walletConfig) return null;

  const explorer = digest ? (
    <Text onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, digest))} style={{ textAlign: "center", fontFamily: "Expose-Bold", fontSize: 13, color: t.faint, padding: 4 }}>
      View the transfer on Sui
    </Text>
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.background, paddingTop: insets.top }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <ScrollView contentContainerStyle={{ paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
        <ScreenHeader t={t} title="Receipt" />
        {order ? (
          <>
            <CashoutReceipt key={order.id} t={t} order={order} />
            {unfinished && passkeyWallet ? <Secondary t={t} label={busy ? "Checking…" : "Check again"} disabled={busy} onPress={() => void load(false)} /> : null}
            {error ? <Text style={{ fontSize: 13.5, color: t.danger, textAlign: "center" }}>{error}</Text> : null}
          </>
        ) : busy ? (
          <Panel t={t}>
            <RowsSkeleton t={t} rows={4} />
          </Panel>
        ) : (
          <Panel t={t}>
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.soft }}>
              {error ?? (locked ? "Confirm it's you to see this cash-out's receipt." : "This cash-out's receipt couldn't be found.")}
            </Text>
            {passkeyWallet ? <Primary t={t} label={locked ? "Show receipt" : "Try again"} onPress={() => void load(false)} /> : null}
            {explorer}
          </Panel>
        )}
      </ScrollView>
    </View>
  );
}
