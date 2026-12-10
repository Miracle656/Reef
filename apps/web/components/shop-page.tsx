"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { payRequest, shop, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { ShopApiError, createOrder, useShopAt } from "@/lib/shop";
import { sendErrorMessage } from "@/lib/wallet";
import { AppShell } from "./app-shell";
import { FormSkeleton } from "./skeleton";
import { Button, Card, Input, Spinner } from "./ui";

/**
 * A shop's public page. Anyone can open it: it shows the name, the price list
 * and the address the money goes to. Choosing things makes an order (priced by
 * the shop's own list on the server) and opens the page that pays it.
 */
export function ShopPage({ handle }: { handle: string }) {
  const router = useRouter();
  const found = useShopAt(shop.HandleSchema.safeParse(handle).success ? handle : null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const s = found.data;
  const coin = s && walletConfig ? walletConfig.coins.find((c) => c.symbol === s.coin) : undefined;
  const chosen = s ? s.items.filter((i) => (qty[i.id] ?? 0) > 0).map((i) => ({ id: i.id, qty: qty[i.id]!, price: i.price })) : [];
  const total = shop.linesTotal(chosen);
  let typed: bigint | null = null;
  if (coin && s && s.items.length === 0) {
    try {
      typed = payRequest.requestAmount(amount, coin);
    } catch {
      typed = null;
    }
  }
  const toPay = s && s.items.length ? (total > 0n ? total : null) : typed;

  async function checkout() {
    if (!s || !coin || toPay === null) return;
    setError(null);
    setBusy(true);
    try {
      const tidy = payRequest.tidyNote(note);
      const order = await createOrder(
        s.items.length ? { owner: s.owner, items: chosen.map(({ id, qty: n }) => ({ id, qty: n })), ...(tidy ? { note: tidy } : {}) } : { owner: s.owner, coin: coin.symbol, amount: toPay, ...(tidy ? { note: tidy } : {}) },
      );
      router.push(shop.orderPayPath(order.id));
    } catch (e) {
      setError(e instanceof ShopApiError ? e.message : sendErrorMessage(e));
      setBusy(false);
      // The price list may have changed under the customer.
      void found.refetch();
    }
  }

  let body: React.ReactNode;
  if (found.isLoading) body = <FormSkeleton />;
  else if (found.isError) {
    body = (
      <Card className="p-5">
        <p className="text-sm text-ink-soft">
          Couldn&apos;t load this shop.{" "}
          <button type="button" className="font-semibold underline" onClick={() => found.refetch()}>
            Try again
          </button>
        </p>
      </Card>
    );
  } else if (!s || !coin) {
    body = (
      <Card className="p-5">
        <h1 className="text-lg font-bold">There is no shop here</h1>
        <p className="mt-1 text-sm text-ink-soft">Check the link with whoever sent it.</p>
        <Link href="/wallet" className="mt-4 inline-block text-sm font-semibold text-accent underline-offset-4 hover:underline">
          Go to your wallet
        </Link>
      </Card>
    );
  } else {
    const money = (v: bigint) => payRequest.requestAmountText(coin, v);
    body = (
      <Card className="p-5">
        <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">Shop</p>
        <h1 className="mt-1 text-[28px] font-black leading-tight tracking-tight">{s.name}</h1>
        {s.about ? <p className="mt-1 text-sm text-ink-soft">{s.about}</p> : null}

        {s.items.length ? (
          <ul className="mt-4 divide-y divide-[color:var(--glass-border)]">
            {s.items.map((i) => {
              const n = qty[i.id] ?? 0;
              const set = (v: number) => {
                setQty((q) => ({ ...q, [i.id]: Math.max(0, Math.min(shop.ORDER_MAX_QTY, v)) }));
                setError(null);
              };
              return (
                <li key={i.id} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block text-[15px] font-bold text-ink">{i.name}</span>
                    <span className="block text-sm text-ink-soft">{money(i.price)}</span>
                  </span>
                  {n === 0 ? (
                    <button type="button" aria-label={`Add ${i.name}`} onClick={() => set(1)} className="h-10 shrink-0 rounded-full bg-ink px-5 text-sm font-bold text-on-ink transition-transform active:scale-95">
                      Add
                    </button>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-surface-muted p-1">
                      <button type="button" aria-label={`One fewer ${i.name}`} onClick={() => set(n - 1)} className="grid h-8 w-8 place-items-center rounded-full bg-surface text-lg font-bold text-ink">
                        −
                      </button>
                      <span aria-live="polite" className="w-7 text-center text-sm font-bold tabular-nums">
                        {n}
                      </span>
                      <button type="button" aria-label={`One more ${i.name}`} onClick={() => set(n + 1)} className="grid h-8 w-8 place-items-center rounded-full bg-surface text-lg font-bold text-ink">
                        +
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <label className="mt-4 block">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Amount in dollars</span>
            <Input
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError(null);
              }}
              className="mt-1.5 font-mono"
            />
          </label>
        )}

        <label className="mt-4 block">
          <span className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink-faint">
            <span>Note for the shop</span>
            <span className="normal-case tracking-normal">Optional</span>
          </span>
          <Input autoComplete="off" placeholder="Size M, pick up Friday" maxLength={payRequest.PAY_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1.5" />
        </label>

        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <Button variant="accent" size="lg" className="mt-5 w-full transition-opacity duration-300" disabled={busy || toPay === null} onClick={checkout}>
          {busy ? <Spinner className="border-on-accent" /> : null}
          {toPay !== null ? `Pay ${money(toPay)}` : s.items.length ? "Choose something" : "Pay"}
        </Button>

        <p className="mt-4 text-[12.5px] leading-relaxed text-ink-faint">
          Paid in {coin.symbol} on Sui, straight to the shop&apos;s wallet{" "}
          <a href={wallet.explorerAddressUrl(walletConfig!.network, s.owner)} target="_blank" rel="noreferrer" className="font-mono underline-offset-4 hover:underline">
            {s.owner.slice(0, 8)}…{s.owner.slice(-6)}
          </a>
          . Shop names are chosen by their owners: check this is the shop you mean before you pay.
        </p>
      </Card>
    );
  }

  return (
    <AppShell bare>
      <div className="mx-auto max-w-xl space-y-4 pb-4 pt-2">
        <div className="reef-rise">{body}</div>
      </div>
    </AppShell>
  );
}
