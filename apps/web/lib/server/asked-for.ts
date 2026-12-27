import { payRequest, shop } from "@umbra/core";
import { nearReef } from "@umbra/core/names";
import type { ShopService } from "@umbra/core/server";
import { walletConfig } from "@/lib/config";
import { getShops } from "./shop";

/**
 * What a link to a shop, or to a request for money, is about: read here for the
 * title and the picture a chat app shows. The page itself asks for the same
 * things again, and only the page takes a payment.
 */

/** A chat app waits a few seconds and then shows the link bare. */
const WAIT_MS = 4_000;

/** Null when there is no such thing; `undefined` when the shops can't be read just now, which says nothing about it. */
function ask<T>(read: (service: ShopService) => Promise<T>): Promise<T | null | undefined> {
  const answer = getShops()
    .then((shops) => (shops.ok ? read(shops.service) : undefined))
    .catch((e) => {
      if ((e as { status?: unknown } | null)?.status === 404) return null;
      console.error("[shop link]", e instanceof Error ? e.message : e);
      return undefined;
    });
  return Promise.race([answer, new Promise<undefined>((late) => setTimeout(late, WAIT_MS))]);
}

/**
 * The shop with this web name; null when there is none. A name that could be
 * taken for ReeF's own counts as one that can't be read (`undefined`): the page
 * still opens, but ReeF's card doesn't say it. Nor does it repeat a line about
 * the shop that speaks of ReeF.
 */
export async function shopCalled(handle: string): Promise<shop.Shop | null | undefined> {
  const name = shop.HandleSchema.safeParse(handle.toLowerCase());
  const found = name.success ? await ask((s) => s.shopAt(name.data)) : null;
  if (!found) return found;
  if (nearReef(found.name) || nearReef(found.handle)) return undefined;
  return nearReef(found.about) ? { ...found, about: "" } : found;
}

export interface Asked {
  /** as it reads: "$12.50" */
  amount: string;
  /** the shop's name, for an order from one; left out where it could be taken for ReeF's */
  from: string | null;
}

/**
 * What the link to /wallet/pay asks for, or null when it can't say or can't be
 * paid. The line somebody wrote about it is left out: on a picture with ReeF's
 * name it would read as ReeF's own words.
 */
export async function askedFor(query: URLSearchParams): Promise<Asked | null> {
  if (!walletConfig || !payRequest.asksOnce(query)) return null;
  const id = query.get("order");
  if (id === null) {
    try {
      const { coin, amount } = payRequest.parsePayRequest(query, walletConfig);
      return { amount: payRequest.requestAmountText(coin, amount), from: null };
    } catch {
      return null;
    }
  }
  if (!/^[0-9a-f]{32}$/.test(id)) return null;
  const order = await ask((s) => s.order(id));
  const coin = order && walletConfig.coins.find((c) => c.symbol === order.coin);
  if (!coin || order.network !== walletConfig.network || !shop.orderPayable(order, Date.now())) return null;
  return { amount: payRequest.requestAmountText(coin, order.amount), from: order.shopName && !nearReef(order.shopName) ? order.shopName : null };
}
