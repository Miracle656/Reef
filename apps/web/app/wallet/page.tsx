"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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
function PlusIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" {...stroke} strokeWidth="2.6">
      <path d="M12 5v14M5 12h14" />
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

/** Concentric rings in a corner of a tile: the one piece of decoration the screen has. */
function Rings({ className }: { className: string }) {
  return (
    <span aria-hidden className={`pointer-events-none absolute grid place-items-center ${className}`}>
      <span className="absolute h-44 w-44 rounded-full border-2 border-current opacity-[0.10]" />
      <span className="absolute h-32 w-32 rounded-full border-2 border-current opacity-[0.16]" />
      <span className="absolute h-20 w-20 rounded-full border-2 border-current opacity-[0.24]" />
      <span className="absolute h-9 w-9 rounded-full border-2 border-current opacity-[0.32]" />
    </span>
  );
}

const TILE = "lift relative overflow-hidden rounded-[26px] wtile border-2 border-ink text-left disabled:pointer-events-none disabled:opacity-50";

/** One of the small action tiles: a round icon on top, the name underneath. */
function Tile({
  label,
  hint,
  icon,
  tone,
  chip,
  active,
  ...props
}: {
  label: string;
  hint?: string;
  icon: ReactNode;
  /** tile background + text */
  tone: string;
  /** the round icon's background + colour */
  chip: string;
  active: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-expanded={active} className={`${TILE} flex min-h-[92px] flex-col justify-between p-4 ${tone} ${active ? "ring-4 ring-[color:color-mix(in_srgb,var(--accent)_45%,transparent)]" : ""}`} {...props}>
      <span className={`grid h-10 w-10 place-items-center rounded-full ${chip}`}>{icon}</span>
      <span className="mt-3 block">
        <span className="block text-[17px] font-black leading-tight tracking-tight">{label}</span>
        {hint ? <span className="mt-0.5 block text-xs opacity-70">{hint}</span> : null}
      </span>
    </button>
  );
}

type Panel = WalletPanel | null;

export default function WalletPage() {
  // The signed-in account lives in the browser: render wallet state after mount.
  const [mounted, setMounted] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [hidden, setHidden] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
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

  // The panel opens under the tiles; bring it into view so a tap visibly does something.
  useEffect(() => {
    if (panel) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [panel]);

  const { address, viewOnly } = useWalletOwner();
  const balances = useWalletBalances(address);
  const prices = useUsdPrices();
  const cashoutInfo = useCashoutInfo(address);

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
  const toggle = (next: WalletPanel) => setPanel((p) => (p === next ? null : next));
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
  const [whole, cents] = value ? wallet.formatAmount(value.total, 6).split(".") : ["—", undefined];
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

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-3 pb-4">
        {/* ---- who, and the address to copy ---- */}
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-[17px] font-black text-on-ink">R</span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-[13px] text-ink-faint">{test ? "Test money on Sui testnet" : "Your ReeF wallet"}</p>
            <p className="flex items-center gap-1.5 font-mono text-[15px] font-bold">
              {address.slice(0, 6)}…{address.slice(-4)}
              <CopyButton value={address} />
            </p>
          </div>
          {viewOnly ? <Badge>Preview, read-only</Badge> : null}
          <button
            type="button"
            onClick={theme.toggle}
            aria-label={theme.dark ? "Switch to light" : "Switch to dark"}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink"
          >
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

        {/* ---- the balance ---- */}
        <div className="relative overflow-hidden rounded-[26px] wtile border-2 border-ink wglow-blue bg-accent p-5 text-on-accent dark:bg-surface dark:text-ink">
          <Rings className="-right-6 top-1/2 h-0 w-0 -translate-x-16 dark:text-accent" />
          <div className="relative flex items-start justify-between gap-3">
            <button type="button" onClick={toggleHidden} aria-pressed={hidden} className="flex items-center gap-2 text-sm font-medium opacity-90 hover:opacity-100">
              Available to spend <EyeIcon off={hidden} />
            </button>
            <button
              type="button"
              onClick={() => toggle("receive")}
              className="lift inline-flex h-9 items-center gap-1.5 rounded-full wtile border-2 border-ink bg-surface px-3.5 text-sm font-bold text-ink"
            >
              <PlusIcon /> Add
            </button>
          </div>
          <p className="relative mt-3 flex items-start font-black leading-none tracking-tight" aria-label={hidden ? "Balance hidden" : undefined}>
            <span className="mt-1.5 text-[24px]">$</span>
            <span className="text-[56px]">{hidden ? "••••" : whole}</span>
            {!hidden && cents ? <span className="mt-1.5 text-[24px] opacity-90">.{cents}</span> : null}
          </p>
          {value && Object.keys(value.priced).length > 0 && !hidden ? (
            <p className="relative mt-2 text-[13px] opacity-90">
              {value.dollars > 0n ? `$${wallet.formatAmount(value.dollars, 6)} in dollars, plus your ` : "Your "}
              SUI at today&apos;s price (about ${wallet.formatAmount(prices.data?.SUI ?? 0n, 6, 4)} each).
            </p>
          ) : null}
          {value && value.unpriced.length > 0 ? (
            <p className="relative mt-2 text-[13px] opacity-90">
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
        </div>

        {empty && !viewOnly ? (
          <p className="px-1 text-[13px] leading-relaxed text-ink-soft">
            This wallet is empty. Tap Receive to get paid into it. If your money is in a wallet you made on another phone or computer, this is a
            different one: sign out in Profile, then choose &ldquo;I already have a wallet&rdquo;.
          </p>
        ) : null}

        {/* ---- what you can do: one big tile, two small ones, then cash-out across ---- */}
        <div className="grid grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => toggle("send")}
            aria-expanded={panel === "send"}
            disabled={!balances.data}
            className={`${TILE} col-span-3 flex min-h-[196px] wglow-blue-low flex-col justify-between bg-ink p-5 text-on-ink dark:bg-surface dark:text-ink ${panel === "send" ? "ring-4 ring-[color:color-mix(in_srgb,var(--accent)_45%,transparent)]" : ""}`}
          >
            <Rings className="right-12 top-1/2 h-0 w-0 dark:text-accent" />
            <span className="relative grid h-11 w-11 place-items-center rounded-full bg-accent text-on-accent">
              <SendIcon />
            </span>
            <span className="relative block">
              <span className="block text-[30px] font-black leading-none tracking-tight">Send</span>
              <span className="mt-1.5 block text-[13px] opacity-70">To any Sui address. Dollars go with no fee.</span>
            </span>
          </button>
          <div className="col-span-2 grid gap-3">
            <Tile
              label="Receive"
              icon={<ArrowDown />}
              tone="bg-[color:color-mix(in_srgb,var(--coral)_38%,var(--surface))] text-ink wglow-coral dark:bg-surface"
              chip="bg-coral text-[#15151a]"
              active={panel === "receive"}
              onClick={() => toggle("receive")}
            />
            {canSwap ? (
              <Tile label="Swap" icon={<SwapIcon />} tone="bg-surface text-ink wglow-aqua" chip="bg-aqua text-[#15151a]" active={panel === "swap"} onClick={() => toggle("swap")} />
            ) : null}
          </div>
        </div>

        {cashoutOn ? (
          <button
            type="button"
            onClick={() => toggle("cashout")}
            aria-expanded={panel === "cashout"}
            disabled={!balances.data}
            className={`${TILE} flex w-full items-center justify-between gap-4 bg-coral p-5 text-[#15151a] wglow-coral dark:bg-surface dark:text-ink ${panel === "cashout" ? "ring-4 ring-[color:color-mix(in_srgb,var(--accent)_45%,transparent)]" : ""}`}
          >
            <span className="block">
              <span className="block text-[22px] font-black leading-tight tracking-tight">Cash out</span>
              <span className="mt-1 block text-[13px] font-medium opacity-80">Naira, to your bank account</span>
            </span>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink dark:bg-coral dark:text-[#15151a]">
              <ArrowRight />
            </span>
          </button>
        ) : null}

        <div ref={panelRef} className="scroll-mt-4 empty:hidden">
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
        </div>

        {/* ---- what is in the wallet ---- */}
        <div className="rounded-[26px] wtile border-2 border-ink bg-surface p-2">
          <div className="flex items-end justify-between px-3 pb-1 pt-3">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-faint">Your coins</p>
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
                <Link key={b.coin.symbol} href={`/wallet/${b.coin.symbol.toLowerCase()}`} className="flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-[color:color-mix(in_srgb,var(--ink)_5%,transparent)]">
                  <CoinIcon symbol={b.coin.symbol} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] font-bold leading-tight">{b.coin.name}</p>
                    <p className="truncate text-xs text-ink-faint">
                      {b.coin.gasless ? "No fee to send" : each ? `$${wallet.formatAmount(each, 6, 4)} each` : b.coin.symbol}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[16px] font-bold leading-tight">{worth !== undefined ? `$${mask(wallet.formatAmount(worth, 6))}` : "—"}</p>
                    <p className="font-mono text-xs text-ink-faint">
                      {mask(wallet.formatAmount(b.total, b.coin.decimals, b.coin.stable ? 2 : 4))} {b.coin.symbol}
                    </p>
                  </div>
                </Link>
              );
            })
          )}
        </div>

        <WalletActivity address={address} config={walletConfig} hidden={hidden} />

        <p className="px-1 text-xs text-ink-faint">
          <a href={wallet.explorerAddressUrl(walletConfig.network, address)} target="_blank" rel="noreferrer" className="hover:underline">
            View this wallet on the Sui explorer
          </a>
        </p>
      </div>
    </AppShell>
  );
}
