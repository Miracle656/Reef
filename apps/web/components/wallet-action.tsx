"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { wallet } from "@umbra/core";
import { JobPage, JobSkeleton, JobStuck } from "./job";
import { Door } from "./signed-out";
import { WalletCashout } from "./wallet-cashout";
import { WalletReceive } from "./wallet-receive";
import { WalletSend } from "./wallet-send";
import { useCashoutInfo, type CashoutInfo } from "@/lib/cashout";
import { walletConfig } from "@/lib/config";
import { useUsdPrices, useWalletBalances, useWalletOwner } from "@/lib/wallet";
import type { WalletPanel } from "@/lib/wallet-nav";

// The swap screen brings the DeepBook SDK with it, so it is fetched only on its own page.
const WalletSwap = dynamic(() => import("./wallet-swap").then((m) => m.WalletSwap), {
  ssr: false,
  loading: () => <JobSkeleton tone="swap" title="Swap" />,
});

const TITLE: Record<WalletPanel, string> = { send: "Send", receive: "Receive", swap: "Swap", cashout: "Cash out" };

/**
 * One of the wallet's actions on a page of its own: /wallet/send,
 * /wallet/receive, /wallet/swap, /wallet/cashout. A page can be linked to,
 * reloaded and left with the back button, which a panel on the home couldn't.
 */
export function WalletAction({ action }: { action: WalletPanel }) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const { address, viewOnly } = useWalletOwner();

  // No wallet on this site at all: its home says so.
  useEffect(() => {
    if (!walletConfig) router.replace("/wallet");
  }, [router]);

  // Keep the development preview's `?as=` when moving between wallet pages.
  const keep = mounted && viewOnly ? window.location.search : "";

  if (mounted && walletConfig && !address) return <Door to={action} />;
  return (
    <JobPage href={`/wallet${keep}`}>
      {!mounted || !walletConfig || !address ? <JobSkeleton tone={action} title={TITLE[action]} /> : <WalletActionBody action={action} address={address} viewOnly={viewOnly} />}
    </JobPage>
  );
}

/**
 * What an action shows, without the page around it: the same form on
 * /wallet/send and in the sheet that rises over the wallet home.
 */
export function WalletActionBody({ action, address, viewOnly }: { action: WalletPanel; address: string; viewOnly: boolean }) {
  const router = useRouter();
  const balances = useWalletBalances(address);
  const prices = useUsdPrices();
  const cashoutInfo = useCashoutInfo(address);
  const live = useRef<Extract<CashoutInfo, { available: true }> | null>(null);
  if (!walletConfig) return null;
  const keep = viewOnly ? window.location.search : "";

  const canSwap = walletConfig.network === wallet.SWAP_NETWORK;
  const suiHeld = balances.data?.find((b) => b.coin.symbol === "SUI")?.total ?? 0n;
  // Switched off while somebody is half-way: what they started stays in front of them.
  if (cashoutInfo.data?.available) live.current = cashoutInfo.data;
  const cashoutOn = live.current;

  const loading = <JobSkeleton tone={action} title={TITLE[action]} />;

  if (action === "receive") return <WalletReceive address={address} config={walletConfig} />;
  // A refresh that fails keeps what was read before: a form being filled in must not vanish.
  if (!balances.data) {
    return balances.isError ? (
      <JobStuck tone={action} title={TITLE[action]} onRetry={() => void balances.refetch()}>
        Couldn&apos;t load your wallet.
      </JobStuck>
    ) : (
      loading
    );
  }
  if (action === "send") return <WalletSend address={address} config={walletConfig} balances={balances.data} viewOnly={viewOnly} />;
  if (action === "swap") {
    return canSwap ? (
      <WalletSwap address={address} config={walletConfig} balances={balances.data} price={prices.data?.SUI} viewOnly={viewOnly} />
    ) : (
      <JobStuck tone="swap" title="Swap">
        Swapping isn&apos;t available on this network.
      </JobStuck>
    );
  }
  if (cashoutInfo.isLoading) return loading;
  return cashoutOn ? (
    <WalletCashout
      address={address}
      config={walletConfig}
      balances={balances.data}
      info={cashoutOn}
      viewOnly={viewOnly}
      onSwap={canSwap && suiHeld > 0n ? () => router.push(`/wallet/swap${keep}`) : undefined}
    />
  ) : (
    <JobStuck tone="cashout" title="Cash out">
      Cash-out isn&apos;t available for this wallet right now.
    </JobStuck>
  );
}
