"use client";

/**
 * Dollars that came in, as a picture to keep or share: the amount over rising
 * water with the sender written on it. The words come from `@umbra/core`
 * `cashout.receivedCardOf`, which the phone app uses too.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { cashout, wallet, type activity } from "@umbra/core";
import { animateReceivedPicture, drawReceivedPicture } from "@/lib/share-picture";
import { SharePanel } from "./share-panel";

/** The sender's `.sui` name, if they have set one. Names are a mainnet thing here. */
function useSenderName(address: string | null, network: wallet.WalletNetwork) {
  return useQuery({
    queryKey: ["sui-name", address],
    enabled: network === "mainnet" && address !== null,
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<string | null> => {
      const res = await fetch(`/api/wrapped/who?q=${address}`);
      // no name is not worth an error: the short address says who it was
      return res.ok ? (((await res.json()) as { name?: string | null }).name ?? null) : null;
    },
  });
}

export function ReceivedReceipt({ item, network }: { item: activity.ActivityItem; network: wallet.WalletNetwork }) {
  const [hideSender, setHideSender] = useState(false);
  const name = useSenderName(item.counterparty, network);
  const card = cashout.receivedCardOf(item, { senderName: name.data ?? null, hideSender });
  if (!card) return null;

  return (
    <div className="mx-auto w-full max-w-[390px] space-y-3 pb-1">
      <SharePanel
        card={card}
        draw={drawReceivedPicture}
        play={animateReceivedPicture}
        fileStem={card.fileStem}
        summary={card.summary}
        waiting={name.isLoading}
        hide={{ label: "Hide sender and transaction ID", checked: hideSender, onChange: setHideSender }}
      />
      <p className="text-center">
        <a href={wallet.explorerTxUrl(network, item.digest)} target="_blank" rel="noreferrer" className="text-[13px] font-bold text-ink-faint hover:underline">
          View the transfer on Sui
        </a>
      </p>
    </div>
  );
}
