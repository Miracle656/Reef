"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { payRequest, shop, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { ShopApiError, createOrder, useShopAt } from "@/lib/shop";
import { TONE } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { sendErrorMessage } from "@/lib/wallet";
import { BigBalance, BigInput, GLYPH, Glyph, GoLink, Job, JobEnd, JobPage, JobSkeleton, JobStuck, Name, Wrong } from "./job";
import { Awning, Sign } from "./shopfront";
import { Button, Input, Spinner } from "./ui";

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

  if (found.isLoading) {
    return (
      <JobPage>
        <JobSkeleton tone="shop" title="Shop" />
      </JobPage>
    );
  }
  if (found.isError && !s) {
    return (
      <JobPage>
        <JobStuck tone="shop" title="Shop" onRetry={() => void found.refetch()}>
          Couldn&apos;t load this shop.
        </JobStuck>
      </JobPage>
    );
  }
  if (!s || !coin) {
    return (
      <JobPage>
        <JobStuck tone="shop" title="Shop" body="Check the link with whoever sent it." action={<GoLink href="/wallet">Go to your wallet</GoLink>}>
          There is no shop here
        </JobStuck>
      </JobPage>
    );
  }

  const money = (v: bigint) => payRequest.requestAmountText(coin, v);
  const list = s.items.length > 0;
  return (
    <JobPage>
      <Job
        tone="shop"
        title={s.name}
        quiet
        step="shop"
        top={
          <>
            <p className="mb-5 flex items-center gap-2 text-[17px] font-bold">
              <Glyph d={GLYPH.shop} className="h-6 w-6" width={2.2} /> Shop
            </p>
            <div aria-hidden>
              <Sign text={s.name} />
            </div>
            {s.about ? <p className="mt-4 text-[19px] font-medium leading-snug">{s.about}</p> : null}
            {list ? (
              // Beside the list there is room to keep the sum in sight. Under it, on a phone, the button says it.
              <div className={cn("mt-10 hidden border-t-[3px] border-black/15 pt-4 transition-opacity @3xl:block", toPay === null && "opacity-40")}>
                <p className="text-[17px] font-bold">You pay</p>
                <BigBalance text={wallet.formatAmount(total, coin.decimals)} from="0.00" max={120} />
              </div>
            ) : (
              <div className="mt-7">
                <p className="text-[17px] font-bold">You pay</p>
                <BigInput
                  label="Amount in dollars"
                  prefix="$"
                  max={170}
                  value={amount}
                  onValue={(v) => {
                    setAmount(v);
                    setError(null);
                  }}
                />
              </div>
            )}
          </>
        }
      >
        {list ? (
          <>
            <Awning className="overflow-clip rounded-t-[22px]" />
            <ul className="mb-7 mt-1 space-y-1">
              {s.items.map((i) => (
                <Goods
                  key={i.id}
                  name={i.name}
                  price={money(i.price)}
                  sum={money(i.price * BigInt(qty[i.id] ?? 0))}
                  n={qty[i.id] ?? 0}
                  onChange={(v) => {
                    setQty((q) => ({ ...q, [i.id]: Math.max(0, Math.min(shop.ORDER_MAX_QTY, v)) }));
                    setError(null);
                  }}
                />
              ))}
            </ul>
          </>
        ) : null}
        <label className="block">
          <Name aside="Optional">Note for the shop</Name>
          <Input autoComplete="off" placeholder="Size M, pick up Friday" maxLength={payRequest.PAY_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <JobEnd className="@max-3xl:contents">
          {/* Once something is chosen this stays in sight, however long the list is. */}
          <div className={cn("mt-6 space-y-3 @3xl:mt-0", list && toPay !== null && "stay")}>
            {error ? <Wrong>{error}</Wrong> : null}
            <Button size="lg" className="w-full" disabled={busy || toPay === null} onClick={checkout}>
              {busy ? <Spinner className="border-on-ink" /> : null}
              {toPay !== null ? `Pay ${money(toPay)}` : list ? "Choose something" : "Pay"}
            </Button>
          </div>
          <p className="relative z-20 pt-1 text-[14.5px] leading-snug text-ink-soft">
            Paid in {coin.symbol} on Sui, straight to the shop&apos;s wallet{" "}
            <a href={wallet.explorerAddressUrl(walletConfig!.network, s.owner)} target="_blank" rel="noreferrer" className="font-mono text-[13.5px] font-medium text-ink underline underline-offset-4">
              {s.owner.slice(0, 8)}…{s.owner.slice(-6)}
            </a>
            . Shop names are chosen by their owners: check this is the shop you mean before you pay.
          </p>
        </JobEnd>
      </Job>
    </JobPage>
  );
}

/** One thing on the price list, and how many of it. It takes the shop's colour once it is chosen. */
function Goods({ name, price, sum, n, onChange }: { name: string; price: string; sum: string; n: number; onChange: (n: number) => void }) {
  const more = useRef<HTMLButtonElement>(null);
  const on = n > 0;
  return (
    <li className={cn("-mx-1 flex min-h-[76px] items-center justify-between gap-3 rounded-[24px] py-3 pl-4 pr-3 transition-colors duration-300", on && "on-tint")} style={{ backgroundColor: on ? TONE.shop : "transparent" }}>
      <span className="min-w-0">
        <span className="block break-words text-[19px] font-black leading-[1.12] tracking-[-0.025em]">{name}</span>
        <span className="mt-1 block text-[17px] font-bold">
          {price}
          {n > 1 ? (
            <span className="font-medium">
              {" "}
              × {n}, {sum}
            </span>
          ) : null}
        </span>
      </span>
      <span className="flex shrink-0 items-center rounded-full bg-ink text-on-ink">
        {on ? (
          <>
            <button
              type="button"
              aria-label={`One fewer ${name}`}
              onClick={() => {
                onChange(n - 1);
                // This button goes with the last one: the keyboard stays on the row.
                if (n === 1) more.current?.focus();
              }}
              className="grid h-11 w-11 place-items-center rounded-full transition-transform active:scale-90"
            >
              <Glyph d="M6 12h12" width={2.8} />
            </button>
            <span aria-live="polite" className="min-w-6 text-center text-[17px] font-black">
              {n}
            </span>
          </>
        ) : null}
        <button ref={more} type="button" aria-label={on ? `One more ${name}` : `Add ${name}`} onClick={() => onChange(n + 1)} className={cn("grid h-11 place-items-center rounded-full text-[15px] font-bold transition-transform active:scale-90", on ? "w-11" : "px-5")}>
          {on ? <Glyph d="M12 6v12M6 12h12" width={2.8} /> : "Add"}
        </button>
      </span>
    </li>
  );
}
