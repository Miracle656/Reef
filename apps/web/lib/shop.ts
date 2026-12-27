"use client";

/**
 * Shops and orders, from the browser: reading and saving a shop, making an
 * order, watching it get paid, and the sales list. The rules are on the server
 * (`@umbra/core/server` `createShopService`); see app/api/shop.
 */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ANSWER_MS, fetchWithin, shop } from "@umbra/core";
import { useWalletSignMessage } from "./wallet";

export class ShopApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

/** The shop was changed on another device since it was read here: nothing was saved, and this is how it stands now. */
export class ShopChangedError extends ShopApiError {
  constructor(readonly now: shop.Shop | null) {
    super("Your shop was changed on another device, so nothing was saved. This is the newest version: make your change again.", 409, "changed");
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetchWithin(ANSWER_MS, url, { cache: "no-store", ...init, headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  } catch {
    throw new ShopApiError("Couldn't reach ReeF. Check your connection and try again.", 0, null);
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string; code?: string }) | null;
  if (!res.ok || !json) throw new ShopApiError(json?.error ?? "That didn't work. Try again.", res.status, json?.code ?? null);
  return json;
}

export async function fetchShop(by: { owner: string } | { handle: string }): Promise<shop.Shop | null> {
  const q = "owner" in by ? `owner=${by.owner}` : `handle=${encodeURIComponent(by.handle)}`;
  const body = await call<{ shop: shop.ShopWire | null }>(`/api/shop?${q}`);
  return body.shop ? shop.shopFromWire(body.shop) : null;
}

/** The shop this wallet has, or null. */
export function useMyShop(owner: string | null) {
  return useQuery({ queryKey: ["shop", "owner", owner], enabled: Boolean(owner), staleTime: 30_000, retry: 1, queryFn: () => fetchShop({ owner: owner! }) });
}

export function useShopAt(handle: string | null) {
  return useQuery({ queryKey: ["shop", "handle", handle], enabled: Boolean(handle), staleTime: 30_000, retry: 1, queryFn: () => fetchShop({ handle: handle! }) });
}

export type OrderDraft = { owner: string; coin: string; amount: bigint; note?: string } | { owner: string; items: { id: string; qty: number }[]; note?: string };

export async function createOrder(draft: OrderDraft): Promise<shop.ShopOrder> {
  const body = "items" in draft ? draft : { ...draft, amount: draft.amount.toString() };
  return shop.orderFromWire((await call<{ order: shop.ShopOrderWire }>("/api/shop/orders", { method: "POST", body: JSON.stringify(body) })).order);
}

export async function fetchOrder(id: string): Promise<shop.ShopOrder> {
  return shop.orderFromWire((await call<{ order: shop.ShopOrderWire }>(`/api/shop/orders/${id}`)).order);
}

export async function orderAction(id: string, action: "intend" | "check" | "refund" | "cancel", digest?: string): Promise<shop.ShopOrder> {
  return shop.orderFromWire((await call<{ order: shop.ShopOrderWire }>(`/api/shop/orders/${id}`, { method: "POST", body: JSON.stringify({ action, digest }) })).order);
}

/** One order, looked at again every `everyMs` while that is set. */
export function useOrder(id: string | null, everyMs: number | false = false) {
  return useQuery({ queryKey: ["shop", "order", id], enabled: Boolean(id), refetchInterval: everyMs, staleTime: 1_000, retry: 1, queryFn: () => fetchOrder(id!) });
}

// ---- the sales key: what lets this device read the shop's sales ----------------

const keyName = (owner: string) => `reef:shop:key:${owner}`;

export function salesKey(owner: string): string | null {
  try {
    return localStorage.getItem(keyName(owner));
  } catch {
    return null;
  }
}

function keepSalesKey(owner: string, key: string) {
  try {
    localStorage.setItem(keyName(owner), key);
  } catch {
    /* no storage: this device will be asked again */
  }
}

/** Whether this device may read the shop's sales: it holds a key the shop lists. */
export async function canReadSales(s: shop.Shop): Promise<boolean> {
  const key = salesKey(s.owner);
  return Boolean(key && s.readers.includes(await shop.readerHash(key)));
}

// ---- refunds sent from here that ReeF's list doesn't have yet ---------------------

/**
 * What may have given a sale's money back, newest first: a sale can be tried
 * more than once. `sure`: the network said that the first of them went through.
 * If not, its answer never came, or the page was closed on it.
 */
type Refund = { digests: string[]; sure: boolean };
const REFUNDS_KEY = "reef:shop:refunds";
const refundsSent = (): Record<string, Refund> => {
  try {
    const v = JSON.parse(localStorage.getItem(REFUNDS_KEY) ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<string, Refund>) : {};
  } catch {
    return {};
  }
};
const keepRefunds = (all: Record<string, Refund>) => {
  try {
    localStorage.setItem(REFUNDS_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-40))));
  } catch {
    /* no storage: the list is told now, and only now */
  }
};

/** A refund is about to be signed. Kept, so a sale that was refunded after all isn't offered for it again. */
export function refundMayCome(id: string, digest: string): void {
  const sent = refundsSent();
  const was = sent[id];
  if (!was?.sure) keepRefunds({ ...sent, [id]: { digests: [digest, ...(was?.digests ?? []).filter((d) => d !== digest)].slice(0, 5), sure: false } });
}

/** It wasn't signed, or it was turned down: nothing will come of that one. */
export function refundWont(id: string, digest: string): void {
  const { [id]: was, ...others } = refundsSent();
  if (!was || was.sure) return;
  const digests = was.digests.filter((d) => d !== digest);
  keepRefunds(digests.length ? { ...others, [id]: { digests, sure: false } } : others);
}

/**
 * The money of a refund has gone back: have ReeF's list say so. The server
 * checks the chain itself, which takes a moment to show it. Whether the list has
 * it now; until then it is kept here and told again whenever the sales are read.
 */
export async function recordRefund(id: string, digest: string): Promise<boolean> {
  keepRefunds({ ...refundsSent(), [id]: { digests: [digest], sure: true } });
  for (let i = 0; i < 12; i++) {
    try {
      await orderAction(id, "refund", digest);
      return true;
    } catch (e) {
      if (!(e instanceof ShopApiError) || (e.code !== "not_yet" && e.status !== 0 && e.status < 500)) return false;
      await new Promise((r) => setTimeout(r, 700 + i * 300));
    }
  }
  return false;
}

/**
 * The sales, where every refund sent from here counts as one. ReeF is told again
 * of those its list lacks. One that never got an answer only counts once ReeF
 * finds it on the chain.
 */
async function withRefunds(orders: shop.ShopOrder[]): Promise<shop.ShopOrder[]> {
  const sent = refundsSent();
  const listed = orders.filter((o) => sent[o.id] && o.status === "refunded").map((o) => o.id);
  if (listed.length) keepRefunds(Object.fromEntries(Object.entries(refundsSent()).filter(([id]) => !listed.includes(id))));
  return Promise.all(
    orders.map(async (o) => {
      const refund = sent[o.id];
      if (!refund || o.status !== "paid") return o;
      for (const digest of refund.digests) {
        const now = await orderAction(o.id, "refund", digest).catch(() => null);
        if (now) return now;
      }
      return refund.sure ? { ...o, status: "refunded" as const, refundDigest: refund.digests[0]!, refundAmount: o.amount } : o;
    }),
  );
}

/** The shop's paid and refunded orders, newest first. Null while this device isn't let in. */
export function useSales(s: shop.Shop | null | undefined) {
  return useQuery({
    queryKey: ["shop", "sales", s?.owner, s?.updatedAtMs],
    enabled: Boolean(s),
    refetchInterval: 20_000,
    retry: false,
    queryFn: async (): Promise<shop.ShopOrder[] | null> => {
      const key = salesKey(s!.owner);
      if (!key || !(await canReadSales(s!))) return null;
      const body = await call<{ orders: shop.ShopOrderWire[] }>(`/api/shop/orders?owner=${s!.owner}`, { headers: { "x-reef-sales-key": key } });
      return withRefunds(body.orders.map(shop.orderFromWire));
    },
  });
}

/** When the shops saved from this page were signed, which is what a saved shop is known by. */
const savedAt = new Set<number>();

export interface ShopDraft {
  handle: string;
  name: string;
  about: string;
  coin: string;
  items: shop.ShopItem[];
}

/**
 * Save the wallet's shop. The wallet signs the whole document, so this is one
 * passkey prompt and must be called from a tap. This device's sales key is
 * signed in with it (made here the first time), next to the keys of the
 * owner's other devices. `current` is the shop the draft was made from: if it
 * has changed since, nothing is saved.
 */
export function useSaveShop() {
  const sign = useWalletSignMessage();
  const qc = useQueryClient();
  return useCallback(
    async (owner: string, draft: ShopDraft, current: shop.Shop | null): Promise<shop.Shop> => {
      // Everything awaited before the signature is local and quick: the prompt has to follow the tap.
      const key = salesKey(owner) ?? shop.randomId(32);
      const mine = await shop.readerHash(key);
      const readers = [mine, ...(current?.readers ?? []).filter((r) => r !== mine)].slice(0, shop.SHOP_MAX_READERS);
      const parsed = shop.ShopMessageSchema.safeParse({
        owner,
        handle: draft.handle,
        name: draft.name,
        about: draft.about,
        coin: draft.coin,
        items: draft.items.map((i) => ({ id: i.id, name: i.name, price: i.price.toString() })),
        readers,
        timestamp: Date.now(),
      });
      if (!parsed.success) throw new ShopApiError(shop.shopProblem(parsed.error), 400, "bad_request");
      const refused = shop.notYours(parsed.data, current);
      if (refused) throw new ShopApiError(refused, 400, "bad_request");
      const signature = await sign(shop.canonicalShopBytes(parsed.data));
      savedAt.add(parsed.data.timestamp);
      const post = (base: number | null) => call<{ shop: shop.ShopWire }>("/api/shop", { method: "POST", body: JSON.stringify({ message: parsed.data, signature, base }) });
      const body = await post(current?.updatedAtMs ?? null).catch(async (e: unknown) => {
        if (!(e instanceof ShopApiError) || e.code !== "changed") throw e;
        const now = await fetchShop({ owner });
        // Changed by this very page: a save whose answer got lost did arrive. This one goes on top of it.
        if (now && savedAt.has(now.updatedAtMs)) return post(now.updatedAtMs);
        qc.setQueryData(["shop", "owner", owner], now);
        throw new ShopChangedError(now);
      });
      keepSalesKey(owner, key);
      const saved = shop.shopFromWire(body.shop);
      qc.setQueryData(["shop", "owner", owner], saved);
      void qc.invalidateQueries({ queryKey: ["shop"] });
      return saved;
    },
    [sign, qc],
  );
}
