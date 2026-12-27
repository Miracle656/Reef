/**
 * SERVER-ONLY. The rules for shops and orders, with storage, signature
 * checking and the chain injected so the whole flow is unit-tested.
 *
 * Nothing here moves money or can. What it decides is what the list says:
 *
 *  - A shop changes only by a document its owner's wallet signed, minutes ago,
 *    newer than the last one.
 *  - An order is PAID when the chain shows a successful transaction that put
 *    exactly the order's amount of its coin at the shop's address. One
 *    transaction pays one order.
 *  - Which order a payment belongs to: a ReeF payer says which transaction it
 *    is about to send BEFORE sending it (`intend`), when nobody else can know
 *    that transaction's digest. A digest can be promised to one order only, so
 *    nobody can point their own order at someone else's payment afterwards.
 *    A payment from another wallet has no promise; it goes to the oldest open
 *    order for that exact amount made before it arrived.
 *  - An order is REFUNDED when the chain shows the shop sending money back to
 *    whoever paid. The shop does that from its own wallet; the server only
 *    checks it.
 */
import { normalizeStructTag, normalizeSuiAddress } from "@mysten/sui/utils";
import type { ActivityItem } from "../wallet/activity";
import { minSendAmount, type WalletCoin } from "../wallet/index";
import { CreateOrderSchema, ORDER_OPEN_MS, SALES_SHOWN, SHOP_FRESH_MS, SignedShopSchema, canonicalShopBytes, linesTotal, notYours, orderPayable, readerHash, shopProblem, type OrderLine, type Shop, type ShopOrder } from "./index";
import type { ShopStore } from "./store";

export class ShopError extends Error {
  constructor(
    readonly code: "bad_request" | "stale" | "changed" | "bad_signature" | "taken" | "not_found" | "too_many" | "not_allowed" | "not_yet",
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** One transaction, as much as these rules need. */
export interface ChainTransfer {
  success: boolean;
  sender: string;
  /** when the chain recorded it; null while it is too new to have a time */
  atMs: number | null;
  /** who gained and lost what: positive amounts arrived */
  changes: { address: string; coinType: string; amount: bigint }[];
}

export interface ShopDeps {
  store: ShopStore;
  network: string;
  /** the coins a shop may price in and be paid in */
  coins: readonly WalletCoin[];
  verifyOwner: (owner: string, bytes: Uint8Array, signature: string) => Promise<boolean>;
  /** Look one transaction up by digest; null when the chain doesn't have it (yet). */
  readTransfer: (digest: string) => Promise<ChainTransfer | null>;
  /** The newest payments in and out of an address (the wallet's history). */
  recentActivity: (owner: string) => Promise<ActivityItem[]>;
  now?: () => number;
  /** a long random id for a new order */
  newId: () => string;
  /** orders that may be made for one shop in an hour */
  hourlyOrders?: number;
}

export interface ShopService {
  saveShop(body: unknown): Promise<Shop>;
  shopOf(owner: string): Promise<Shop | null>;
  shopAt(handle: string): Promise<Shop | null>;
  createOrder(body: unknown): Promise<ShopOrder>;
  order(id: string): Promise<ShopOrder>;
  /** A payer is about to send this transaction for this order. */
  intend(id: string, digest: string): Promise<void>;
  /** See whether the order has been paid, and record it if so. `digest` is the payer's own transaction, when it knows it. */
  settle(id: string, digest?: string): Promise<ShopOrder>;
  /** The shop sent the money back in this transaction. */
  refund(id: string, digest: string): Promise<ShopOrder>;
  cancel(id: string): Promise<ShopOrder>;
  /** Paid and refunded orders, for a device holding one of the shop's sales keys. */
  sales(owner: string, key: string): Promise<ShopOrder[]>;
}

const DIGEST = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const ORDER_ID = /^[0-9a-f]{32}$/;
/** The chain's clock and the server's don't agree to the second. */
const SKEW_MS = 60_000;
const MAX_WHOLE = 1_000_000n;

export function createShopService(deps: ShopDeps): ShopService {
  const { store, verifyOwner, readTransfer, recentActivity } = deps;
  const now = deps.now ?? Date.now;
  const hourly = deps.hourlyOrders ?? 300;
  const coinBySymbol = (symbol: string) => deps.coins.find((c) => c.symbol.toUpperCase() === symbol.toUpperCase());
  const sameType = (a: string, b: string) => {
    try {
      return normalizeStructTag(a) === normalizeStructTag(b);
    } catch {
      return false;
    }
  };
  const sameAddress = (a: string, b: string) => normalizeSuiAddress(a) === normalizeSuiAddress(b);

  function checkAmount(coin: WalletCoin, amount: bigint) {
    if (amount < minSendAmount(coin)) throw new ShopError("bad_request", `That is less than the smallest ${coin.symbol} payment.`, 400);
    if (amount > MAX_WHOLE * 10n ** BigInt(coin.decimals)) throw new ShopError("bad_request", "That amount is too large for one order.", 400);
  }

  async function getOrder(id: string): Promise<ShopOrder> {
    if (!ORDER_ID.test(id)) throw new ShopError("not_found", "There is no such order.", 404);
    const order = await store.getOrder(id);
    if (!order) throw new ShopError("not_found", "There is no such order.", 404);
    return order;
  }

  /** What `t` put at the order's address in the order's coin, exactly; 0 when it isn't this order's payment. */
  function paidBy(order: ShopOrder, t: ChainTransfer): boolean {
    if (!t.success) return false;
    const got = t.changes.filter((c) => sameAddress(c.address, order.owner) && sameType(c.coinType, order.coinType)).reduce((n, c) => n + c.amount, 0n);
    return got === order.amount;
  }

  async function settleByDigest(order: ShopOrder, digest: string): Promise<ShopOrder | null> {
    const t = await readTransfer(digest);
    if (!t || !paidBy(order, t)) return null;
    // Not a payment from before the order existed.
    if (t.atMs !== null && t.atMs < order.createdAtMs - SKEW_MS) return null;
    if (sameAddress(t.sender, order.owner)) return null;
    const done = await store.markPaid(order.id, { payer: normalizeSuiAddress(t.sender), payDigest: digest, paidAtMs: t.atMs ?? now() });
    return done ? getOrder(order.id) : null;
  }

  /** A payment with no promise behind it: from the history, the oldest fitting one, to the oldest fitting order. */
  async function settleFromHistory(order: ShopOrder): Promise<ShopOrder | null> {
    const items = await recentActivity(order.owner);
    const fits = items
      .filter((i) => i.kind === "in" && i.at !== null && i.changes.some((c) => c.symbol === order.coin && c.amount === order.amount))
      .sort((a, b) => a.at! - b.at!);
    if (!fits.length) return null;
    const free: ActivityItem[] = [];
    for (const i of fits) {
      if (await store.digestUsed(i.digest)) continue;
      // Promised to an order: that order settles it itself.
      const holder = await store.intentHolder(i.digest);
      if (holder && holder !== order.id) continue;
      free.push(i);
    }
    if (!free.length) return null;
    // Oldest order first, each taking the oldest payment that came after it was made.
    const waiting = await store.openMatching(order.owner, order.coin, order.amount);
    const left = [...free];
    for (const w of waiting) {
      if (!orderPayable(w, now()) && w.id !== order.id) continue;
      const at = left.findIndex((i) => i.at! >= w.createdAtMs - SKEW_MS);
      if (at < 0) continue;
      const [mine] = left.splice(at, 1);
      if (w.id !== order.id) continue;
      const done = await store.markPaid(order.id, { payer: mine!.counterparty ? normalizeSuiAddress(mine!.counterparty) : null, payDigest: mine!.digest, paidAtMs: mine!.at! });
      return done ? getOrder(order.id) : null;
    }
    return null;
  }

  return {
    async saveShop(body) {
      const parsed = SignedShopSchema.safeParse(body);
      if (!parsed.success) throw new ShopError("bad_request", shopProblem(parsed.error), 400);
      const { message: m, signature, base } = parsed.data;
      if (Math.abs(now() - m.timestamp) > SHOP_FRESH_MS) throw new ShopError("stale", "That took too long. Try again.", 400);
      const coin = coinBySymbol(m.coin);
      if (!coin) throw new ShopError("bad_request", "Prices can't be in that coin.", 400);
      for (const item of m.items) checkAmount(coin, BigInt(item.price));

      let ok = false;
      try {
        ok = await verifyOwner(m.owner, canonicalShopBytes(m), signature);
      } catch {
        ok = false;
      }
      if (!ok) throw new ShopError("bad_signature", "The signature doesn't match this wallet.", 401);

      const old = await store.getShop(m.owner);
      const refused = notYours(m, old);
      if (refused) throw new ShopError("bad_request", refused, 400);
      // The whole document is replaced, so one written over an older version would take back what another device changed since.
      if (base !== undefined && base !== (old?.updatedAtMs ?? null)) throw new ShopError("changed", "Your shop was changed on another device, so nothing was saved.", 409);
      // A signed document is used once: nothing at or before the last change is taken again.
      if (old && m.timestamp <= old.updatedAtMs) throw new ShopError("stale", "A newer version of this shop is already saved.", 409);
      const shop: Shop = {
        owner: m.owner,
        handle: m.handle,
        name: m.name,
        about: m.about,
        coin: coin.symbol,
        items: m.items.map((i) => ({ id: i.id, name: i.name, price: BigInt(i.price) })),
        readers: m.readers,
        createdAtMs: old?.createdAtMs ?? m.timestamp,
        updatedAtMs: m.timestamp,
      };
      if (!(await store.putShop(shop))) throw new ShopError("taken", "Another shop already has that link. Pick another.", 409);
      return shop;
    },

    shopOf: (owner) => store.getShop(normalizeSuiAddress(owner)),
    shopAt: (handle) => store.getShopByHandle(handle.toLowerCase()),

    async createOrder(body) {
      const parsed = CreateOrderSchema.safeParse(body);
      if (!parsed.success) throw new ShopError("bad_request", "That order couldn't be read.", 400);
      const o = parsed.data;
      const shop = await store.getShop(o.owner);

      let coin: WalletCoin | undefined;
      let lines: OrderLine[] = [];
      let amount: bigint;
      if (o.items) {
        if (!shop) throw new ShopError("not_found", "That shop isn't here any more.", 404);
        coin = coinBySymbol(shop.coin);
        // Prices come from the shop's own list, never from whoever is ordering.
        lines = o.items.map((want) => {
          const item = shop.items.find((i) => i.id === want.id);
          if (!item) throw new ShopError("bad_request", "Something in this order is no longer sold. Reload the shop and try again.", 409);
          return { name: item.name, price: item.price, qty: want.qty };
        });
        amount = linesTotal(lines);
      } else {
        coin = coinBySymbol(o.coin!);
        amount = BigInt(o.amount!);
      }
      if (!coin) throw new ShopError("bad_request", "Orders can't be in that coin.", 400);
      checkAmount(coin, amount);
      if ((await store.countOrdersSince(o.owner, now() - 3600_000)) >= hourly) throw new ShopError("too_many", "This shop has had a lot of orders in the last hour. Try again shortly.", 429);

      const order: ShopOrder = {
        id: deps.newId(),
        owner: o.owner,
        network: deps.network,
        coin: coin.symbol,
        coinType: coin.type,
        decimals: coin.decimals,
        amount,
        note: o.note ? o.note : null,
        lines,
        shopName: shop?.name ?? null,
        status: "open",
        intentDigest: null,
        payer: null,
        payDigest: null,
        paidAtMs: null,
        refundDigest: null,
        refundAmount: null,
        refundedAtMs: null,
        createdAtMs: now(),
        expiresAtMs: now() + ORDER_OPEN_MS,
      };
      if (!ORDER_ID.test(order.id)) throw new Error("newId must give 32 hex characters");
      await store.insertOrder(order);
      return order;
    },

    order: getOrder,

    async intend(id, digest) {
      if (!DIGEST.test(digest)) throw new ShopError("bad_request", "That isn't a transaction.", 400);
      const order = await getOrder(id);
      if (!orderPayable(order, now())) throw new ShopError("not_allowed", "This order can't be paid any more.", 409);
      // Promised before, and paid without the payer ever hearing so? Then nobody makes a second payment ready for it.
      if (order.intentDigest && order.intentDigest !== digest && (await settleByDigest(order, order.intentDigest).catch(() => null))) {
        throw new ShopError("not_allowed", "This order is paid already.", 409);
      }
      // A promise is only worth something made before the transaction is public.
      if (await readTransfer(digest).catch(() => null)) throw new ShopError("not_allowed", "That transaction was already sent.", 409);
      if (!(await store.setIntent(id, digest))) throw new ShopError("not_allowed", "That transaction belongs to another order.", 409);
    },

    async settle(id, digest) {
      if (digest !== undefined && !DIGEST.test(digest)) throw new ShopError("bad_request", "That isn't a transaction.", 400);
      const order = await getOrder(id);
      if (order.status !== "open") return order;
      // The payer's own transaction, promised to this order before it was sent.
      if (digest && order.intentDigest === digest) {
        const paid = await settleByDigest(order, digest);
        if (paid) return paid;
      } else if (order.intentDigest) {
        // The payer may have paid and lost its connection before saying so.
        const paid = await settleByDigest(order, order.intentDigest).catch(() => null);
        if (paid) return paid;
      }
      const found = await settleFromHistory(order).catch(() => null);
      return found ?? getOrder(id);
    },

    async refund(id, digest) {
      if (!DIGEST.test(digest)) throw new ShopError("bad_request", "That isn't a transaction.", 400);
      const order = await getOrder(id);
      if (order.status === "refunded") return order;
      if (order.status !== "paid" || !order.payer) throw new ShopError("not_allowed", "Only a paid order with a known payer can be refunded here.", 409);
      const t = await readTransfer(digest);
      if (!t) throw new ShopError("not_yet", "The network doesn't show that transaction yet. Try again in a moment.", 409);
      const back = t.changes.filter((c) => sameAddress(c.address, order.payer!) && sameType(c.coinType, order.coinType)).reduce((n, c) => n + c.amount, 0n);
      const afterPayment = t.atMs === null || order.paidAtMs === null || t.atMs >= order.paidAtMs - SKEW_MS;
      if (!t.success || !sameAddress(t.sender, order.owner) || back <= 0n || back > order.amount || !afterPayment) {
        throw new ShopError("not_allowed", "That transaction isn't a refund of this order.", 409);
      }
      if (!(await store.markRefunded(id, { refundDigest: digest, refundAmount: back, refundedAtMs: t.atMs ?? now() }))) {
        throw new ShopError("not_allowed", "That transaction was already counted for another order.", 409);
      }
      return getOrder(id);
    },

    async cancel(id) {
      const order = await getOrder(id);
      if (order.status === "open") {
        // Paid a moment ago and not noticed yet? Then it is paid, not cancelled.
        const settled = await this.settle(id).catch(() => order);
        if (settled.status !== "open") return settled;
        await store.cancel(id);
      }
      return getOrder(id);
    },

    async sales(owner, key) {
      const shop = await store.getShop(normalizeSuiAddress(owner));
      if (!shop) throw new ShopError("not_found", "This wallet has no shop yet.", 404);
      if (typeof key !== "string" || key.length < 32 || key.length > 128 || !shop.readers.includes(await readerHash(key))) {
        throw new ShopError("bad_signature", "This device isn't allowed to read this shop's sales.", 401);
      }
      return store.listSales(shop.owner, SALES_SHOWN);
    },
  };
}
