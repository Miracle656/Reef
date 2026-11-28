"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { wallet } from "@umbra/core";
import { AppShell } from "@/components/app-shell";
import { CoinIcon } from "@/components/coin-icon";
import { CopyButton } from "@/components/copy-button";
import { PasskeySignIn } from "@/components/passkey-sign-in";
import { SignInButton } from "@/components/sign-in-button";
import { Badge, Card, Spinner } from "@/components/ui";
import { WalletActivity } from "@/components/wallet-activity";
import { Sheet, Spark, Waves, useCountUp, useSuiDay } from "@/components/wallet-home";
import { WalletCashout } from "@/components/wallet-cashout";
import { WalletReceive } from "@/components/wallet-receive";
import { WalletSend } from "@/components/wallet-send";
import { useCashoutInfo } from "@/lib/cashout";
import { useTheme } from "@/lib/theme";
import { SIGN_IN, walletConfig } from "@/lib/config";
import { useUsdPrices, useWalletBalances, useWalletOwner } from "@/lib/wallet";
import { WALLET_OPEN_EVENT, type WalletPanel } from "@/lib/wallet-nav";

const HIDE_KEY = "reef:wallet:hide-balance";

// The swap screen brings the DeepBook SDK with it, so it is fetched only when opened.
const WalletSwap = dynamic(() => import("@/components/wallet-swap").then((m) => m.WalletSwap), {
  ssr: false,
  loading: () => (
    <Card className="p-5">
      <div className="flex items-center gap-2 text-sm text-ink-faint">
        <Spinner /> Loading…
      </div>
    </Card>
  ),
});

const stroke = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;
function ArrowDown() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" {...stroke} strokeWidth="2.4">
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  );
}
function SendIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" {...stroke} strokeWidth="2.2">
      <path d="M21 3 10.5 13.5" />
      <path d="M21 3l-6.5 18-4-7.5L3 9.5 21 3z" />
    </svg>
  );
}
function SwapIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" {...stroke} strokeWidth="2.3">
      <path d="M7 4 3 8l4 4" />
      <path d="M3 8h14" />
      <path d="m17 12 4 4-4 4" />
      <path d="M21 16H7" />
    </svg>
  );
}
function ArrowRight() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" {...stroke} strokeWidth="2.4">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" {...stroke} strokeWidth="2">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off ? <path d="M4 4l16 16" /> : null}
    </svg>
  );
}

type Panel = WalletPanel | null;

export default function WalletPage() {
  // The signed-in account lives in the browser: render wallet state after mount.
  const [mounted, setMounted] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [hidden, setHidden] = useState(false);
  const theme = useTheme();

  useEffect(() => {
    setMounted(true);
    try {
      setHidden(localStorage.getItem(HIDE_KEY) === "1");
    } catch {
      /* private window: the balance just shows */
    }
    // The bottom bar's middle button opens a panel: by ?open= from another page, by an event on this one.
    const fromUrl = new URLSearchParams(window.location.search).get("open");
    if (fromUrl === "send" || fromUrl === "receive" || fromUrl === "swap" || fromUrl === "cashout") {
      setPanel(fromUrl);
      // take only `open` back out of the address bar, leaving anything else there
      const rest = new URLSearchParams(window.location.search);
      rest.delete("open");
      window.history.replaceState(null, "", window.location.pathname + (rest.size ? `?${rest}` : ""));
    }
    const onOpen = (e: Event) => setPanel((e as CustomEvent<WalletPanel>).detail);
    window.addEventListener(WALLET_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(WALLET_OPEN_EVENT, onOpen);
  }, []);

  const { address, viewOnly } = useWalletOwner();
  const balances = useWalletBalances(address);
  const prices = useUsdPrices();
  const cashoutInfo = useCashoutInfo(address);
  const suiDay = useSuiDay(Boolean(address));
  // Hooks run on every render, so the count-up is asked before any early return.
  const total = balances.data && walletConfig ? wallet.walletValue(balances.data, prices.data).total : null;
  const counted = useCountUp(total);

  if (!walletConfig) {
    return (
      <AppShell title="Wallet">
        <Card className="p-5">
          <p className="text-sm text-ink-soft">The wallet isn&apos;t available here yet.</p>
        </Card>
      </AppShell>
    );
  }

  const test = walletConfig.network === "testnet";
  // Dollar coins at face value, plus SUI at its market price when there is one.
  const value = balances.data ? wallet.walletValue(balances.data, prices.data) : null;
  const suiHeld = balances.data?.find((b) => b.coin.symbol === "SUI")?.total ?? 0n;
  // Swapping SUI for dollars exists on mainnet only. The button is always there:
  // hiding it from a wallet with no SUI made the feature look missing.
  const canSwap = walletConfig.network === wallet.SWAP_NETWORK;
  // Nothing in the wallet at all. Usually a brand-new wallet, but also what someone sees after
  // making a second wallet on another device by mistake, so the page says which it could be.
  const empty = balances.data !== undefined && balances.data.every((b) => b.total === 0n);
  const cashoutOn = cashoutInfo.data?.available ? cashoutInfo.data : null;

  const toggleHidden = () => {
    setHidden((h) => {
      try {
        localStorage.setItem(HIDE_KEY, h ? "0" : "1");
      } catch {
        /* not remembered, still works */
      }
      return !h;
    });
  };
  const [whole, cents] = value ? wallet.formatAmount(counted ?? value.total, 6).split(".") : ["—", undefined];
  const mask = (text: string) => (hidden ? "••••" : text);

  if (!mounted || !address) {
    return (
      <AppShell title="Wallet" subtitle={test ? "Test money on Sui testnet" : undefined}>
        {!mounted ? (
          <div className="flex items-center gap-2 text-sm text-ink-faint">
            <Spinner /> Loading…
          </div>
        ) : (
          <Card className="p-6">
            <h2 className="text-lg font-bold">Your wallet</h2>
            <p className="mt-1 text-sm text-ink-soft">
              {SIGN_IN === "passkey" ? "Create a wallet, or open yours, to get paid and send money." : "Sign in to see your balance, get paid and send money."}
            </p>
            <div className="mt-4">{SIGN_IN === "passkey" ? <PasskeySignIn /> : <SignInButton />}</div>
          </Card>
        )}
      </AppShell>
    );
  }

  const close = () => setPanel(null);
  const day = suiDay.data;
  const dayMove = day && day.length > 1 ? ((day[day.length - 1]![1] - day[0]![1]) / day[0]![1]) * 100 : null;
  const rate = cashoutOn?.rate ?? null;
  // What the wallet's dollars come to in naira at today's rate: an estimate, like the rate itself.
  const naira = rate && value && value.dollars > 0n ? (Number(value.dollars) / 1e6) * rate : null;
  const ngn = (n: number, digits = 0) => `₦${n.toLocaleString("en-NG", { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
  const rise = (i: number) => ({ animationDelay: `${i * 70}ms` });

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-3 pb-4">
        {/* ---- the balance, on water ---- */}
        <section className="reef-hero reef-rise relative overflow-hidden rounded-[34px] px-5 pb-6 pt-5" style={rise(0)}>
          <Waves />
          <div className="relative flex items-center gap-2.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-[16px] font-black text-[#0a2a66]">R</span>
            <span className="flex min-w-0 items-center gap-1.5 rounded-full bg-white/15 py-1.5 pl-3 pr-2.5 font-mono text-[13px] font-bold backdrop-blur-md [&_button]:text-white/80">
              {address.slice(0, 6)}…{address.slice(-4)}
              <CopyButton value={address} />
            </span>
            <span className="flex-1" />
            {viewOnly ? <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md">Preview</span> : null}
            <button type="button" onClick={toggleHidden} aria-pressed={hidden} aria-label={hidden ? "Show amounts" : "Hide amounts"} className="grid h-10 w-10 place-items-center rounded-full bg-white/15 backdrop-blur-md">
              <EyeIcon off={hidden} />
            </button>
            <button type="button" onClick={theme.toggle} aria-label={theme.dark ? "Switch to light" : "Switch to dark"} className="grid h-10 w-10 place-items-center rounded-full bg-white/15 backdrop-blur-md">
              <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" {...stroke} strokeWidth="2">
                {theme.dark ? (
                  <>
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
                  </>
                ) : (
                  <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />
                )}
              </svg>
            </button>
          </div>

          <p className="relative mt-8 font-mono text-[11px] font-bold uppercase tracking-[0.22em] opacity-80">{test ? "Test money · available" : "Available to spend"}</p>
          <p className="relative mt-2 flex items-start font-black leading-[0.9] tracking-[-0.04em]" aria-label={hidden ? "Balance hidden" : undefined}>
            <span className="mt-2 text-[30px] opacity-90">$</span>
            <span className="text-[84px]">{hidden ? "•••" : whole}</span>
            {!hidden && cents ? <span className="mt-2 text-[30px] opacity-90">.{cents}</span> : null}
          </p>
          {value && Object.keys(value.priced).length > 0 && !hidden ? (
            <p className="relative mt-3 text-[13px] opacity-90">
              {value.dollars > 0n ? `$${wallet.formatAmount(value.dollars, 6)} in dollars, plus your ` : "Your "}
              SUI at today&apos;s price (about ${wallet.formatAmount(prices.data?.SUI ?? 0n, 6, 4)} each).
            </p>
          ) : null}
          {value && value.unpriced.length > 0 ? (
            <p className="relative mt-3 text-[13px] opacity-90">
              Not counting your {value.unpriced.map((b) => `${mask(wallet.formatAmount(b.total, b.coin.decimals, 4))} ${b.coin.symbol}`).join(" and ")}:
              {prices.isLoading ? " its price is loading." : " its price isn't available right now."}
            </p>
          ) : null}
          {balances.isError ? (
            <p className="relative mt-3 text-sm font-medium">
              Couldn&apos;t load your balance.{" "}
              <button type="button" className="font-bold underline" onClick={() => balances.refetch()}>
                Try again
              </button>
            </p>
          ) : null}

          <div className="relative mt-7 grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => setPanel("receive")} className="lift inline-flex h-14 items-center justify-center gap-2 rounded-full bg-white text-[16px] font-black text-[#0b0b0f]">
              <ArrowDown /> Receive
            </button>
            <button type="button" onClick={() => setPanel("send")} disabled={!balances.data} className="lift inline-flex h-14 items-center justify-center gap-2 rounded-full bg-[#0b0b0f] text-[16px] font-black text-white disabled:opacity-60">
              <SendIcon /> Send
            </button>
          </div>
        </section>

        {empty && !viewOnly ? (
          <p className="px-1 text-[13px] leading-relaxed text-ink-soft">
            This wallet is empty. Tap Receive to get paid into it. If your money is in a wallet you made on another phone or computer, this is a
            different one: sign out in Profile, then choose &ldquo;I already have a wallet&rdquo;.
          </p>
        ) : null}

        {/* ---- today's two numbers: what a dollar is in naira, what SUI is in dollars ---- */}
        <div className="grid grid-cols-2 gap-3">
          {cashoutOn ? (
            <button
              type="button"
              onClick={() => setPanel("cashout")}
              disabled={!balances.data}
              className={`reef-rise wtile lift relative flex min-h-[168px] flex-col justify-between overflow-hidden rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4 text-left ${canSwap ? "" : "col-span-2"}`}
              style={rise(1)}
            >
              <span className="flex items-center justify-between">
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Naira today</span>
                <span className="h-2 w-2 rounded-full bg-[#16c784] reef-pulse" aria-hidden />
              </span>
              <span className="block">
                <span className="block text-[30px] font-black leading-none tracking-tight">{rate ? ngn(rate) : "Cash out"}</span>
                <span className="mt-1.5 block text-xs text-ink-soft">{rate ? (naira && !hidden ? `per $1 · yours ≈ ${ngn(naira)}` : "for every $1") : "Naira, to your bank account"}</span>
              </span>
              <span className="flex items-center justify-between text-sm font-black">
                Cash out
                <span className="grid h-9 w-9 place-items-center rounded-full bg-coral text-[#15151a]">
                  <ArrowRight />
                </span>
              </span>
            </button>
          ) : null}
          {canSwap ? (
            <button
              type="button"
              onClick={() => setPanel("swap")}
              className={`reef-rise wtile lift relative flex min-h-[168px] flex-col justify-between overflow-hidden rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4 text-left ${cashoutOn ? "" : "col-span-2"}`}
              style={rise(2)}
            >
              <span className="flex items-center justify-between">
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">SUI today</span>
                {dayMove !== null ? <span className={`text-xs font-bold ${dayMove >= 0 ? "text-[#16c784]" : "text-danger"}`}>{`${dayMove >= 0 ? "+" : ""}${dayMove.toFixed(2)}%`}</span> : null}
              </span>
              <span className="block">
                <span className="block text-[30px] font-black leading-none tracking-tight">{prices.data?.SUI ? `$${wallet.formatAmount(prices.data.SUI, 6, 4)}` : "Swap"}</span>
                {day ? <Spark points={day} className={`mt-2 h-8 w-full ${dayMove !== null && dayMove < 0 ? "text-danger" : "text-accent"}`} /> : <span className="mt-1.5 block text-xs text-ink-soft">SUI to dollars</span>}
              </span>
              <span className="flex items-center justify-between text-sm font-black">
                Swap to USDC
                <span className="grid h-9 w-9 place-items-center rounded-full bg-aqua text-[#15151a]">
                  <SwapIcon />
                </span>
              </span>
            </button>
          ) : null}
        </div>

        {/* ---- what is in the wallet ---- */}
        <div className="reef-rise wtile rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-2" style={rise(3)}>
          <div className="flex items-end justify-between px-3 pb-1 pt-3">
            <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Your coins</p>
            {test ? <Badge>Test money</Badge> : null}
          </div>
          {balances.isLoading ? (
            <div className="flex items-center gap-2 p-4 text-sm text-ink-faint">
              <Spinner /> Loading your coins…
            </div>
          ) : (
            (balances.data ?? []).map((b) => {
              const each = b.coin.symbol === "SUI" ? prices.data?.SUI : undefined;
              const worth = b.coin.stable ? (b.total * 1_000_000n) / 10n ** BigInt(b.coin.decimals) : value?.priced[b.coin.symbol];
              return (
                <Link key={b.coin.symbol} href={`/wallet/${b.coin.symbol.toLowerCase()}`} className="flex items-center gap-3 rounded-[20px] px-3 py-3 transition-colors hover:bg-[color:color-mix(in_srgb,var(--ink)_5%,transparent)]">
                  <CoinIcon symbol={b.coin.symbol} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] font-bold leading-tight">{b.coin.name}</p>
                    <p className="truncate text-xs text-ink-faint">{b.coin.gasless ? "No fee to send" : each ? `$${wallet.formatAmount(each, 6, 4)} each` : b.coin.symbol}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[16px] font-bold leading-tight">{worth !== undefined ? `$${mask(wallet.formatAmount(worth, 6))}` : "—"}</p>
                    <p className="font-mono text-xs text-ink-faint">
                      {mask(wallet.formatAmount(b.total, b.coin.decimals, b.coin.stable ? 2 : 4))} {b.coin.symbol}
                    </p>
                  </div>
                  <svg className="h-4 w-4 shrink-0 text-ink-faint" viewBox="0 0 24 24" {...stroke} strokeWidth="2.4" aria-hidden>
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </Link>
              );
            })
          )}
        </div>

        <div className="reef-rise" style={rise(4)}>
          <WalletActivity address={address} config={walletConfig} hidden={hidden} preview={4} />
        </div>

        <p className="px-1 text-xs text-ink-faint">
          <a href={wallet.explorerAddressUrl(walletConfig.network, address)} target="_blank" rel="noreferrer" className="hover:underline">
            View this wallet on the Sui explorer
          </a>
        </p>
      </div>

      {/* ---- every action opens in a sheet ---- */}
      <Sheet open={panel !== null} onClose={close} label={panel ?? "panel"}>
        {panel === "receive" ? <WalletReceive address={address} config={walletConfig} /> : null}
        {panel === "send" && balances.data ? <WalletSend address={address} config={walletConfig} balances={balances.data} viewOnly={viewOnly} /> : null}
        {panel === "swap" && balances.data && canSwap ? (
          <WalletSwap address={address} config={walletConfig} balances={balances.data} price={prices.data?.SUI} viewOnly={viewOnly} />
        ) : null}
        {panel === "cashout" && balances.data && cashoutOn ? (
          <WalletCashout
            address={address}
            config={walletConfig}
            balances={balances.data}
            info={cashoutOn}
            viewOnly={viewOnly}
            onSwap={canSwap && suiHeld > 0n ? () => setPanel("swap") : undefined}
          />
        ) : null}
        {panel !== null && panel !== "receive" && !balances.data ? (
          <div className="flex items-center gap-2 p-5 text-sm text-ink-faint">
            <Spinner /> Loading your wallet…
          </div>
        ) : null}
      </Sheet>
    </AppShell>
  );
}
