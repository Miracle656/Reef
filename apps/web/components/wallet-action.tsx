"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { wallet } from "@umbra/core";
import { AppShell } from "./app-shell";
import { FormSkeleton } from "./skeleton";
import { Card } from "./ui";
import { WalletCashout } from "./wallet-cashout";
import { WalletReceive } from "./wallet-receive";
import { WalletSend } from "./wallet-send";
import { useCashoutInfo } from "@/lib/cashout";
import { walletConfig } from "@/lib/config";
import { useUsdPrices, useWalletBalances, useWalletOwner } from "@/lib/wallet";
import type { WalletPanel } from "@/lib/wallet-nav";

// The swap screen brings the DeepBook SDK with it, so it is fetched only on its own page.
const WalletSwap = dynamic(() => import("./wallet-swap").then((m) => m.WalletSwap), {
  ssr: false,
  loading: () => <FormSkeleton />,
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

  // Nobody signed in: the wallet home deals with that.
  useEffect(() => {
    if (mounted && (!walletConfig || !address)) router.replace("/wallet");
  }, [mounted, address, router]);

  // Keep the development preview's `?as=` when moving between wallet pages.
  const keep = mounted && viewOnly ? window.location.search : "";

  if (!mounted || !walletConfig || !address) {
    return (
      <AppShell bare>
        <div className="mx-auto max-w-xl space-y-4 pb-4">
          <div className="h-11" />
          <FormSkeleton />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-4 pb-4">
        <div className="relative flex h-11 items-center justify-center">
          <Link href={`/wallet${keep}`} aria-label="Back to wallet" className="absolute left-0 grid h-11 w-11 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
          </Link>
          <h1 className="text-[17px] font-bold">{TITLE[action]}</h1>
        </div>
        <div className="reef-rise">
          <WalletActionBody action={action} address={address} viewOnly={viewOnly} />
        </div>
      </div>
    </AppShell>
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
  if (!walletConfig) return null;
  const keep = viewOnly ? window.location.search : "";

  const canSwap = walletConfig.network === wallet.SWAP_NETWORK;
  const suiHeld = balances.data?.find((b) => b.coin.symbol === "SUI")?.total ?? 0n;
  const cashoutOn = cashoutInfo.data?.available ? cashoutInfo.data : null;

  let body: React.ReactNode;
  if (action === "receive") body = <WalletReceive address={address} config={walletConfig} />;
  else if (balances.isError) {
    body = (
      <Card className="p-5">
        <p className="text-sm text-ink-soft">
          Couldn&apos;t load your wallet.{" "}
          <button type="button" className="font-semibold underline" onClick={() => balances.refetch()}>
            Try again
          </button>
        </p>
      </Card>
    );
  } else if (!balances.data) body = <FormSkeleton />;
  else if (action === "send") body = <WalletSend address={address} config={walletConfig} balances={balances.data} viewOnly={viewOnly} />;
  else if (action === "swap") {
    body = canSwap ? (
      <WalletSwap address={address} config={walletConfig} balances={balances.data} price={prices.data?.SUI} viewOnly={viewOnly} />
    ) : (
      <Card className="p-5">
        <p className="text-sm text-ink-soft">Swapping isn&apos;t available on this network.</p>
      </Card>
    );
  } else if (cashoutInfo.isLoading) body = <FormSkeleton />;
  else {
    body = cashoutOn ? (
      <WalletCashout
        address={address}
        config={walletConfig}
        balances={balances.data}
        info={cashoutOn}
        viewOnly={viewOnly}
        onSwap={canSwap && suiHeld > 0n ? () => router.push(`/wallet/swap${keep}`) : undefined}
      />
    ) : (
      <Card className="p-5">
        <p className="text-sm text-ink-soft">Cash-out isn&apos;t available for this wallet right now.</p>
      </Card>
    );
  }

  return <>{body}</>;
}
