"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { payRequest, shop, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { ShopApiError, orderAction, useMyShop, useSales, useSaveShop, type ShopDraft } from "@/lib/shop";
import { sendErrorMessage, useWalletOwner, useWalletSend, type PreparedSend } from "@/lib/wallet";
import { AppShell } from "./app-shell";
import { CopyButton } from "./copy-button";
import { FormSkeleton } from "./skeleton";
import { Button, Card, Input, Spinner } from "./ui";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const errorText = (e: unknown) => (e instanceof ShopApiError ? e.message : sendErrorMessage(e));

/**
 * /wallet/shop: the wallet's shop. Its sales, with refunds, and the page
 * customers pay from (a name, a link and a price list), which the owner's
 * passkey signs each time it changes.
 */
export function WalletShop() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { address, viewOnly } = useWalletOwner();
  useEffect(() => {
    if (mounted && (!walletConfig || !address)) router.replace("/wallet");
  }, [mounted, address, router]);
  const mine = useMyShop(address);
  const [tab, setTab] = useState<"sales" | "page">("sales");
  /** what is in the editor right now, for the preview beside it */
  const [draft, setDraft] = useState<Preview | null>(null);
  const keep = mounted && viewOnly ? window.location.search : "";

  let body: React.ReactNode;
  if (!mounted || !walletConfig || !address || mine.isLoading) body = <FormSkeleton />;
  else if (mine.isError) {
    body = (
      <Card className="p-5">
        <p className="text-sm text-ink-soft">
          {mine.error instanceof ShopApiError && mine.error.status === 503 ? "Shops aren't switched on here yet." : "Couldn't load your shop."}{" "}
          <button type="button" className="font-semibold underline" onClick={() => mine.refetch()}>
            Try again
          </button>
        </p>
      </Card>
    );
  } else if (!mine.data) {
    body = (
      <Card className="p-6">
        <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">New shop</p>
        <h2 className="mt-1.5 text-[28px] font-black leading-[1.05] tracking-tight">Sell from your wallet.</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">A page with your name and prices. Customers pick what they want and pay you in dollars, straight into this wallet.</p>
        <ul className="mt-4 grid grid-cols-3 gap-2 text-center">
          {(
            [
              ["$0", "fee on dollars"],
              ["~2 s", "to be paid"],
              ["1 tap", "to refund"],
            ] as const
          ).map(([big, small]) => (
            <li key={small} className="rounded-2xl bg-surface-muted px-2 py-3">
              <span className="block text-[17px] font-black leading-tight">{big}</span>
              <span className="mt-0.5 block text-xs text-ink-soft">{small}</span>
            </li>
          ))}
        </ul>
        <ShopEditor address={address} config={walletConfig} current={null} viewOnly={viewOnly} onDraft={setDraft} />
      </Card>
    );
  } else {
    const s = mine.data;
    body = (
      <Card className="p-5">
        <h2 className="text-[22px] font-black leading-tight tracking-tight">{s.name}</h2>
        <ShopLink handle={s.handle} />
        <div className="mt-4 flex rounded-full bg-surface-muted p-1" role="tablist" aria-label="Shop">
          {(
            [
              ["sales", "Sales"],
              ["page", "Shop page"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`flex-1 rounded-full px-3 py-2 text-sm font-bold transition-colors ${tab === key ? "bg-ink text-on-ink" : "text-ink-soft hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "sales" ? <Sales address={address} config={walletConfig} current={s} viewOnly={viewOnly} /> : <ShopEditor address={address} config={walletConfig} current={s} viewOnly={viewOnly} onDraft={setDraft} />}
      </Card>
    );
  }

  // Beside the editor: the page as a customer sees it, following every keystroke. Beside the sales: the page as it is saved.
  const saved = mine.data;
  const editing = !saved || tab === "page";
  const shown: Preview | null =
    editing && draft
      ? draft
      : saved && walletConfig
        ? { name: saved.name, about: saved.about, items: saved.items.map((i) => ({ id: i.id, name: i.name, price: wallet.formatUnits(i.price, walletConfig!.coins.find((c) => c.symbol === saved.coin)?.decimals ?? 6) })) }
        : draft;
  const ready = mounted && walletConfig && address && !mine.isLoading && !mine.isError;

  return (
    <AppShell bare>
      <div className={`mx-auto max-w-xl pb-4 ${ready ? "lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-5" : ""}`}>
       <div className="space-y-4">
        <div className="relative flex h-11 items-center justify-center lg:justify-start lg:pl-14">
          <Link href={`/wallet${keep}`} aria-label="Back to wallet" className="absolute left-0 grid h-11 w-11 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
          </Link>
          <h1 className="text-[17px] font-bold">Shop</h1>
        </div>
        <div className="reef-rise">{body}</div>
       </div>
        {ready && shown ? (
          <aside className="reef-rise mt-5 lg:sticky lg:top-0 lg:mt-[60px]" style={{ animationDelay: "90ms" }}>
            <ShopPreview preview={shown} live={editing} />
          </aside>
        ) : null}
      </div>
    </AppShell>
  );
}

/** What the editor holds, as much as the preview shows. */
type Preview = { name: string; about: string; items: { id: string; name: string; price: string }[] };

/**
 * The shop page as a customer sees it, drawn from what is being typed. Nothing
 * here can be tapped: it is a picture of the page, not the page.
 */
function ShopPreview({ preview, live }: { preview: Preview; live: boolean }) {
  const items = preview.items.filter((i) => i.name.trim() || i.price.trim());
  const priced = items.map((i) => {
    const n = Number(i.price.replace(/,/g, ""));
    return Number.isFinite(n) && n > 0 ? n : 0;
  });
  const first = priced[0] ?? 0;
  const money = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <div>
      <p className="flex items-center gap-2 px-1.5 pb-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">
        {live ? <span className="h-1.5 w-1.5 rounded-full bg-[#16c784]" /> : null}
        {live ? "What your customers see" : "Your page, as customers see it"}
      </p>
      <div aria-hidden className="wtile wglow-blue pointer-events-none relative select-none overflow-hidden rounded-[28px] border border-[color:var(--glass-border)] bg-surface p-6">
        <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Shop</p>
        <p className={`mt-1 break-words text-[28px] font-black leading-tight tracking-tight ${preview.name.trim() ? "" : "text-ink-faint"}`}>{preview.name.trim() || "Your shop name"}</p>
        <p className={`mt-1 text-sm ${preview.about.trim() ? "text-ink-soft" : "text-ink-faint"}`}>{preview.about.trim() || "A line about what you sell"}</p>

        {items.length ? (
          <ul className="mt-4 divide-y divide-[color:var(--glass-border)]">
            {items.map((i, n) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className={`block truncate text-[15px] font-bold ${i.name.trim() ? "text-ink" : "text-ink-faint"}`}>{i.name.trim() || "Item name"}</span>
                  <span className="block text-sm text-ink-soft">{priced[n] ? money(priced[n]!) : "$0.00"}</span>
                </span>
                {n === 0 ? (
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-surface-muted p-1">
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-surface text-lg font-bold">−</span>
                    <span className="w-7 text-center text-sm font-bold">1</span>
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-surface text-lg font-bold">+</span>
                  </span>
                ) : (
                  <span className="grid h-10 shrink-0 place-items-center rounded-full bg-ink px-5 text-sm font-bold text-on-ink">Add</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4 rounded-2xl border border-[color:var(--glass-border)] bg-surface-muted px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Amount in dollars</p>
            <p className="mt-1 font-mono text-[15px] text-ink-faint">0.00</p>
          </div>
        )}

        <div className="mt-5 grid h-14 place-items-center rounded-full bg-accent text-base font-semibold text-on-accent">{items.length ? (first ? `Pay ${money(first)}` : "Choose something") : "Pay"}</div>
        <p className="mt-3 text-center text-[12.5px] text-ink-faint">Paid in dollars on Sui, straight to your wallet.</p>
      </div>
    </div>
  );
}

function ShopLink({ handle }: { handle: string }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const url = `${origin}${shop.shopPath(handle)}`;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  return (
    <div className="mt-2 flex items-center gap-2 rounded-2xl border border-[color:var(--glass-border)] bg-surface-muted px-3 py-2.5">
      <Link href={shop.shopPath(handle)} className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink underline-offset-4 hover:underline">
        {url.replace(/^https?:\/\//, "")}
      </Link>
      <CopyButton value={url} className="shrink-0" />
      {canShare ? (
        <button type="button" className="shrink-0 text-sm font-bold text-accent" onClick={() => void navigator.share({ title: "My shop on ReeF", url }).catch(() => {})}>
          Share
        </button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The shop page: name, link, price list
// ---------------------------------------------------------------------------

type Line = { id: string; name: string; price: string };

function ShopEditor({ address, config, current, viewOnly, onDraft }: { address: string; config: wallet.WalletConfig; current: shop.Shop | null; viewOnly: boolean; onDraft?: (draft: Preview) => void }) {
  const save = useSaveShop();
  const dollars = config.coins.filter((c) => c.stable);
  const [name, setName] = useState(current?.name ?? "");
  const [handle, setHandle] = useState(current?.handle ?? "");
  /** until the link is typed by hand, it follows the name */
  const [handleTyped, setHandleTyped] = useState(Boolean(current));
  const [about, setAbout] = useState(current?.about ?? "");
  const [symbol, setSymbol] = useState(current?.coin ?? dollars[0]?.symbol ?? config.coins[0]?.symbol ?? "");
  const coin = config.coins.find((c) => c.symbol === symbol) ?? config.coins[0]!;
  const [lines, setLines] = useState<Line[]>(() => (current?.items ?? []).map((i) => ({ id: i.id, name: i.name, price: wallet.formatUnits(i.price, coin.decimals) })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const shownHandle = handleTyped ? handle : shop.suggestHandle(name);
  useEffect(() => {
    onDraft?.({ name, about, items: lines });
  }, [name, about, lines, onDraft]);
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
      await save(address, draft, current);
      setSaved(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <label className="mt-4 block">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Shop name</span>
        <Input
          autoComplete="off"
          placeholder="Ada's Fashion"
          maxLength={shop.SHOP_NAME_MAX}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            touch();
          }}
          className="mt-1.5"
        />
      </label>

      <label className="mt-4 block">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Shop link</span>
        <span className="mt-1.5 flex items-center rounded-2xl border border-[color:var(--glass-border)] bg-surface-glass pl-4 backdrop-blur-xl transition focus-within:ring-2 focus-within:ring-[color:color-mix(in_srgb,var(--accent)_45%,transparent)]">
          <span className="shrink-0 font-mono text-[13px] text-ink-faint">intodreef.xyz/shop/</span>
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
            className="h-12 min-w-0 flex-1 bg-transparent pr-4 font-mono text-[13px] font-bold text-ink outline-none placeholder:font-normal placeholder:text-ink-faint"
          />
        </span>
      </label>

      <label className="mt-4 block">
        <span className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink-faint">
          <span>About</span>
          <span className="normal-case tracking-normal">Optional</span>
        </span>
        <Input
          autoComplete="off"
          placeholder="Dresses, made in Lagos"
          maxLength={shop.SHOP_ABOUT_MAX}
          value={about}
          onChange={(e) => {
            setAbout(e.target.value);
            touch();
          }}
          className="mt-1.5"
        />
      </label>

      {dollars.length > 1 ? (
        <div className="mt-4">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Get paid in</span>
          <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label="Coin">
            {dollars.map((c) => {
              const on = c.symbol === coin.symbol;
              return (
                <button
                  key={c.symbol}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setSymbol(c.symbol);
                    touch();
                  }}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${on ? "bg-ink text-on-ink" : "border border-[color:var(--glass-border)] text-ink-soft hover:text-ink"}`}
                >
                  {c.symbol}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="mt-5">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Price list</span>
        <div className="mt-1.5 space-y-2">
          {lines.map((l, i) => (
            <div key={l.id} className="flex items-center gap-2">
              <Input
                autoComplete="off"
                aria-label={`Item ${i + 1} name`}
                placeholder="Blue dress"
                maxLength={shop.SHOP_ITEM_NAME_MAX}
                value={l.name}
                onChange={(e) => {
                  setLines((all) => all.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)));
                  touch();
                }}
                className="min-w-0 flex-1"
              />
              <span className="relative w-28 shrink-0">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-soft">$</span>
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
                  className="pl-7 font-mono"
                />
              </span>
              <button
                type="button"
                aria-label={`Remove item ${i + 1}`}
                onClick={() => {
                  setLines((all) => all.filter((x) => x.id !== l.id));
                  touch();
                }}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-surface-muted hover:text-ink"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
          ))}
        </div>
        {lines.length < shop.SHOP_MAX_ITEMS ? (
          <button
            type="button"
            aria-label="Add an item"
            className={`flex w-full items-center gap-3 rounded-2xl border border-dashed border-[color:var(--glass-border)] text-left transition-colors hover:bg-surface-muted ${lines.length ? "mt-2 px-3 py-2.5" : "px-4 py-4"}`}
            onClick={() => {
              setLines((all) => [...all, { id: shop.randomId(4), name: "", price: "" }]);
              touch();
            }}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-on-ink">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span>
              <span className="block text-sm font-bold text-ink">{lines.length ? "Add another item" : "Add your first item"}</span>
              {lines.length ? null : <span className="block text-[13px] text-ink-soft">Or leave the list empty and customers type any amount.</span>}
            </span>
          </button>
        ) : null}
      </div>

      {viewOnly ? <p className="mt-3 text-sm font-medium text-ink-soft">Preview only: sign in on the live site to save.</p> : null}
      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
      {saved ? (
        <p role="status" className="mt-3 text-sm font-semibold text-ink">
          Saved. Your shop is live at{" "}
          <Link href={shop.shopPath(shownHandle)} className="text-accent underline-offset-4 hover:underline">
            /shop/{shownHandle}
          </Link>
        </p>
      ) : null}
      <Button size="lg" className="mt-5 w-full" disabled={busy || viewOnly || Array.from(name.trim()).length < 2 || shownHandle.length < 3} onClick={submit}>
        {busy ? <Spinner className="border-on-ink" /> : null}
        {busy ? "Saving…" : current ? "Save changes" : "Open my shop"}
      </Button>
      <p className="mt-2 text-center text-[12.5px] text-ink-faint">Your passkey signs the page, so only you can change it.</p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Sales, and refunds
// ---------------------------------------------------------------------------

function Sales({ address, config, current, viewOnly }: { address: string; config: wallet.WalletConfig; current: shop.Shop; viewOnly: boolean }) {
  const sales = useSales(current);
  const save = useSaveShop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  if (sales.isLoading) {
    return (
      <div className="mt-4">
        <FormSkeleton />
      </div>
    );
  }
  if (sales.isError) {
    return (
      <p className="mt-4 text-sm text-ink-soft">
        Couldn&apos;t load your sales.{" "}
        <button type="button" className="font-semibold underline" onClick={() => sales.refetch()}>
          Try again
        </button>
      </p>
    );
  }
  if (sales.data === null || sales.data === undefined) {
    // The shop was made on another device: this one has no key to its sales yet.
    return (
      <div className="mt-4">
        <p className="text-sm text-ink-soft">Your sales say who bought what, so each device needs your say-so to read them. This device doesn&apos;t have it yet.</p>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <Button
          size="lg"
          className="mt-4 w-full"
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
    );
  }

  const orders = sales.data;
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  // Dollars only, and what was refunded isn't takings.
  const dollarsOf = (o: shop.ShopOrder) => (config.coins.find((c) => c.symbol === o.coin)?.stable ? o.amount - (o.refundAmount ?? 0n) : 0n);
  const today = orders.filter((o) => (o.paidAtMs ?? 0) >= midnight.getTime() && o.status === "paid");
  const todayTotal = today.reduce((n, o) => n + dollarsOf(o), 0n);

  return (
    <div className="mt-4">
      <div className="rounded-2xl bg-surface-muted px-4 py-3.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Today</p>
        <p className="mt-1 text-[30px] font-black leading-none tracking-tight">${wallet.formatAmount(todayTotal, 6)}</p>
        <p className="mt-1.5 text-[13px] text-ink-soft">{today.length === 0 ? "No sales yet today." : `${today.length} ${today.length === 1 ? "sale" : "sales"}`}</p>
      </div>

      {orders.length === 0 ? (
        <p className="mt-4 text-sm text-ink-soft">
          Nothing sold yet. Share your shop link, or use <Link href="/wallet/receive" className="font-semibold text-accent underline-offset-4 hover:underline">Receive → Request an amount</Link> at the counter.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-[color:var(--glass-border)]">
          {orders.map((o) => {
            const coin = config.coins.find((c) => c.symbol === o.coin);
            const title = o.lines.length ? o.lines.map((l) => `${l.qty} × ${l.name}`).join(", ") : (o.note ?? "Payment");
            const isOpen = open === o.id;
            return (
              <li key={o.id} className="py-3">
                <button type="button" className="flex w-full items-start justify-between gap-3 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : o.id)}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-ink">{title}</span>
                    <span className="block text-[12.5px] text-ink-soft">
                      {o.paidAtMs ? new Date(o.paidAtMs).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""}
                      {o.payer ? ` · ${short(o.payer)}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={`block text-sm font-bold ${o.status === "refunded" ? "text-ink-soft line-through" : "text-ink"}`}>{coin ? payRequest.requestAmountText(coin, o.amount) : o.amount.toString()}</span>
                    {o.status === "refunded" ? <span className="block text-[12px] font-semibold text-ink-soft">Refunded</span> : null}
                  </span>
                </button>
                {isOpen && coin ? <SaleDetail order={o} coin={coin} address={address} config={config} viewOnly={viewOnly} /> : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SaleDetail({ order, coin, address, config, viewOnly }: { order: shop.ShopOrder; coin: wallet.WalletCoin; address: string; config: wallet.WalletConfig; viewOnly: boolean }) {
  const qc = useQueryClient();
  const { prepare, send, canSign } = useWalletSend();
  const [prepared, setPrepared] = useState<PreparedSend | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = payRequest.requestAmountText(coin, order.amount);

  async function start() {
    setError(null);
    setBusy(true);
    try {
      setPrepared(await prepare(address, { coin, amount: order.amount, recipient: order.payer! }));
    } catch (e) {
      setError(sendErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(p: PreparedSend) {
    setError(null);
    setBusy(true);
    try {
      const { digest } = await send(p);
      // The money is back with the customer. Now the list: the server checks the chain, which takes a moment to show it.
      let done: shop.ShopOrder | null = null;
      for (let i = 0; i < 12 && !done; i++) {
        try {
          done = await orderAction(order.id, "refund", digest);
        } catch (e) {
          if (!(e instanceof ShopApiError) || (e.code !== "not_yet" && e.status !== 0 && e.status < 500)) throw e;
          await new Promise((r) => setTimeout(r, 700 + i * 300));
        }
      }
      setPrepared(null);
      if (!done) setError("The refund was sent. The list will catch up shortly.");
      await qc.invalidateQueries({ queryKey: ["shop", "sales"] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-2xl bg-surface-muted p-3.5 text-[13px]">
      {order.lines.length && order.note ? <p className="text-ink">Note: {order.note}</p> : null}
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold">
        {order.payDigest ? (
          <a href={wallet.explorerTxUrl(config.network, order.payDigest)} target="_blank" rel="noreferrer" className="text-accent underline-offset-4 hover:underline">
            View receipt
          </a>
        ) : null}
        {order.refundDigest ? (
          <a href={wallet.explorerTxUrl(config.network, order.refundDigest)} target="_blank" rel="noreferrer" className="text-accent underline-offset-4 hover:underline">
            View refund
          </a>
        ) : null}
      </p>
      {order.status === "paid" ? (
        !order.payer ? (
          <p className="mt-2 text-ink-soft">This payment didn&apos;t come from one clear address, so it can&apos;t be refunded from here.</p>
        ) : prepared ? (
          <div className="mt-3">
            <p className="text-ink">
              Send <b className="font-bold">{amount}</b> back to <span className="font-mono">{short(order.payer)}</span>? It comes out of this wallet and can&apos;t be undone.
              {prepared.fee > 0n ? ` Network fee: ${wallet.formatAmount(prepared.fee, 9, 6)} SUI.` : " No network fee."}
            </p>
            <div className="mt-3 flex gap-2">
              <Button variant="accent" disabled={busy || viewOnly || !canSign} onClick={() => confirm(prepared)}>
                {busy ? <Spinner className="border-on-accent" /> : null}
                {busy ? "Refunding…" : `Refund ${amount}`}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setPrepared(null)}>
                Keep the sale
              </Button>
            </div>
          </div>
        ) : (
          <button type="button" className="mt-2 font-bold text-ink underline underline-offset-4 disabled:opacity-50" disabled={busy || viewOnly} onClick={start}>
            {busy ? "Checking…" : "Refund this sale"}
          </button>
        )
      ) : null}
      {error ? <p className="mt-2 text-danger">{error}</p> : null}
    </div>
  );
}
