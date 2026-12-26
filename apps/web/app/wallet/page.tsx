"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { wallet } from "@umbra/core";
import { AppShell } from "@/components/app-shell";
import { CoinIcon } from "@/components/coin-icon";
import { CopyButton } from "@/components/copy-button";
import { BigBalance, GLYPH, Glyph, Job } from "@/components/job";
import { PasskeySignIn } from "@/components/passkey-sign-in";
import { ReefMark } from "@/components/reef-mark";
import { Sheet } from "@/components/sheet";
import { Bone, RowsSkeleton } from "@/components/skeleton";
import { Badge } from "@/components/ui";
import { WalletActivity } from "@/components/wallet-activity";
import { WalletActionBody } from "@/components/wallet-action";
import { WalletDoneContext, takeJustNow } from "@/components/wallet-done";
import { useSuiDay } from "@/components/wallet-home";
import { AddTile, CashoutTile, EarnTile, LinkTile, ShopTile, SwapTile } from "@/components/wallet-tiles";
import { useCashoutInfo } from "@/lib/cashout";
import { useOnrampInfo } from "@/lib/onramp";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { TONE } from "@/lib/tones";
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
function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" {...stroke} strokeWidth="2.2">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off ? <path d="M4 4l16 16" /> : null}
    </svg>
  );
}

const ROUND = "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black/10 transition-transform active:scale-90";

/** The colour across the top: whose wallet it is, what is in it, and the two things done most. */
function Hero({ top, actions, children }: { top?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="on-tint relative overflow-hidden rounded-b-[34px] px-4 pb-4 pt-4 md:rounded-[34px] md:px-7 md:pb-7 md:pt-6" style={{ background: TONE.home }}>
      <div aria-hidden className="apps-rings pointer-events-none absolute left-[88%] top-[46%]" />
      <div className="relative flex min-h-11 items-center gap-2.5">{top}</div>
      <div className="relative mt-7 @3xl:mt-14 @3xl:flex @3xl:items-end @3xl:gap-12">
        <div className="min-w-0 flex-1">{children}</div>
        {actions ? <div className="mt-6 grid grid-cols-2 gap-2.5 @3xl:mt-0 @3xl:w-[300px] @3xl:shrink-0 @3xl:grid-cols-1 @3xl:gap-3">{actions}</div> : null}
      </div>
    </section>
  );
}

/** The home still loading: its colour and its places are there from the first moment. */
function HomeSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <Hero
        top={
          <>
            <ReefMark size={34} tone="current" />
            <Bone className="h-11 w-36 rounded-full" />
          </>
        }
        actions={
          <>
            <Bone className="h-16 rounded-full" />
            <Bone className="h-16 rounded-full" />
          </>
        }
      >
        <Bone className="h-4 w-36 rounded-full" />
        <Bone className="mt-4 h-[120px] w-[72%] rounded-[34px] @3xl:h-[200px] @3xl:w-[56%]" />
      </Hero>
      <div className="grid grid-cols-2 gap-2.5 px-3 pt-2.5 @3xl:grid-cols-4 @3xl:px-0 @3xl:pt-4">
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} className="h-[200px] rounded-[28px]" />
        ))}
      </div>
    </div>
  );
}

const TITLE = "text-[28px] font-black leading-none tracking-[-0.045em]";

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
      <AppShell bare flush>
        <div className="md:p-5">
          <Job tone="home" title="Wallet" top={<p className="mt-auto max-w-[680px] text-[44px] font-black leading-[0.98] tracking-[-0.045em] md:text-[72px]">The wallet isn&apos;t available here yet.</p>} />
        </div>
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
  const mask = (text: string) => (hidden ? "••••" : text);

  if (!mounted) {
    return (
      <AppShell bare flush>
        <div className="@container md:p-5">
          <HomeSkeleton />
        </div>
      </AppShell>
    );
  }
  if (!address) {
    return (
      <AppShell bare flush>
        <div className="md:p-5">
          <Job
            tone="home"
            title="Your wallet"
            quiet
            full
            top={
              <>
                <p className="flex items-center gap-2.5 text-[24px] font-black tracking-[-0.045em]">
                  <ReefMark size={34} tone="current" /> ReeF
                </p>
                <div className="mt-auto pt-10">
                  <p aria-hidden className="text-[clamp(64px,19vw,150px)] font-black leading-[0.86] tracking-[-0.055em]">
                    Your
                    <br />
                    wallet
                  </p>
                  <p className="mt-5 max-w-[560px] text-[19px] font-bold leading-snug">Create a wallet, or open yours, to get paid and send money.</p>
                  {test ? <p className="mt-1 text-[15px] font-medium">Test money on Sui testnet</p> : null}
                  <div className="mt-5 max-w-[560px]">
                    <PasskeySignIn size="lg" look="open" />
                  </div>
                </div>
              </>
            }
          />
        </div>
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
  const keep = viewOnly ? window.location.search : "";
  const balancesReady = Boolean(balances.data);
  // The tiles that share a row; with an odd one out, the last takes the row to itself.
  const pairs: ((className: string) => ReactNode)[] = [];
  if (canSwap) pairs.push((c) => <SwapTile key="swap" className={c} go={{ onClick: () => open("swap") }} price={prices.data?.SUI ? `$${wallet.formatAmount(prices.data.SUI, 6, 4)}` : null} move={dayMove} day={day} />);
  pairs.push((c) => <LinkTile key="link" className={c} go={{ href: `/wallet/link${keep}` }} />);
  if (onrampInfo.data?.available) pairs.push((c) => <AddTile key="add" className={c} go={{ href: `/wallet/add${keep}` }} />);
  if (walletConfig.network === "mainnet") pairs.push((c) => <EarnTile key="earn" className={c} go={{ href: `/wallet/earn${keep}` }} />);

  return (
    <AppShell bare flush>
      {/* A phone gets one column. A wide screen gets the money across the top, and under it what to do
          with it on the left, what is held and what has happened on the right. */}
      <div className="@container pb-4 md:p-5">
        <Hero
          top={
            <>
              <ReefMark size={34} tone="current" className="shrink-0" />
              <span className="flex h-11 min-w-0 items-center gap-1 whitespace-nowrap rounded-full bg-black/10 pl-3.5 pr-1 font-mono text-[13px] font-bold min-[360px]:pl-4 min-[360px]:text-[14px]">
                {address.slice(0, 6)}…{address.slice(-4)}
                <CopyButton value={address} className="grid h-9 w-9 place-items-center" />
              </span>
              <span className="flex-1" />
              {viewOnly ? <span className="rounded-full bg-black/10 px-3 py-1.5 text-[13px] font-bold">Preview</span> : null}
              <button type="button" onClick={toggleHidden} aria-pressed={hidden} aria-label={hidden ? "Show amounts" : "Hide amounts"} className={ROUND}>
                <EyeIcon off={hidden} />
              </button>
              <button type="button" onClick={theme.toggle} aria-label={theme.dark ? "Switch to light" : "Switch to dark"} className={ROUND}>
                <svg className="h-5 w-5" viewBox="0 0 24 24" {...stroke} strokeWidth="2.2">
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
            </>
          }
          actions={
            <>
              <button type="button" onClick={() => open("receive")} className="inline-flex h-16 items-center justify-center gap-2.5 rounded-full bg-[#f6f5f1] text-[18px] font-black tracking-[-0.02em] transition-transform active:scale-[0.97] @3xl:text-[20px]">
                <ArrowDown /> Receive
              </button>
              <button
                type="button"
                onClick={() => open("send")}
                disabled={!balancesReady}
                className="inline-flex h-16 items-center justify-center gap-2.5 rounded-full bg-[#15151a] text-[18px] font-black tracking-[-0.02em] text-[#f6f5f1] transition-transform active:scale-[0.97] disabled:opacity-60 @3xl:text-[20px]"
              >
                <SendIcon /> Send
              </button>
            </>
          }
        >
          <h1 className="text-[17px] font-bold">{test ? "Test money you have" : "You have"}</h1>
          <div className="mt-1">
            {shownTotal ? (
              <BigBalance key={address} text={shownTotal} from={before ?? undefined} hidden={hidden} />
            ) : balances.isError ? (
              <p className="py-4 text-[38px] font-black leading-none tracking-[-0.045em] md:text-[56px]">Couldn&apos;t load your balance.</p>
            ) : (
              <Bone className="my-3 h-[112px] w-[68%] rounded-[34px] @3xl:h-[200px]" />
            )}
          </div>
          {justNow ? (
            <p role="status" className="reef-rise mt-3 inline-flex max-w-full items-center gap-2.5 rounded-full bg-[#15151a] py-2 pl-2 pr-4 text-[15px] font-bold text-[#f6f5f1]">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#74b8ff] text-[#15151a]">
                <Glyph d={GLYPH.check} className="h-4 w-4" width={3.6} />
              </span>
              <span className="truncate">{justNow}</span>
            </p>
          ) : null}
          {value && Object.keys(value.priced).length > 0 && !hidden ? (
            <p className="mt-3 max-w-[560px] text-[15px] font-medium leading-snug">
              {value.dollars > 0n ? `$${wallet.formatAmount(value.dollars, 6)} in dollars, plus your ` : "Your "}
              SUI at today&apos;s price (about ${wallet.formatAmount(prices.data?.SUI ?? 0n, 6, 4)} each).
            </p>
          ) : null}
          {value && value.unpriced.length > 0 ? (
            <p className="mt-3 max-w-[560px] text-[15px] font-medium leading-snug">
              Not counting your {value.unpriced.map((b) => `${mask(wallet.formatAmount(b.total, b.coin.decimals, 4))} ${b.coin.symbol}`).join(" and ")}:
              {prices.isLoading ? " its price is loading." : " its price isn't available right now."}
            </p>
          ) : null}
          {balances.isError ? (
            <button type="button" className="mt-2 inline-flex h-11 items-center rounded-full bg-black/10 px-5 text-[15px] font-bold" onClick={() => balances.refetch()}>
              Try again
            </button>
          ) : null}
          {empty && !viewOnly ? (
            <p className="mt-3 max-w-[600px] text-[15px] font-medium leading-snug">
              This wallet is empty. Tap Receive to get paid into it. If your money is in a wallet you made on another phone or computer, this is a different one: sign out in Profile, then choose
              &ldquo;I already have a wallet&rdquo;.
            </p>
          ) : null}
        </Hero>

        <div className="px-3 pt-2.5 md:px-0 @3xl:grid @3xl:grid-cols-[minmax(0,1.22fr)_minmax(0,1fr)] @3xl:items-start @3xl:gap-8 @3xl:pt-4">
          <div className="grid grid-cols-2 gap-2.5 @3xl:gap-3.5">
            {cashoutOn ? (
              <CashoutTile
                className="col-span-2 min-h-[210px]"
                go={{ onClick: () => open("cashout"), disabled: !balancesReady }}
                rate={rate ? ngn(rate) : null}
                line={rate ? (naira && !hidden ? `for $1. Yours comes to about ${ngn(naira)}` : "for every $1") : "Naira, to your bank account"}
              />
            ) : null}
            {pairs.map((tile, i) => tile(cn("min-h-[236px] @3xl:min-h-[272px]", pairs.length % 2 === 1 && i === pairs.length - 1 && "col-span-2")))}
            <ShopTile className="col-span-2" go={{ href: `/wallet/shop${keep}` }} />
          </div>

          <div className="mt-9 space-y-9 @3xl:mt-2">
            {/* ---- what is in the wallet ---- */}
            <section>
              <div className="flex items-center justify-between gap-3 px-1">
                <h2 className={TITLE}>Your coins</h2>
                {test ? <Badge>Test money</Badge> : null}
              </div>
              <div className="mt-3">
                {balances.isLoading ? (
                  <RowsSkeleton rows={walletConfig.coins.length} />
                ) : (
                  (balances.data ?? []).map((b) => {
                    const each = b.coin.symbol === "SUI" ? prices.data?.SUI : undefined;
                    const worth = b.coin.stable ? (b.total * 1_000_000n) / 10n ** BigInt(b.coin.decimals) : value?.priced[b.coin.symbol];
                    return (
                      <Link key={b.coin.symbol} href={`/wallet/${b.coin.symbol.toLowerCase()}`} className="-mx-1 flex items-center gap-3.5 rounded-[24px] px-2 py-2.5 transition-colors hover:bg-surface-muted">
                        <CoinIcon symbol={b.coin.symbol} size={52} />
                        <div className="min-w-0 flex-1">
                          <p className="text-[18px] font-black leading-tight tracking-[-0.02em]">{b.coin.name}</p>
                          <p className="truncate text-[14px] text-ink-soft">{b.coin.gasless ? "No fee to send" : each ? `$${wallet.formatAmount(each, 6, 4)} each` : b.coin.symbol}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-[19px] font-black leading-tight tracking-[-0.025em]">{worth !== undefined ? `$${mask(wallet.formatAmount(worth, 6))}` : "—"}</p>
                          <p className="text-[14px] text-ink-soft">
                            {mask(wallet.formatAmount(b.total, b.coin.decimals, b.coin.stable ? 2 : 4))} {b.coin.symbol}
                          </p>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </section>

            <WalletActivity address={address} config={walletConfig} hidden={hidden} preview={5} />

            <p className="px-1 text-[14px] text-ink-soft">
              <a href={wallet.explorerAddressUrl(walletConfig.network, address)} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                View this wallet on the Sui explorer
              </a>
            </p>
          </div>
        </div>
      </div>

      <Sheet open={sheet !== null} onClose={closeSheet} label={sheet ? SHEET_LABEL[sheet] : ""} wide>
        {sheet ? (
          <WalletDoneContext.Provider value={doneInSheet}>
            <WalletActionBody action={sheet} address={address} viewOnly={viewOnly} />
          </WalletDoneContext.Provider>
        ) : null}
      </Sheet>
    </AppShell>
  );
}
