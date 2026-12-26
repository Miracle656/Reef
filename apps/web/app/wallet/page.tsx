"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { wallet } from "@umbra/core";
import { AppShell } from "@/components/app-shell";
import { CoinIcon } from "@/components/coin-icon";
import { CopyButton } from "@/components/copy-button";
import { PasskeySignIn } from "@/components/passkey-sign-in";
import { ReefMark } from "@/components/reef-mark";
import { PageSkeleton, RowsSkeleton } from "@/components/skeleton";
import { Badge, Card } from "@/components/ui";
import { WalletActivity } from "@/components/wallet-activity";
import { RollingText, dotted, zeroed } from "@/components/rolling";
import { WalletActionBody } from "@/components/wallet-action";
import { WalletDoneContext, takeJustNow } from "@/components/wallet-done";
import { Sheet, Spark, Waves, useSuiDay } from "@/components/wallet-home";
import { useCashoutInfo } from "@/lib/cashout";
import { useOnrampInfo } from "@/lib/onramp";
import { useTheme } from "@/lib/theme";
import { walletConfig } from "@/lib/config";
import { useUsdPrices, useWalletBalances, useWalletOwner } from "@/lib/wallet";
import type { WalletPanel } from "@/lib/wallet-nav";

const HIDE_KEY = "reef:wallet:hide-balance";
const LAST_KEY = "reef:wallet:last-total";

/** The actions short enough to happen in a sheet over the home. Cashing out is a longer road and keeps its page. */
type SheetAction = "send" | "receive" | "swap";
const isSheetAction = (v: string): v is SheetAction => v === "send" || v === "receive" || v === "swap";
const SHEET_LABEL: Record<SheetAction, string> = { send: "Send", receive: "Receive", swap: "Swap" };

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

export default function WalletPage() {
  // The signed-in account lives in the browser: render wallet state after mount.
  const [mounted, setMounted] = useState(false);
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  const theme = useTheme();

  useEffect(() => {
    setMounted(true);
    try {
      setHidden(localStorage.getItem(HIDE_KEY) === "1");
    } catch {
      /* private window: the balance just shows */
    }
    // Old links opened an action with ?open=; each action is a page now.
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("open");
    if (wanted === "send" || wanted === "receive" || wanted === "swap" || wanted === "cashout") {
      params.delete("open");
      router.replace(`/wallet/${wanted}${params.size ? `?${params}` : ""}`);
    }
  }, [router]);

  const { address, viewOnly } = useWalletOwner();
  const balances = useWalletBalances(address);
  const prices = useUsdPrices();
  const cashoutInfo = useCashoutInfo(address);
  const onrampInfo = useOnrampInfo(address);
  const suiDay = useSuiDay(Boolean(address));
  // Hooks run on every render, so the count-up is asked before any early return.
  const total = balances.data && walletConfig ? wallet.walletValue(balances.data, prices.data).total : null;
  // What the balance read the last time this page showed it, so a change made elsewhere (a send, a swap)
  // is seen happening on the way back; and the line that says what that change was.
  const [lastShown, setLastShown] = useState<string | null>(null);
  const [justNow, setJustNow] = useState<string | null>(null);
  const justTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showJust = useCallback((line: string) => {
    clearTimeout(justTimer.current);
    setJustNow(line);
    justTimer.current = setTimeout(() => setJustNow(null), 9000);
  }, []);
  useEffect(() => {
    try {
      setLastShown(sessionStorage.getItem(LAST_KEY));
    } catch {
      /* no storage: the balance rolls up from zero */
    }
    const line = takeJustNow();
    if (line) showJust(line);
    return () => clearTimeout(justTimer.current);
  }, [showJust]);

  // Send, Receive and Swap rise as a sheet over this page. The address bar gets #send (and so on), so
  // the back button closes the sheet and a link can open one. Each still has a page of its own.
  const [sheet, setSheet] = useState<SheetAction | null>(null);
  const pushed = useRef(false);
  useEffect(() => {
    const sync = () => {
      const wanted = window.location.hash.slice(1);
      setSheet(isSheetAction(wanted) ? wanted : null);
      if (!isSheetAction(wanted)) pushed.current = false;
    };
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  const closeSheet = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    setSheet(null);
  }, []);
  const doneInSheet = useCallback(
    (line: string) => {
      closeSheet();
      showJust(line);
    },
    [closeSheet, showJust],
  );
  useEffect(() => {
    if (total === null || !address) return;
    try {
      sessionStorage.setItem(LAST_KEY, `${address}:${wallet.formatAmount(total, 6)}`);
    } catch {
      /* nothing to remember it in */
    }
  }, [total, address]);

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
  const shownTotal = value ? wallet.formatAmount(value.total, 6) : null;
  // Roll from what this wallet's balance last read here, or from zero the first time.
  const before = lastShown?.startsWith(`${address}:`) ? lastShown.slice(address!.length + 1) : null;
  const [whole, cents] = shownTotal ? shownTotal.split(".") : ["—", undefined];
  const [wholeFrom, centsFrom] = (before ?? (shownTotal ? zeroed(shownTotal) : "")).split(".");
  const mask = (text: string) => (hidden ? "••••" : text);

  if (!mounted || !address) {
    return (
      <AppShell title="Wallet" subtitle={test ? "Test money on Sui testnet" : undefined}>
        {!mounted ? (
          <PageSkeleton />
        ) : (
          <Card className="p-6">
            <h2 className="text-lg font-bold">Your wallet</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Create a wallet, or open yours, to get paid and send money.
            </p>
            <div className="mt-4"><PasskeySignIn /></div>
          </Card>
        )}
      </AppShell>
    );
  }

  // Each action has its own page. (The development preview's ?as= rides along.)
  const open = (action: WalletPanel) => {
    if (!isSheetAction(action)) return router.push(`/wallet/${action}${viewOnly ? window.location.search : ""}`);
    window.history.pushState(null, "", `#${action}`);
    pushed.current = true;
    setSheet(action);
  };
  const day = suiDay.data;
  const dayMove = day && day.length > 1 ? ((day[day.length - 1]![1] - day[0]![1]) / day[0]![1]) * 100 : null;
  const rate = cashoutOn?.rate ?? null;
  // What the wallet's dollars come to in naira at today's rate: an estimate, like the rate itself.
  const naira = rate && value && value.dollars > 0n ? (Number(value.dollars) / 1e6) * rate : null;
  const ngn = (n: number, digits = 0) => `₦${n.toLocaleString("en-NG", { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
  const rise = (i: number) => ({ animationDelay: `${i * 70}ms` });

  return (
    <AppShell bare>
      {/* A phone gets one column. A wide screen gets two: the money and what to do with it on the
          left, what is held and what has happened on the right. */}
      <div className="mx-auto max-w-xl pb-4 lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start lg:gap-4">
        <div className="space-y-3">
        {/* ---- the balance, on water ---- */}
        <section className="reef-hero reef-rise relative overflow-hidden rounded-[34px] px-5 pb-6 pt-5" style={rise(0)}>
          <Waves />
          <div className="relative flex items-center gap-2.5">
            <ReefMark size={36} tone="white" className="shrink-0" />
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
            {value ? (
              <RollingText key={address} className="text-[84px]" text={hidden ? dotted(whole!) : whole!} from={hidden ? undefined : wholeFrom || undefined} />
            ) : (
              <span className="text-[84px]">—</span>
            )}
            {value && cents ? (
              <span className="mt-2 flex text-[30px] opacity-90">
                .<RollingText key={address} text={hidden ? dotted(cents) : cents} from={hidden ? undefined : centsFrom || undefined} />
              </span>
            ) : null}
          </p>
          {justNow ? (
            <p role="status" className="reef-rise relative mt-3 inline-flex items-center gap-2 rounded-full bg-white/15 py-1.5 pl-2 pr-3.5 text-[13px] font-semibold backdrop-blur-md">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-[#16c784]">
                <svg className="h-3 w-3" viewBox="0 0 24 24" {...stroke} strokeWidth="3.4" aria-hidden>
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              {justNow}
            </p>
          ) : null}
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
            <button type="button" onClick={() => open("receive")} className="lift inline-flex h-14 items-center justify-center gap-2 rounded-full bg-white text-[16px] font-black text-[#0b0b0f]">
              <ArrowDown /> Receive
            </button>
            <button type="button" onClick={() => open("send")} disabled={!balances.data} className="lift inline-flex h-14 items-center justify-center gap-2 rounded-full bg-[#0b0b0f] text-[16px] font-black text-white disabled:opacity-60">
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
              onClick={() => open("cashout")}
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
              onClick={() => open("swap")}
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

        {/* ---- add money: naira by bank transfer, shown only where it is switched on ---- */}
        {onrampInfo.data?.available ? (
          <Link
            href={`/wallet/add${viewOnly ? window.location.search : ""}`}
            className="reef-rise wtile lift flex items-center justify-between gap-4 rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4"
            style={rise(3)}
          >
            <span className="block">
              <span className="block font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Add money</span>
              <span className="mt-1.5 block text-[20px] font-black leading-tight tracking-tight">Top up from your bank</span>
              <span className="mt-1 block text-xs text-ink-soft">Pay naira by bank transfer. Dollars land in this wallet.</span>
            </span>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
              <ArrowRight />
            </span>
          </Link>
        ) : null}

        {/* ---- earn: lend the dollars out (mainnet only) ---- */}
        {walletConfig.network === "mainnet" ? (
          <Link
            href={`/wallet/earn${viewOnly ? window.location.search : ""}`}
            className="reef-rise wtile lift flex items-center justify-between gap-4 rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4"
            style={rise(3)}
          >
            <span className="block">
              <span className="block font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Earn</span>
              <span className="mt-1.5 block text-[20px] font-black leading-tight tracking-tight">Put your dollars to work</span>
              <span className="mt-1 block text-xs text-ink-soft">Lend them on NAVI for a rate that moves. Take them back when you like.</span>
            </span>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#16c784] text-[#04240f]">
              <ArrowRight />
            </span>
          </Link>
        ) : null}

        {/* ---- claim links: money for someone who may have no wallet ---- */}
        <Link
          href={`/wallet/link${viewOnly ? window.location.search : ""}`}
          className="reef-rise wtile lift flex items-center justify-between gap-4 rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4"
          style={rise(3)}
        >
          <span className="block">
            <span className="block font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Money links</span>
            <span className="mt-1.5 block text-[20px] font-black leading-tight tracking-tight">Send money to anyone, in a chat</span>
            <span className="mt-1 block text-xs text-ink-soft">They don&apos;t need a wallet. They open the link and it&apos;s theirs.</span>
          </span>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-mint text-[#15151a]">
            <ArrowRight />
          </span>
        </Link>

        {/* ---- shop: get paid like a business ---- */}
        <Link
          href={`/wallet/shop${viewOnly ? window.location.search : ""}`}
          className="reef-rise wtile lift flex items-center justify-between gap-4 rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-4"
          style={rise(3)}
        >
          <span className="block">
            <span className="block font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Shop</span>
            <span className="mt-1.5 block text-[20px] font-black leading-tight tracking-tight">Sell and get paid in dollars</span>
            <span className="mt-1 block text-xs text-ink-soft">A page with your prices, a code for the counter, and every sale in one list.</span>
          </span>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sun text-[#15151a]">
            <ArrowRight />
          </span>
        </Link>

        </div>

        <div className="mt-3 space-y-3 lg:mt-0">
        {/* ---- what is in the wallet ---- */}
        <div className="reef-rise wtile rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-2" style={rise(3)}>
          <div className="flex items-end justify-between px-3 pb-1 pt-3">
            <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Your coins</p>
            {test ? <Badge>Test money</Badge> : null}
          </div>
          {balances.isLoading ? (
            <RowsSkeleton rows={walletConfig?.coins.length ?? 3} />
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
      </div>

      <Sheet open={sheet !== null} onClose={closeSheet} label={sheet ? SHEET_LABEL[sheet] : ""}>
        {sheet ? (
          <WalletDoneContext.Provider value={doneInSheet}>
            <WalletActionBody action={sheet} address={address} viewOnly={viewOnly} />
          </WalletDoneContext.Provider>
        ) : null}
      </Sheet>
    </AppShell>
  );
}
