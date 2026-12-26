"use client";

/**
 * Tapping a cash-out in Activity: its receipt, from what this browser kept, or
 * fetched from the server with one passkey confirmation.
 */
import { useCallback, useState } from "react";
import { cashout, wallet, type activity } from "@umbra/core";
import { useCashoutApi } from "@/lib/cashout";
import { useKeptReceipts } from "@/lib/kept-receipts";
import { useWalletExecute } from "@/lib/wallet";
import { CashoutReceipt } from "./cashout-receipt";
import { Job } from "./job";
import { Sheet } from "./sheet";
import { Bone } from "./skeleton";
import { Button, Spinner } from "./ui";

type Open = { key: string; digest: string };
type Load = "idle" | "loading" | { error: string };

export function useReceiptSheet(address: string, network: wallet.WalletNetwork) {
  const receipts = useKeptReceipts(address);
  const api = useCashoutApi();
  const { canSign } = useWalletExecute();
  const [open, setOpen] = useState<Open | null>(null);
  const [load, setLoad] = useState<Load>("idle");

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
  const opens = useCallback((item: activity.ActivityItem) => item.kind === "cashout" && item.counterparty !== null && (canSign || receiptFor(item) !== undefined), [canSign, receiptFor]);

  const show = useCallback(
    (item: activity.ActivityItem) => {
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

  const sheet = (
    <Sheet open={open !== null} onClose={close} label="Receipt">
      {open === null ? null : (
        <Job
          tone="cashout"
          title="Receipt"
          step={order ? "slip" : load === "loading" ? "loading" : "none"}
          top={
            order ? (
              <>
                <CashoutReceipt key={order.id} order={order} network={network} />
                {unfinished && canSign ? (
                  <div className="mt-2 text-center">
                    <Button variant="outline" disabled={load === "loading"} onClick={() => void fetchReceipt(order)}>
                      {load === "loading" ? <Spinner /> : null} Check again
                    </Button>
                  </div>
                ) : null}
                {typeof load === "object" ? <p className="mt-2 text-center text-[15px] font-bold text-danger">{load.error}</p> : null}
              </>
            ) : load === "loading" ? (
              <div role="status" aria-label="Loading" className="mx-auto w-full max-w-[390px]">
                <Bone className="h-[420px] w-full rounded-[26px]" />
                <Bone className="mt-4 h-14 w-full rounded-full" />
              </div>
            ) : (
              <div className="mt-auto">
                <p className="text-[34px] font-black leading-[1.02] tracking-[-0.04em] [text-wrap:balance]">{typeof load === "object" ? load.error : "This cash-out's receipt couldn't be found."}</p>
                <div className="mt-6 space-y-3">
                  {canSign ? (
                    <Button size="lg" className="w-full" onClick={() => void fetchReceipt(undefined)}>
                      Try again
                    </Button>
                  ) : null}
                  <a href={wallet.explorerTxUrl(network, open.digest)} target="_blank" rel="noreferrer" className="flex h-14 items-center justify-center rounded-full bg-black/10 text-base font-bold">
                    View the transfer on Sui
                  </a>
                </div>
              </div>
            )
          }
        />
      )}
    </Sheet>
  );

  return { receiptFor, opens, show, sheet };
}
