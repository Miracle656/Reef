import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { cashout } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { useKeptReceipts } from "@/lib/kept-receipts";
import { CashoutLockedError, cashoutCall, problemText } from "@/lib/wallet-actions";
import { when } from "@/lib/when";
import { BankByName } from "./bank-badge";
import { ReceiptSheet } from "./cashout-receipt";
import { Main, Sentence, Sheet, T, Tap, Wrong } from "./kit";
import { Lines } from "./wallet-screen";

type Order = cashout.CashoutOrderView;

/**
 * The cash-outs made before, newest first, in the same words as in Activity.
 * What this phone kept is there at once; all of them, made on another phone or
 * on the website too, once the wallet has said who it is.
 */
export function EarlierCashouts({ address, open, onClose, onFollow }: { address: string; open: boolean; onClose: () => void; /** one that isn't over yet */ onFollow: (order: Order) => void }) {
  const { passkeyWallet } = useAuth();
  const kept = useKeptReceipts(address);
  const [all, setAll] = useState<Order[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slip, setSlip] = useState<Order | null>(null);

  const load = useCallback(
    async (quiet: boolean) => {
      setBusy(true);
      setError(null);
      try {
        setAll((await cashoutCall(passkeyWallet, address, { action: "list" }, { quiet })).orders);
      } catch (e) {
        if (!(e instanceof CashoutLockedError)) setError(problemText(e, "cash-out"));
      } finally {
        setBusy(false);
      }
    },
    [address, passkeyWallet],
  );
  // A fresh look each time it is opened, without the passkey's prompt: only a tap may bring that up.
  useEffect(() => {
    if (open) void load(true);
  }, [open, load]);

  const orders = all ?? Object.values(kept).sort((a, b) => b.createdAtMs - a.createdAtMs);
  const none = orders.length === 0;
  /** nothing more can be asked for: this is all there is */
  const whole = all !== null || !passkeyWallet;
  const more = !whole ? <Main label={busy ? "Looking…" : none ? "Look for them" : "Show all of them"} busy={busy} onPress={() => void load(false)} /> : null;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      tone="cashout"
      title="Earlier cash-outs"
      top={
        <View style={{ paddingTop: 4, paddingBottom: 6 }}>
          <Sentence size={40}>{none && !busy ? (whole ? "Nothing cashed out yet" : "None on this phone yet") : "Where your naira went"}</Sentence>
          {none && !busy ? (
            <T size={17} lh={1.35} style={{ marginTop: 12 }}>
              {whole ? "Each cash-out is kept here, with its receipt." : "Cashed out on another phone or on the website? Confirm it's you to see those here."}
            </T>
          ) : null}
        </View>
      }
      foot={
        error || more ? (
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            {more}
          </>
        ) : none ? (
          <Main label="Cash out" onPress={onClose} />
        ) : undefined
      }
    >
      {none ? (
        busy ? (
          <Lines rows={3} />
        ) : null
      ) : (
        <View style={{ marginTop: -8 }}>
          {orders.map((o) => {
            const row = cashout.receiptRow(o);
            return (
              <Tap key={o.id} scale={0.98} accessibilityLabel={`${row.naira} ${row.title}, ${row.sub}`} onPress={() => (cashout.isTerminal(o.status) ? setSlip(o) : onFollow(o))} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 }}>
                <BankByName name={o.bankName} size={50} />
                <View style={{ flex: 1 }}>
                  <T w="black" size={17} track={-0.02} lh={1.2} numberOfLines={1}>
                    {row.title}
                  </T>
                  <T size={14} color="soft" numberOfLines={1}>
                    {row.sub}
                  </T>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <T w="black" size={17} track={-0.025} lh={1.2}>
                    {row.naira}
                  </T>
                  <T size={14} color="soft">
                    {when(o.createdAtMs)}
                  </T>
                </View>
              </Tap>
            );
          })}
        </View>
      )}
      <ReceiptSheet order={slip} onClose={() => setSlip(null)} />
    </Sheet>
  );
}
