"use client";

/**
 * Tapping a line in Activity. A cash-out opens its receipt, from what this
 * browser kept, or fetched from the server with one passkey confirmation;
 * dollars received open their picture, made from the line itself.
 */
import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { cashout, wallet, type activity } from "@umbra/core";
import { useCashoutApi } from "@/lib/cashout";
import { useKeptReceipts } from "@/lib/kept-receipts";
import { useWalletExecute } from "@/lib/wallet";
import { CashoutReceipt } from "./cashout-receipt";
import { ReceivedReceipt } from "./received-receipt";
import { RowsSkeleton } from "./skeleton";
import { Sheet } from "./wallet-home";
import { Button, Spinner } from "./ui";

type Open = { key: string; digest: string };
type Load = "idle" | "loading" | { error: string };

export function useReceiptSheet(address: string, network: wallet.WalletNetwork) {
  const receipts = useKeptReceipts(address);
  const api = useCashoutApi();
  const { canSign } = useWalletExecute();
  const [open, setOpen] = useState<Open | null>(null);
  const [load, setLoad] = useState<Load>("idle");
  const [received, setReceived] = useState<activity.ActivityItem | null>(null);

  // Called straight from a tap, so the passkey prompt is allowed.
  const fetchReceipt = useCallback(
    async (kept: cashout.CashoutOrderView | undefined) => {
      setLoad("loading");
      try {
        // the answer is kept by the api itself, which is what the sheet reads
        if (kept) await api(address, { action: "get", orderId: kept.id });
        else await api(address, { action: "list" });
        setLoad("idle");
      } catch (e) {
        setLoad({ error: e instanceof Error ? e.message : "The receipt couldn't be fetched." });
      }
    },
    [api, address],
  );

  /** The kept receipt for a line of history, if this browser has it. */
  const receiptFor = useCallback(
    (item: activity.ActivityItem) => (item.kind === "cashout" && item.counterparty ? receipts[cashout.receiptKey(item.counterparty)] : undefined),
    [receipts],
  );

  /** Whether tapping the line can show a receipt at all. */
  const opens = useCallback(
    (item: activity.ActivityItem) => cashout.isReceivedDollar(item) || (item.kind === "cashout" && item.counterparty !== null && (canSign || receiptFor(item) !== undefined)),
    [canSign, receiptFor],
  );

  const show = useCallback(
    (item: activity.ActivityItem) => {
      if (cashout.isReceivedDollar(item)) return setReceived(item);
      if (!item.counterparty) return;
      const kept = receiptFor(item);
      setOpen({ key: cashout.receiptKey(item.counterparty), digest: item.digest });
      setLoad("idle");
      // A finished one can't change. Anything else is worth one fresh look.
      if (canSign && (!kept || !cashout.isTerminal(kept.status))) void fetchReceipt(kept);
    },
    [receiptFor, canSign, fetchReceipt],
  );

  const close = useCallback(() => setOpen(null), []);
  const order = open ? receipts[open.key] : undefined;
  const unfinished = order !== undefined && !cashout.isTerminal(order.status);

  // Onto the page itself: the history cards are animated, and a sheet inside one would be stuck inside it.
  const cashoutSheet = open === null ? null : createPortal(
    <Sheet open onClose={close} label="Receipt">
      {order ? (
        <div className="pb-1">
          <CashoutReceipt key={order.id} order={order} network={network} />
          {unfinished && canSign ? (
            <div className="mt-2 text-center">
              <Button size="sm" variant="outline" disabled={load === "loading"} onClick={() => void fetchReceipt(order)}>
                {load === "loading" ? <Spinner /> : null} Check again
              </Button>
            </div>
          ) : null}
          {typeof load === "object" ? <p className="mt-2 text-center text-sm text-danger">{load.error}</p> : null}
        </div>
      ) : load === "loading" ? (
        <RowsSkeleton rows={4} />
      ) : (
        <div className="space-y-3 p-4 text-center">
          <p className="text-sm text-ink-soft">{typeof load === "object" ? load.error : "This cash-out's receipt couldn't be found."}</p>
          {canSign ? (
            <Button size="sm" onClick={() => void fetchReceipt(undefined)}>
              Try again
            </Button>
          ) : null}
          <p>
            <a href={wallet.explorerTxUrl(network, open.digest)} target="_blank" rel="noreferrer" className="text-[13px] font-bold text-ink-faint hover:underline">
              View the transfer on Sui
            </a>
          </p>
        </div>
      )}
    </Sheet>,
    document.body,
  );

  const receivedSheet =
    received === null
      ? null
      : createPortal(
          <Sheet open onClose={() => setReceived(null)} label="Receipt">
            <ReceivedReceipt key={received.digest} item={received} network={network} />
          </Sheet>,
          document.body,
        );
  const sheet = (
    <>
      {cashoutSheet}
      {receivedSheet}
    </>
  );

  return { receiptFor, opens, show, sheet };
}
