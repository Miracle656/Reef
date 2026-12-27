import { useCallback, useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { Redirect, useLocalSearchParams } from "expo-router";
import { cashout, wallet } from "@umbra/core";
import { ReceiptFoot, Slip } from "@/components/cashout-receipt";
import { Bone, Job, JobStuck, Main, Quiet, Wrong } from "@/components/kit";
import { ToWelcome } from "@/components/to-welcome";
import { useAuth } from "@/lib/auth";
import { WALLET_ONLY, walletConfig } from "@/lib/config";
import { useKeptReceipts } from "@/lib/kept-receipts";
import { CashoutLockedError, cashoutCall, problemText } from "@/lib/wallet-actions";

const TITLE = "Receipt";

/**
 * A cash-out's receipt, opened from Activity: from what this phone kept, or
 * fetched from the server. `to` is the one-time address the cash-out paid.
 */
export default function ReceiptScreen() {
  const { to, digest } = useLocalSearchParams<{ to?: string; digest?: string }>();
  const { address, passkeyWallet } = useAuth();
  const receipts = useKeptReceipts(address);
  const order = to ? receipts[cashout.receiptKey(to)] : undefined;
  // Nothing kept: it is looked for as the screen opens, so the first thing seen is that.
  const [busy, setBusy] = useState(!order);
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
  if (!address || !walletConfig) return <ToWelcome />;

  if (order) {
    return (
      <Job
        tone="cashout"
        title={TITLE}
        step="slip"
        top={<Slip order={order} />}
        foot={
          <ReceiptFoot order={order} digest={digest}>
            {error ? <Wrong>{error}</Wrong> : null}
            {unfinished && passkeyWallet ? <Main label={busy ? "Checking…" : "Check again"} busy={busy} onPress={() => void load(false)} /> : null}
          </ReceiptFoot>
        }
      />
    );
  }
  if (busy) {
    return (
      <Job
        tone="cashout"
        title={TITLE}
        step="loading"
        top={
          <View accessible accessibilityLabel="Loading" style={{ width: "100%", maxWidth: 400, alignSelf: "center", paddingTop: 10 }}>
            <Bone width="100%" height={400} radius={28} />
          </View>
        }
      />
    );
  }
  const explorer = digest ? <Quiet icon="out" label="View the transfer on Sui" onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, digest))} /> : null;
  if (locked) {
    return (
      <JobStuck
        tone="cashout"
        title={TITLE}
        body="This phone hasn't kept it yet. Your passkey shows the wallet is yours; nothing is sent."
        action={
          <>
            {passkeyWallet ? <Main label="Show the receipt" onPress={() => void load(false)} /> : null}
            {explorer}
          </>
        }
      >
        Confirm it&apos;s you to see this cash-out&apos;s receipt
      </JobStuck>
    );
  }
  return (
    <JobStuck tone="cashout" title={TITLE} body={error ?? "The transfer itself can still be looked up on Sui."} onRetry={passkeyWallet ? () => void load(false) : undefined} action={explorer}>
      {error ? "This receipt couldn't be loaded" : "This cash-out's receipt couldn't be found"}
    </JobStuck>
  );
}
