"use client";

/**
 * Shops and orders, from the browser: reading and saving a shop, making an
 * order, watching it get paid, and the sales list. The rules are on the server
 * (`@umbra/core/server` `createShopService`); see app/api/shop.
 */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { shop } from "@umbra/core";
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

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init, headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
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
      return body.orders.map(shop.orderFromWire);
    },
  });
}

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
 * owner's other devices.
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
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const where = String(issue?.path[0] ?? "");
        throw new ShopApiError(
          where === "handle"
            ? issue?.message.includes("reserved")
              ? "That shop link is reserved. Pick another."
              : "The shop link can have lowercase letters, digits and dashes, 3 to 30 characters."
            : where === "name"
              ? "Give the shop a name of 2 to 40 characters."
              : where === "items"
                ? "Check the items: each needs a name and a price."
                : "Check the shop's details.",
          400,
          "bad_request",
        );
      }
      const signature = await sign(shop.canonicalShopBytes(parsed.data));
      const body = await call<{ shop: shop.ShopWire }>("/api/shop", { method: "POST", body: JSON.stringify({ message: parsed.data, signature }) });
      keepSalesKey(owner, key);
      const saved = shop.shopFromWire(body.shop);
      qc.setQueryData(["shop", "owner", owner], saved);
      void qc.invalidateQueries({ queryKey: ["shop"] });
      return saved;
    },
    [sign, qc],
  );
}
