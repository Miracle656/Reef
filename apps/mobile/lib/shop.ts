/**
 * Shops and orders, from the phone: reading and saving a shop, making an order,
 * watching it get paid, and the sales list. The rules are on the web wallet's
 * server (`@umbra/core/server` `createShopService`); this talks to its API, the
 * same one the web wallet uses, so a shop is the same shop on both.
 */
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { passkey, shop } from "@umbra/core";
import { WALLET_API_URL } from "./config";
import { passkeyMessage, walletPasskeyProvider } from "./passkey";

export class ShopApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${WALLET_API_URL}${path}`, { ...init, headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...(init?.headers as Record<string, string> | undefined) } });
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

// ---- the sales key: what lets this phone read the shop's sales -----------------

const keyName = (owner: string) => `reef.shop.key.${owner}`;

export const salesKey = (owner: string): Promise<string | null> => SecureStore.getItemAsync(keyName(owner)).catch(() => null);

/** SHA-256 of a sales key, as hex: the same as `shop.readerHash`, which needs a browser's crypto. */
export const readerHash = (key: string): Promise<string> => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, key);

/** The shop's paid and refunded orders, newest first. Null while this phone isn't let in. */
export function useSales(s: shop.Shop | null | undefined) {
  return useQuery({
    queryKey: ["shop", "sales", s?.owner, s?.updatedAtMs],
    enabled: Boolean(s),
    refetchInterval: 20_000,
    retry: false,
    queryFn: async (): Promise<shop.ShopOrder[] | null> => {
      const key = await salesKey(s!.owner);
      if (!key || !s!.readers.includes(await readerHash(key))) return null;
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
 * Save the wallet's shop. The wallet signs the whole document: one passkey
 * prompt. This phone's sales key is signed in with it (made here the first
 * time), next to the keys of the owner's other devices.
 */
export function useSaveShop() {
  const qc = useQueryClient();
  return async (owner: passkey.PasskeyWallet, draft: ShopDraft, current: shop.Shop | null): Promise<shop.Shop> => {
    const key = (await salesKey(owner.address)) ?? shop.randomId(32);
    const mine = await readerHash(key);
    const readers = [mine, ...(current?.readers ?? []).filter((r) => r !== mine)].slice(0, shop.SHOP_MAX_READERS);
    const parsed = shop.ShopMessageSchema.safeParse({
      owner: owner.address,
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
    let signature: string;
    try {
      signature = await passkey.signMessageWithPasskey(owner, walletPasskeyProvider(), shop.canonicalShopBytes(parsed.data));
    } catch (e) {
      throw new ShopApiError(passkeyMessage(e, "confirm"), 0, null);
    }
    const body = await call<{ shop: shop.ShopWire }>("/api/shop", { method: "POST", body: JSON.stringify({ message: parsed.data, signature }) });
    await SecureStore.setItemAsync(keyName(owner.address), key).catch(() => undefined);
    const saved = shop.shopFromWire(body.shop);
    qc.setQueryData(["shop", "owner", owner.address], saved);
    void qc.invalidateQueries({ queryKey: ["shop"] });
    return saved;
  };
}
