"use client";

import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { TransactionDataBuilder } from "@mysten/sui/transactions";
import { payRequest, shop, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { ShopApiError, ShopChangedError, recordRefund, refundMayCome, refundWont, useMyShop, useSales, useSaveShop, type ShopDraft } from "@/lib/shop";
import { TONE } from "@/lib/tones";
import { sendErrorMessage, useWalletOwner, useWalletSend, type PreparedSend } from "@/lib/wallet";
import { dayOf, timeOf, when } from "@/lib/when";
import { CoinIcon } from "./coin-icon";
import { CopyPill } from "./copy-button";
import { Big, BigBalance, BigTick, Choice, Fact, Facts, Frame, GLYPH, Glyph, Job, JobEnd, JobPage, JobSkeleton, JobStuck, Name, Notice, Small, Tabs, ToneLink, Wrong, bigCoin } from "./job";
import { ShareButtons } from "./share-buttons";
import { Sheet } from "./sheet";
import { Awning, Sign } from "./shopfront";
import { Door } from "./signed-out";
import { Bone, RowsSkeleton } from "./skeleton";
import { Button, Input, Spinner } from "./ui";

const TITLE = "Shop";
/** A sentence as large as a number. */
const SAID = "font-black leading-none tracking-[-0.03em] [text-wrap:balance]";
const BACK = "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11";
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const errorText = (e: unknown) => (e instanceof ShopApiError ? e.message : sendErrorMessage(e));

type Side = "sales" | "page";
const SIDES = [
  { value: "sales", show: "Sales" },
  { value: "page", show: "Shop page" },
] as const;

/**
 * /wallet/shop: the wallet's shop. Its sales, with refunds, and the page
 * customers pay from (a name, a link and a price list), which the owner's
 * passkey signs each time it changes.
 */
export function WalletShop() {
  // Another wallet starts it afresh.
  return <Mine key={useWalletOwner().address ?? ""} />;
}

function Mine() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { address, viewOnly } = useWalletOwner();
  useEffect(() => {
    if (!walletConfig) router.replace("/wallet");
  }, [router]);
  const mine = useMyShop(address);
  const [side, setSide] = useState<Side>("sales");
  const [switched, setSwitched] = useState(false);
  // There was no shop when this page was opened, and now there is: say so once.
  const began = useRef(false);
  if (mine.data === null) began.current = true;
  const [toasted, setToasted] = useState(false);
  const keep = mounted && viewOnly ? window.location.search : "";

  const sides = (
    <Tabs
      label="Shop"
      options={SIDES}
      value={side}
      hold={switched}
      onChange={(s) => {
        setSwitched(true);
        setSide(s);
      }}
    />
  );
  if (mounted && walletConfig && !address) return <Door to="shop" />;
  return (
    <JobPage href={`/wallet${keep}`}>
      {!mounted || !walletConfig || !address || mine.isLoading ? (
        <JobSkeleton tone="shop" title={TITLE} />
      ) : mine.data === undefined ? (
        <JobStuck tone="shop" title={TITLE} onRetry={() => void mine.refetch()}>
          {mine.error instanceof ShopApiError && mine.error.status === 503 ? "Shops aren't switched on here yet." : "Couldn't load your shop."}
        </JobStuck>
      ) : mine.data && began.current && !toasted ? (
        <Opened current={mine.data} onDone={() => setToasted(true)} />
      ) : !mine.data ? (
        <ShopEditor key="new" address={address} config={walletConfig} current={null} viewOnly={viewOnly} />
      ) : side === "page" ? (
        <ShopEditor key="page" address={address} config={walletConfig} current={mine.data} viewOnly={viewOnly} sides={sides} />
      ) : (
        <Sales address={address} config={walletConfig} current={mine.data} viewOnly={viewOnly} sides={sides} />
      )}
    </JobPage>
  );
}

/** The address of a shop's page, on whichever address ReeF is open at. */
function useShopUrl(handle: string): string {
  const [origin, setOrigin] = useState("https://intodreef.xyz");
  useEffect(() => setOrigin(window.location.origin), []);
  return `${origin}${shop.shopPath(handle)}`;
}

/** The link to the shop, to open or to copy. */
function ShopLink({ handle, className = "" }: { handle: string; className?: string }) {
  const url = useShopUrl(handle);
  return (
    <div className={`flex items-center gap-2 rounded-full bg-black/10 py-1 pl-5 pr-1 ${className}`}>
      <Link href={shop.shopPath(handle)} className="min-w-0 flex-1 truncate text-[15px] font-bold underline-offset-4 hover:underline">
        {url.replace(/^https?:\/\//, "")}
      </Link>
      <CopyPill value={url} label="Copy the link to your shop" />
    </div>
  );
}

/** A shop that has just been made: its awning comes down, and its link is ready to hand out. */
function Opened({ current, onDone }: { current: shop.Shop; onDone: () => void }) {
  const url = useShopUrl(current.handle);
  return (
    <Job
      tone="shop"
      title={TITLE}
      step="opened"
      top={
        <>
          <Awning dark className="awning-open -mx-4 md:-mx-7" />
          <div className="mt-auto grid gap-7 pt-8 @3xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] @3xl:items-end @3xl:gap-12">
            <div role="status" aria-label={`${current.name} is open`}>
              <span aria-hidden>
                <Sign text={`${current.name} is open`} tall={72} max={150} />
              </span>
            </div>
            <div>
              <p className="text-[17px] font-medium leading-snug">Your page is live. Send the link to your customers, or let them scan it at the counter. What they pay lands in this wallet.</p>
              <Link href={shop.shopPath(current.handle)} className="mt-4 block truncate text-[17px] font-black underline underline-offset-4">
                {url.replace(/^https?:\/\//, "")}
              </Link>
              <ShareButtons url={url} send="Share it" className="mt-5" />
              <button type="button" onClick={onDone} className="mt-1 block h-11 text-[15px] font-bold underline underline-offset-4">
                Go to my sales
              </button>
            </div>
          </div>
        </>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// The shop page: name, link, price list
// ---------------------------------------------------------------------------

type Line = { id: string; name: string; price: string };

function ShopEditor({ address, config, current, viewOnly, sides }: { address: string; config: wallet.WalletConfig; current: shop.Shop | null; viewOnly: boolean; sides?: ReactNode }) {
  const save = useSaveShop();
  const dollars = config.coins.filter((c) => c.stable);
  const [name, setName] = useState(current?.name ?? "");
  const [handle, setHandle] = useState(current?.handle ?? "");
  /** until the link is typed by hand, it follows the name */
  const [handleTyped, setHandleTyped] = useState(Boolean(current));
  const [about, setAbout] = useState(current?.about ?? "");
  const [symbol, setSymbol] = useState(current?.coin ?? dollars[0]?.symbol ?? config.coins[0]?.symbol ?? "");
  const coin = config.coins.find((c) => c.symbol === symbol) ?? config.coins[0]!;
  const linesOf = (s: shop.Shop | null): Line[] => {
    const c = config.coins.find((k) => k.symbol === s?.coin) ?? coin;
    return (s?.items ?? []).map((i) => ({ id: i.id, name: i.name, price: wallet.formatUnits(i.price, c.decimals) }));
  };
  const [lines, setLines] = useState<Line[]>(() => linesOf(current));
  /** the line just added, which is typed in next */
  const [added, setAdded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  /** the shop these fields were filled from: read again meanwhile, it may be newer than what stands here */
  const from = useRef(current);

  const shownHandle = handleTyped ? handle : shop.suggestHandle(name);
  const touch = () => {
    setError(null);
    setSaved(false);
  };

  async function submit() {
    setError(null);
    const items: shop.ShopItem[] = [];
    for (const l of lines) {
      if (!l.name.trim() && !l.price.trim()) continue; // an empty row
      if (!l.name.trim()) return setError("Every item needs a name.");
      try {
        items.push({ id: l.id, name: l.name, price: payRequest.requestAmount(l.price, coin) });
      } catch (e) {
        return setError(`${l.name.trim()}: ${sendErrorMessage(e).replace("ask for", "charge")}`);
      }
    }
    const draft: ShopDraft = { handle: shownHandle, name, about, coin: coin.symbol, items };
    setBusy(true);
    try {
      from.current = await save(address, draft, from.current);
      setSaved(true);
    } catch (e) {
      setError(errorText(e));
      if (e instanceof ShopChangedError && e.now) {
        from.current = e.now;
        setName(e.now.name);
        setHandle(e.now.handle);
        setHandleTyped(true);
        setAbout(e.now.about);
        setSymbol(e.now.coin);
        setLines(linesOf(e.now));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Job
      tone="shop"
      title={TITLE}
      step={current ? "page" : "new"}
      top={
        <>
          {sides}
          {/* The sign their customers see, as it is being written. */}
          <div aria-hidden className={sides ? "mt-6" : ""}>
            <Sign steady={Boolean(name.trim()) || Boolean(current)} tall={52} text={name.trim() || (current ? "Your shop name" : "Sell from your wallet")} faint={Boolean(current) && !name.trim()} />
          </div>
          <p className="mt-4 text-[17px] font-medium leading-snug">
            {about.trim() || (current || name.trim() ? <span className="opacity-60">A line about what you sell</span> : "A page with your name and prices. Customers pick what they want and pay you in dollars, straight into this wallet.")}
          </p>
          {current ? (
            <ShopLink handle={current.handle} className="mt-5" />
          ) : (
            <Facts>
              <Small label="Fee on dollars">$0</Small>
              <Small label="To be paid">~2 seconds</Small>
              <Small label="To refund">1 tap</Small>
            </Facts>
          )}
        </>
      }
    >
      <label className="block">
        <Name>Shop name</Name>
        <Input
          autoComplete="off"
          placeholder="Ada's Fashion"
          maxLength={shop.SHOP_NAME_MAX}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            touch();
          }}
        />
      </label>

      <label className="mt-5 block">
        <Name>Shop link</Name>
        <span className="flex h-14 items-center rounded-[20px] border-2 border-transparent bg-[color:var(--field)] pl-4 transition-[border-color] focus-within:border-ink">
          <span className="shrink-0 text-[15px] font-medium text-ink-soft">intodreef.xyz/shop/</span>
          <input
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="adas-fashion"
            maxLength={30}
            value={shownHandle}
            onChange={(e) => {
              setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
              setHandleTyped(true);
              touch();
            }}
            className="h-full min-w-0 flex-1 bg-transparent pr-4 text-[17px] font-bold outline-none placeholder:font-medium placeholder:text-ink-soft placeholder:opacity-75"
          />
        </span>
      </label>
      {current && shownHandle !== current.handle ? (
        <p role="status" className="mt-2 text-[15px] font-bold leading-snug">
          Your old link stops being yours, and anybody can take it.
        </p>
      ) : null}

      <label className="mt-5 block">
        <Name aside="Optional">About</Name>
        <Input
          autoComplete="off"
          placeholder="Dresses, made in Lagos"
          maxLength={shop.SHOP_ABOUT_MAX}
          value={about}
          onChange={(e) => {
            setAbout(e.target.value);
            touch();
          }}
        />
      </label>

      {dollars.length > 1 ? (
        <div className="mt-5">
          <Name>Get paid in</Name>
          <Choice
            label="Coin"
            value={coin.symbol}
            options={dollars.map((c) => ({
              value: c.symbol,
              show: (
                <>
                  <span className="-ml-2">
                    <CoinIcon symbol={c.symbol} size={26} />
                  </span>
                  {c.symbol}
                </>
              ),
            }))}
            onChange={(v) => {
              setSymbol(v);
              touch();
            }}
          />
        </div>
      ) : null}

      <div className="mt-7">
        <Name>Price list</Name>
        <Awning className="overflow-clip rounded-t-[22px]" />
        <div className="mt-2.5 space-y-2.5">
          {lines.map((l, i) => (
            <div key={l.id} className="flex items-center gap-2">
              <Input
                autoComplete="off"
                autoFocus={l.id === added}
                aria-label={`Item ${i + 1} name`}
                placeholder="Blue dress"
                maxLength={shop.SHOP_ITEM_NAME_MAX}
                value={l.name}
                onChange={(e) => {
                  setLines((all) => all.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)));
                  touch();
                }}
                className="min-w-0 flex-1 font-bold"
              />
              <span className="relative w-[116px] shrink-0">
                <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[17px] font-black">
                  $
                </span>
                <Input
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label={`Item ${i + 1} price`}
                  placeholder="0.00"
                  value={l.price}
                  onChange={(e) => {
                    setLines((all) => all.map((x) => (x.id === l.id ? { ...x, price: e.target.value } : x)));
                    touch();
                  }}
                  className="pl-8 font-black"
                />
              </span>
              <button
                type="button"
                aria-label={`Remove item ${i + 1}`}
                onClick={() => {
                  setLines((all) => all.filter((x) => x.id !== l.id));
                  touch();
                }}
                className="grid h-11 w-9 shrink-0 place-items-center rounded-full text-ink-soft transition-colors hover:text-ink"
              >
                <Glyph d="M6 6l12 12M18 6 6 18" width={2.6} />
              </button>
            </div>
          ))}
          {lines.length < shop.SHOP_MAX_ITEMS ? (
            <button
              type="button"
              aria-label="Add an item"
              className="flex min-h-[68px] w-full items-center gap-3.5 rounded-[22px] bg-surface-muted px-3 py-3 text-left transition-transform active:scale-[0.985]"
              onClick={() => {
                const id = shop.randomId(4);
                setAdded(id);
                setLines((all) => [...all, { id, name: "", price: "" }]);
                touch();
              }}
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink">
                <Glyph d="M12 5v14M5 12h14" width={2.8} />
              </span>
              <span>
                <span className="block text-[17px] font-black tracking-[-0.02em]">{lines.length ? "Add another item" : "Add your first item"}</span>
                {lines.length ? null : <span className="mt-0.5 block text-[14.5px] leading-snug text-ink-soft">Or leave the list empty and customers type any amount.</span>}
              </span>
            </button>
          ) : null}
        </div>
      </div>

      <JobEnd>
        {viewOnly ? <p className="text-[15px] font-bold">Preview only: sign in on the live site to save.</p> : null}
        {error ? <Wrong>{error}</Wrong> : null}
        {saved ? (
          <Notice tone="safe">
            Saved. Your shop is live at{" "}
            <Link href={shop.shopPath(shownHandle)} className="break-all underline underline-offset-4">
              /shop/{shownHandle}
            </Link>
          </Notice>
        ) : null}
        <Button size="lg" className="w-full" disabled={busy || viewOnly || Array.from(name.trim()).length < 2 || shownHandle.length < 3} onClick={submit}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {busy ? "Saving…" : current ? "Save changes" : "Open my shop"}
        </Button>
        <p className="text-[14.5px] leading-snug text-ink-soft">Your passkey signs the page, so only you can change it.</p>
      </JobEnd>
    </Job>
  );
}

// ---------------------------------------------------------------------------
// Sales, and refunds
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

function Sales({ address, config, current, viewOnly, sides }: { address: string; config: wallet.WalletConfig; current: shop.Shop; viewOnly: boolean; sides: ReactNode }) {
  const sales = useSales(current);
  const save = useSaveShop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const orders = sales.data;

  if (!orders) {
    return (
      <Job
        tone="shop"
        title={TITLE}
        step="sales"
        list
        top={
          <>
            {sides}
            <div className="mt-6">{sales.isLoading ? <Bone className="h-[104px] w-[62%] rounded-[28px]" /> : <Sign text={current.name} tall={52} />}</div>
            <ShopLink handle={current.handle} className="mt-6" />
          </>
        }
      >
        {sales.isLoading ? (
          <RowsSkeleton rows={6} />
        ) : sales.isError ? (
          <>
            <p className="text-[19px] font-black leading-snug tracking-[-0.02em]">Couldn&apos;t load your sales.</p>
            <Button variant="outline" className="mt-3 self-start" onClick={() => void sales.refetch()}>
              Try again
            </Button>
          </>
        ) : (
          // The shop was made on another device: this one has no key to its sales yet.
          <>
            <p className="text-[19px] font-black leading-[1.15] tracking-[-0.025em]">This device can&apos;t see your sales yet.</p>
            <p className="mt-2 text-[16px] leading-snug text-ink-soft">Your sales say who bought what, so each device needs your say-so to read them.</p>
            <div className="mt-5 space-y-3">
              {error ? <Wrong>{error}</Wrong> : null}
              <Button
                size="lg"
                className="w-full"
                disabled={busy || viewOnly}
                onClick={async () => {
                  setError(null);
                  setBusy(true);
                  try {
                    await save(address, { handle: current.handle, name: current.name, about: current.about, coin: current.coin, items: current.items }, current);
                  } catch (e) {
                    setError(errorText(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? <Spinner className="border-on-ink" /> : null}
                Show my sales on this device
              </Button>
            </div>
          </>
        )}
      </Job>
    );
  }

  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  // Dollars only, and what was refunded isn't takings.
  const dollarsOf = (o: shop.ShopOrder) => (config.coins.find((c) => c.symbol === o.coin)?.stable ? o.amount - (o.refundAmount ?? 0n) : 0n);
  const paid = orders.filter((o) => o.status === "paid");
  const today = paid.filter((o) => (o.paidAtMs ?? 0) >= midnight.getTime());
  const todayTotal = today.reduce((n, o) => n + dollarsOf(o), 0n);
  // The last seven days, today last. A very busy shop's list may not reach back that far: then there is no week to draw.
  const starts = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(midnight);
    d.setDate(d.getDate() - 6 + i);
    return d.getTime();
  });
  const reach = orders.length < shop.SALES_SHOWN || (orders[orders.length - 1]?.paidAtMs ?? 0) < starts[0]!;
  const week = starts.slice(0, 7).map((from, i) => ({ from, total: paid.filter((o) => (o.paidAtMs ?? 0) >= from && (o.paidAtMs ?? 0) < starts[i + 1]!).reduce((n, o) => n + dollarsOf(o), 0n) }));
  const chosen = orders.find((o) => o.id === open) ?? null;

  const days: { day: string; items: shop.ShopOrder[] }[] = [];
  for (const o of orders) {
    const day = dayOf(o.paidAtMs);
    const last = days[days.length - 1];
    if (last?.day === day) last.items.push(o);
    else days.push({ day, items: [o] });
  }

  return (
    <Job
      tone="shop"
      title={TITLE}
      step="sales"
      list
      top={
        <>
          {sides}
          <p className="mt-6 truncate text-[17px] font-bold">{current.name}, today</p>
          <BigBalance text={wallet.formatAmount(todayTotal, 6)} max={190} />
          <p className="mt-1.5 text-[17px] font-bold">{today.length === 0 ? "No sales yet today" : `${today.length}${reach || today.length < orders.length ? "" : " or more"} ${today.length === 1 ? "sale" : "sales"}`}</p>
          {reach && week.some((d) => d.total > 0n) ? <Week days={week} /> : null}
          <ShopLink handle={current.handle} className="mt-6" />
        </>
      }
    >
      {orders.length === 0 ? (
        <>
          <p className="text-[26px] font-black leading-[1.05] tracking-[-0.04em]">Nothing sold yet.</p>
          <p className="mt-2 text-[16px] leading-snug text-ink-soft">Share the link to your shop. Every sale shows up here as it is paid.</p>
          <div className="mt-5">
            <ToneLink tone="receive" href="/wallet/receive" icon="scan" line="Receive, then Request an amount">
              Charge someone at the counter
            </ToneLink>
          </div>
        </>
      ) : (
        <div className="space-y-7">
          {days.map((group) => (
            <section key={group.day}>
              <h2 className="flex items-baseline justify-between gap-3 px-1 pb-1.5">
                <span className="text-[24px] font-black leading-none tracking-[-0.04em]">{group.day}</span>
                <span className="text-[14px] text-ink-soft">
                  {group.items.length} {group.items.length === 1 ? "sale" : "sales"}
                </span>
              </h2>
              {group.items.map((o) => (
                <SaleRow key={o.id} order={o} config={config} time={group.day === "Today" ? when(o.paidAtMs) : timeOf(o.paidAtMs)} onOpen={() => setOpen(o.id)} />
              ))}
            </section>
          ))}
        </div>
      )}
      <Sheet open={chosen !== null} onClose={() => setOpen(null)} label="Sale">
        {chosen ? <Sale key={chosen.id} order={chosen} address={address} config={config} viewOnly={viewOnly} /> : null}
      </Sheet>
    </Job>
  );
}

/** What came in on each of the last seven days, as bars. */
function Week({ days }: { days: { from: number; total: bigint }[] }) {
  const most = days.reduce((m, d) => (d.total > m ? d.total : m), 1n);
  const text = (v: bigint) => {
    const n = Number(v) / 1e6;
    return n >= 10_000 ? `$${Math.round(n / 1000)}k` : n >= 100 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(n % 1 ? 2 : 0)}`;
  };
  return (
    <ol aria-label="The last seven days" className="mt-6 flex items-end gap-1.5 @3xl:gap-2.5">
      {days.map((d, i) => {
        const now = i === days.length - 1;
        const day = now ? "Today" : new Date(d.from).toLocaleDateString(undefined, { weekday: "short" });
        return (
          <li key={d.from} className="min-w-0 flex-1 text-center">
            <span className="block text-[12.5px] font-bold leading-none @3xl:text-[14px]">{d.total > 0n ? text(d.total) : <span className="sr-only">Nothing</span>}</span>
            <span aria-hidden className={`week-bar mt-1.5 block rounded-[12px] ${now ? "bg-ink" : "bg-black/15"}`} style={{ height: `${Math.max(10, Math.round((Number(d.total) / Number(most)) * 96))}px`, animationDelay: `${i * 45}ms` }} />
            <span className="mt-1.5 block truncate text-[12.5px] font-medium leading-tight @3xl:text-[14px]">{day}</span>
          </li>
        );
      })}
    </ol>
  );
}

const titleOf = (o: shop.ShopOrder) => (o.lines.length ? o.lines.map((l) => `${l.qty} × ${l.name}`).join(", ") : (o.note ?? "Payment"));

function SaleRow({ order: o, config, time, onOpen }: { order: shop.ShopOrder; config: wallet.WalletConfig; time: string; onOpen: () => void }) {
  const coin = config.coins.find((c) => c.symbol === o.coin);
  const back = o.status === "refunded";
  return (
    <button type="button" aria-haspopup="dialog" onClick={onOpen} className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-3.5 rounded-[24px] px-2 py-2.5 text-left transition-colors hover:bg-surface-muted">
      <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full text-[#15151a]" style={{ background: back ? TONE.plain : TONE.shop }}>
        <Glyph d={back ? BACK : GLYPH.shop} className="h-6 w-6" width={2.2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-black leading-tight tracking-[-0.02em]">{titleOf(o)}</span>
        <span className="block truncate text-[14px] text-ink-soft">{[o.payer ? short(o.payer) : "", time].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`block text-[17px] font-black leading-tight tracking-[-0.025em] ${back ? "text-ink-soft line-through" : ""}`}>{coin ? payRequest.requestAmountText(coin, o.amount) : o.amount.toString()}</span>
        {back ? <span className="block text-[14px] text-ink-soft">Refunded</span> : null}
      </span>
    </button>
  );
}

/** One sale: what was bought, by whom, and the way to give the money back. */
function Sale({ order, address, config, viewOnly }: { order: shop.ShopOrder; address: string; config: wallet.WalletConfig; viewOnly: boolean }) {
  const qc = useQueryClient();
  const { close } = useContext(Frame);
  const { prepare, send, canSign } = useWalletSend();
  const [prepared, setPrepared] = useState<PreparedSend | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the money went back just now, and whether the shop's list says so yet */
  const [done, setDone] = useState<{ digest: string; listed: boolean } | null>(null);
  const coin = config.coins.find((c) => c.symbol === order.coin);
  if (!coin) return null;
  const amount = payRequest.requestAmountText(coin, order.amount);
  const big = bigCoin(coin.stable, coin.symbol, wallet.formatAmount(order.amount, coin.decimals, coin.decimals));

  async function start() {
    setError(null);
    setBusy(true);
    try {
      setPrepared(await prepare(address, { coin: coin!, amount: order.amount, recipient: order.payer! }));
    } catch (e) {
      setError(sendErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(p: PreparedSend) {
    setError(null);
    setBusy(true);
    const coming = TransactionDataBuilder.getDigestFromBytes(p.bytes);
    refundMayCome(order.id, coming);
    try {
      const { digest } = await send(p, `refund:${order.id}`);
      // The money is back with the customer. Now the list.
      const listed = await recordRefund(order.id, digest);
      setPrepared(null);
      setDone({ digest, listed });
      await qc.invalidateQueries({ queryKey: ["shop", "sales"] });
    } catch (e) {
      if (!wallet.mayArrive(p.bytes)) refundWont(order.id, coming);
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Job
        tone="shop"
        title="Refund"
        step="refunded"
        top={
          <div role="status" className="mt-auto">
            <BigTick className="mb-6 h-24 w-24" />
            <p className={`${SAID} text-[44px] md:text-[56px]`}>{amount} sent back</p>
            <p className="mt-3 text-[17px] font-medium leading-snug">
              To <span className="font-mono text-[15px]">{short(order.payer!)}</span>.{done.listed ? "" : " Your list will catch up shortly."}
            </p>
            <div className="mt-7 flex flex-wrap gap-2.5">
              <Button size="lg" className="flex-1" onClick={close}>
                Done
              </Button>
              <Receipt href={wallet.explorerTxUrl(config.network, done.digest)}>View refund</Receipt>
            </div>
          </div>
        }
      />
    );
  }

  if (prepared) {
    return (
      <Job
        tone="shop"
        title="Refund this sale?"
        step="refund"
        onBack={busy ? undefined : () => setPrepared(null)}
        top={
          <>
            <p className="text-[17px] font-bold">You send back</p>
            <Big {...big} max={150} className="mt-1" />
            <p className="mt-3 text-[17px] font-bold">
              to <span className="font-mono text-[15px]">{short(order.payer!)}</span>
            </p>
          </>
        }
      >
        <p className="text-[16px] font-medium leading-snug">It comes out of this wallet and can&apos;t be undone.</p>
        <p className="mt-1.5 text-[15px] leading-snug text-ink-soft">Paid from an exchange? This goes to the exchange, not to the customer. Ask for their own address and use Send instead.</p>
        <dl className="mt-1">
          <Fact label="Network fee">{prepared.fee > 0n ? `${wallet.formatAmount(prepared.fee, 9, 6)} SUI` : "None"}</Fact>
        </dl>
        <JobEnd>
          {error ? <Wrong>{error}</Wrong> : null}
          <Button size="lg" className="w-full" disabled={busy || viewOnly || !canSign} onClick={() => confirm(prepared)}>
            {busy ? <Spinner className="border-on-ink" /> : null}
            {busy ? "Refunding…" : `Refund ${amount}`}
          </Button>
          <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={() => setPrepared(null)}>
            Keep the sale
          </Button>
        </JobEnd>
      </Job>
    );
  }

  const back = order.status === "refunded";
  return (
    <Job
      tone="shop"
      title={back ? "Refunded sale" : "Sale"}
      step="sale"
      top={
        <>
          <p className="text-[17px] font-bold">{back ? "Paid, then sent back" : "Paid to you"}</p>
          <Big {...big} max={150} className="mt-1" />
          <p className="mt-3 text-[17px] font-bold">{order.paidAtMs ? new Date(order.paidAtMs).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""}</p>
        </>
      }
    >
      <dl className="-mt-3">
        {order.lines.map((l, i) => (
          <Fact key={i} label={`${l.qty} × ${l.name}`}>
            {payRequest.requestAmountText(coin, l.price * BigInt(l.qty))}
          </Fact>
        ))}
        {order.note ? (
          <Fact label="Note">
            <span className="break-words">{order.note}</span>
          </Fact>
        ) : null}
        <Fact label="From">{order.payer ? <span className="font-mono text-[15px]">{short(order.payer)}</span> : "Not one clear address"}</Fact>
      </dl>
      <JobEnd>
        {!back && !order.payer ? <p className="text-[15px] leading-snug text-ink-soft">This payment didn&apos;t come from one clear address, so it can&apos;t be refunded from here.</p> : null}
        {error ? <Wrong>{error}</Wrong> : null}
        <div className="flex flex-wrap gap-2.5">
          {order.payDigest ? <Receipt href={wallet.explorerTxUrl(config.network, order.payDigest)}>View receipt</Receipt> : null}
          {order.refundDigest ? <Receipt href={wallet.explorerTxUrl(config.network, order.refundDigest)}>View refund</Receipt> : null}
        </div>
        {!back && order.payer ? (
          <Button size="lg" variant="outline" className="w-full" disabled={busy || viewOnly} onClick={start}>
            {busy ? <Spinner /> : null}
            {busy ? "Checking…" : "Refund this sale"}
          </Button>
        ) : null}
      </JobEnd>
    </Job>
  );
}

const Receipt = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex h-14 flex-1 items-center justify-center rounded-full bg-surface-muted px-6 text-base font-bold transition-transform active:scale-[0.97]">
    {children}
  </a>
);
