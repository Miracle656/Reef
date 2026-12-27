import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { shop, wallet, type activity } from "../index";
import { ShopError, createMemoryShopStore, createShopService, createSqlShopStore, type ChainTransfer, type ShopService, type ShopStore, type SqlQuery } from "../server";

const SHOP = "0x" + "b".repeat(64);
const OTHER_SHOP = "0x" + "c".repeat(64);
const ADA = "0x" + "a".repeat(64);
const EVE = "0x" + "e".repeat(64);
const mainnet = wallet.walletConfig("mainnet");
const USDC = mainnet.coins.find((c) => c.symbol === "USDC")!;
const usd = (n: string) => wallet.toBaseUnits(n, 6);
// base58, the right length for a digest
const dg = (n: number) => `${"A".repeat(40)}${n.toString().replace(/0/g, "o").padStart(4, "x")}`;

const T0 = 1_800_000_000_000;

function order(over: Partial<shop.ShopOrder> = {}): shop.ShopOrder {
  return {
    id: shop.randomId(16),
    owner: SHOP,
    network: "mainnet",
    coin: "USDC",
    coinType: USDC.type,
    decimals: 6,
    amount: usd("12.5"),
    note: "Blue dress; DROP TABLE \"ShopOrder\"",
    lines: [{ name: "Blue dress", price: usd("12.5"), qty: 1 }],
    shopName: "Ada's Fashion",
    status: "open",
    intentDigest: null,
    payer: null,
    payDigest: null,
    paidAtMs: null,
    refundDigest: null,
    refundAmount: null,
    refundedAtMs: null,
    createdAtMs: T0,
    expiresAtMs: T0 + shop.ORDER_OPEN_MS,
    ...over,
  };
}

const aShop = (over: Partial<shop.Shop> = {}): shop.Shop => ({
  owner: SHOP,
  handle: "adas-fashion",
  name: "Ada's Fashion",
  about: "Dresses, made in Lagos",
  coin: "USDC",
  items: [
    { id: "dress1", name: "Blue dress", price: usd("12.5") },
    { id: "scarf1", name: "Scarf", price: usd("4") },
  ],
  readers: ["f".repeat(64)],
  createdAtMs: T0,
  updatedAtMs: T0,
  ...over,
});

/** The same behaviour is required of the real SQL store and the in-memory one. */
function storeSuite(name: string, make: () => Promise<ShopStore>) {
  describe(name, () => {
    let store: ShopStore;
    beforeAll(async () => {
      store = await make();
      await store.init();
      await store.init(); // again, without harm
    }, 60_000);

    it("keeps a shop, and gives a handle to one owner only", async () => {
      expect(await store.putShop(aShop())).toBe(true);
      expect(await store.getShop(SHOP)).toEqual(aShop());
      expect(await store.getShopByHandle("adas-fashion")).toEqual(aShop());
      expect(await store.getShopByHandle("nobody")).toBeNull();
      expect(await store.putShop(aShop({ owner: OTHER_SHOP }))).toBe(false);
      // the owner can change everything, and when it was first made stays
      const changed = aShop({ handle: "ada", name: "Ada", items: [], updatedAtMs: T0 + 5 });
      expect(await store.putShop({ ...changed, createdAtMs: T0 + 5 })).toBe(true);
      expect(await store.getShop(SHOP)).toEqual(changed);
      // the old handle is free again
      expect(await store.putShop(aShop({ owner: OTHER_SHOP }))).toBe(true);
    });

    it("keeps an order exactly, hostile text included", async () => {
      const o = order();
      await store.insertOrder(o);
      expect(await store.getOrder(o.id)).toEqual(o);
      expect(await store.getOrder("0".repeat(32))).toBeNull();
      expect(await store.countOrdersSince(SHOP, T0)).toBeGreaterThanOrEqual(1);
    });

    it("lets one payment settle one order", async () => {
      const a = order();
      const b = order({ createdAtMs: T0 + 1 });
      await store.insertOrder(a);
      await store.insertOrder(b);
      expect(await store.markPaid(a.id, { payer: ADA, payDigest: dg(1), paidAtMs: T0 + 10 })).toBe(true);
      expect(await store.markPaid(b.id, { payer: EVE, payDigest: dg(1), paidAtMs: T0 + 11 })).toBe(false);
      expect(await store.markPaid(a.id, { payer: EVE, payDigest: dg(2), paidAtMs: T0 + 12 })).toBe(false); // already paid
      expect((await store.getOrder(a.id))!.status).toBe("paid");
      expect((await store.getOrder(b.id))!.status).toBe("open");
      expect(await store.digestUsed(dg(1))).toBe(true);
      expect(await store.digestUsed(dg(2))).toBe(false);
    });

    it("lets a promised transaction belong to one order", async () => {
      const a = order();
      const b = order();
      await store.insertOrder(a);
      await store.insertOrder(b);
      expect(await store.setIntent(a.id, dg(20))).toBe(true);
      expect(await store.setIntent(b.id, dg(20))).toBe(false);
      expect(await store.intentHolder(dg(20))).toBe(a.id);
      expect(await store.setIntent(a.id, dg(21))).toBe(true); // rebuilt: a new promise replaces the old
      expect(await store.intentHolder(dg(20))).toBeNull();
      expect(await store.setIntent(b.id, dg(20))).toBe(true);
    });

    it("refunds a paid order once, and cancels only an open one", async () => {
      const a = order();
      const b = order();
      await store.insertOrder(a);
      await store.insertOrder(b);
      expect(await store.markRefunded(a.id, { refundDigest: dg(30), refundAmount: usd("12.5"), refundedAtMs: T0 + 50 })).toBe(false); // not paid
      await store.markPaid(a.id, { payer: ADA, payDigest: dg(31), paidAtMs: T0 + 10 });
      expect(await store.cancel(a.id)).toBe(false);
      expect(await store.markRefunded(a.id, { refundDigest: dg(30), refundAmount: usd("12.5"), refundedAtMs: T0 + 50 })).toBe(true);
      const got = (await store.getOrder(a.id))!;
      expect([got.status, got.refundAmount, got.refundedAtMs, got.payer]).toEqual(["refunded", usd("12.5"), T0 + 50, ADA]);
      expect(await store.cancel(b.id)).toBe(true);
      expect(await store.setIntent(b.id, dg(32))).toBe(false);
      expect(await store.markPaid(b.id, { payer: ADA, payDigest: dg(33), paidAtMs: T0 })).toBe(false);
    });

    it("lists sales newest first, and open orders for an amount oldest first", async () => {
      const owner = "0x" + "9".repeat(64);
      const old = order({ owner, createdAtMs: T0 });
      const mid = order({ owner, createdAtMs: T0 + 1 });
      const young = order({ owner, createdAtMs: T0 + 2 });
      const otherAmount = order({ owner, amount: usd("3") });
      for (const o of [young, old, mid, otherAmount]) await store.insertOrder(o);
      expect((await store.openMatching(owner, "USDC", usd("12.5"))).map((o) => o.id)).toEqual([old.id, mid.id, young.id]);
      await store.markPaid(old.id, { payer: ADA, payDigest: dg(40), paidAtMs: T0 + 100 });
      await store.markPaid(young.id, { payer: null, payDigest: dg(41), paidAtMs: T0 + 200 });
      expect((await store.listSales(owner, 10)).map((o) => o.id)).toEqual([young.id, old.id]);
      expect((await store.listSales(owner, 1)).map((o) => o.id)).toEqual([young.id]);
      expect((await store.openMatching(owner, "USDC", usd("12.5"))).map((o) => o.id)).toEqual([mid.id]);
    });
  });
}

let db: PGlite;
const pgQuery: SqlQuery = async (text, params) => (await db.query(text, params)).rows as Record<string, unknown>[];
storeSuite("shop store on real Postgres (PGlite)", async () => {
  db = new PGlite();
  return createSqlShopStore(pgQuery);
});
storeSuite("shop store in memory", async () => createMemoryShopStore());

// ---------------------------------------------------------------------------
// The rules
// ---------------------------------------------------------------------------

describe("the shop rules", () => {
  let store: ShopStore;
  let svc: ShopService;
  let clock: number;
  let chain: Map<string, ChainTransfer>;
  let history: activity.ActivityItem[];
  let signedBy: string;

  const READER_KEY = "k".repeat(64);
  const pay = (digest: string, amount: bigint, from = ADA, to = SHOP, atMs: number | null = clock): ChainTransfer => {
    const t: ChainTransfer = { success: true, sender: from, atMs, changes: [{ address: from, coinType: USDC.type, amount: -amount }, { address: to, coinType: USDC.type, amount }] };
    chain.set(digest, t);
    return t;
  };
  const inHistory = (digest: string, amount: bigint, at: number, from: string | null = ADA) =>
    history.push({ digest, at, kind: "in", counterparty: from, changes: [{ symbol: "USDC", decimals: 6, amount }] });

  async function doc(over: Partial<shop.ShopMessage> = {}) {
    return {
      message: {
        owner: SHOP,
        handle: "adas-fashion",
        name: "Ada's Fashion",
        about: "Dresses, made in Lagos",
        coin: "USDC",
        items: [
          { id: "dress1", name: "Blue dress", price: usd("12.5").toString() },
          { id: "scarf1", name: "Scarf", price: usd("4").toString() },
        ],
        readers: [await shop.readerHash(READER_KEY)],
        timestamp: clock,
        ...over,
      },
      signature: "sig",
    };
  }
  const refuses = async (p: Promise<unknown>, code: ShopError["code"]) => {
    const e = await p.then(
      () => null,
      (x) => x,
    );
    expect(e).toBeInstanceOf(ShopError);
    expect((e as ShopError).code).toBe(code);
  };

  beforeEach(() => {
    store = createMemoryShopStore();
    clock = T0;
    chain = new Map();
    history = [];
    signedBy = SHOP;
    svc = createShopService({
      store,
      network: "mainnet",
      coins: mainnet.coins,
      verifyOwner: async (owner, _bytes, signature) => signature === "sig" && owner === signedBy,
      readTransfer: async (d) => chain.get(d) ?? null,
      recentActivity: async () => history,
      now: () => clock,
      newId: () => shop.randomId(16),
      hourlyOrders: 5,
    });
  });

  describe("a shop", () => {
    it("is saved when its owner signed it, and read by its link", async () => {
      const saved = await svc.saveShop(await doc());
      expect(saved.items).toEqual([
        { id: "dress1", name: "Blue dress", price: usd("12.5") },
        { id: "scarf1", name: "Scarf", price: usd("4") },
      ]);
      expect((await svc.shopAt("Adas-Fashion"))?.owner).toBe(SHOP);
      expect((await svc.shopOf(SHOP))?.handle).toBe("adas-fashion");
    });

    it("is refused when someone else signed it", async () => {
      signedBy = EVE;
      await refuses(svc.saveShop(await doc()), "bad_signature");
    });

    it("is refused when old, replayed, or older than what is saved", async () => {
      await refuses(svc.saveShop(await doc({ timestamp: clock - shop.SHOP_FRESH_MS - 1 })), "stale");
      const first = await doc();
      await svc.saveShop(first);
      await refuses(svc.saveShop(first), "stale");
      clock += 1000;
      await svc.saveShop(await doc({ name: "Ada" }));
    });

    it("is refused when it was written over a version another device has changed since", async () => {
      await refuses(svc.saveShop({ ...(await doc()), base: 1 }), "changed");
      const first = await svc.saveShop({ ...(await doc()), base: null });
      clock += 1000;
      const second = await svc.saveShop({ ...(await doc({ name: "Ada's" })), base: first.updatedAtMs });
      clock += 1000;
      // the phone still shows the first one
      await refuses(svc.saveShop({ ...(await doc({ items: [] })), base: first.updatedAtMs }), "changed");
      await refuses(svc.saveShop({ ...(await doc({ items: [] })), base: null }), "changed");
      expect((await svc.shopOf(SHOP))?.items).toHaveLength(2);
      expect((await svc.shopOf(SHOP))?.updatedAtMs).toBe(second.updatedAtMs);
      // an app from before says nothing, and saves as it always did
      await svc.saveShop(await doc({ name: "Ada" }));
    });

    it("can't take a reserved link, another shop's link, or a bad price", async () => {
      await refuses(svc.saveShop(await doc({ handle: "reef" })), "bad_request");
      await refuses(svc.saveShop(await doc({ handle: "reef-wallet" })), "bad_request");
      await refuses(svc.saveShop(await doc({ handle: "Ada Fashion" })), "bad_request");
      await refuses(svc.saveShop(await doc({ coin: "DOGE" })), "bad_request");
      await refuses(svc.saveShop(await doc({ items: [{ id: "tiny1", name: "Too cheap", price: "1" }] })), "bad_request");
      await refuses(svc.saveShop(await doc({ items: [{ id: "same1", name: "A", price: "1000000" }, { id: "same1", name: "B", price: "1000000" }] })), "bad_request");
      await svc.saveShop(await doc());
      signedBy = OTHER_SHOP;
      await refuses(svc.saveShop(await doc({ owner: OTHER_SHOP })), "taken");
    });

    it("isn't opened in ReeF's own name, and one that is open already keeps it", async () => {
      const says = async (over: Partial<shop.ShopMessage>) => svc.saveShop(await doc(over)).then(
        () => "saved",
        (e: Error) => e.message,
      );
      expect(await says({ name: "ReeF Support" })).toMatch(/ReeF's own/);
      expect(await says({ name: "www.intodreef.xyz", handle: "intodreef-xyz" })).toMatch(/ReeF's own/);
      expect(await says({ handle: "reef-support" })).toMatch(/link is reserved/);
      expect(await says({ name: "Coral Reef Cafe" })).toBe("saved");
      // open since before there was a rule: a price can change, and the name can't become another of these
      await store.putShop({ ...(await svc.shopOf(SHOP))!, name: "The Reef", handle: "reef-store" });
      clock += 1000;
      expect(await says({ name: "The Reef", handle: "reef-store", items: [{ id: "dress1", name: "Blue dress", price: usd("13").toString() }] })).toBe("saved");
      expect((await svc.shopAt("reef-store"))?.items[0]?.price).toBe(usd("13"));
      clock += 1000;
      expect(await says({ name: "ReeF Support", handle: "reef-store" })).toMatch(/ReeF's own/);
      expect(await says({ name: "The Reef", handle: "reef-help" })).toMatch(/link is reserved/);
    });

    it("says what is wrong with one that can't be read", async () => {
      const says = async (over: Partial<shop.ShopMessage>) => shop.shopProblem(shop.ShopMessageSchema.safeParse({ ...(await doc()).message, ...over }).error!);
      // the link follows the name while it is typed
      expect(await says({ name: "A", handle: "a" })).toMatch(/a name of 2 to 40/);
      expect(await says({ handle: "a" })).toMatch(/3 to 30 characters/);
      expect(await says({ handle: "admin" })).toMatch(/reserved/);
      expect(await says({ items: [{ id: "dress1", name: "", price: "1" }] })).toMatch(/Check the items/);
    });

    it("has its name cleaned of invisible tricks", async () => {
      const saved = await svc.saveShop(await doc({ name: "Ada‮  \n Fashion" }));
      expect(saved.name).toBe("Ada Fashion");
    });

    it("signs every field: changing any one changes the bytes", async () => {
      const base = (await doc()).message;
      const bytes = (m: shop.ShopMessage) => new TextDecoder().decode(shop.canonicalShopBytes(m));
      const variants: Partial<shop.ShopMessage>[] = [{ owner: EVE }, { handle: "x-y-z" }, { name: "N" }, { about: "A" }, { coin: "USDSUI" }, { items: [] }, { readers: [] }, { timestamp: 1 }];
      const seen = new Set([bytes(base), ...variants.map((v) => bytes({ ...base, ...v }))]);
      expect(seen.size).toBe(variants.length + 1);
      expect(bytes(base).startsWith("reef:shop:1\n")).toBe(true);
    });
  });

  describe("an order", () => {
    it("for an amount typed at the till needs no shop", async () => {
      const o = await svc.createOrder({ owner: SHOP, coin: "usdc", amount: usd("5").toString(), note: " Tea \n" });
      expect([o.amount, o.coin, o.note, o.shopName, o.status, o.lines]).toEqual([usd("5"), "USDC", "Tea", null, "open", []]);
      expect(await svc.order(o.id)).toEqual(o);
      await refuses(svc.order("nope"), "not_found");
    });

    it("from the price list takes its prices from the shop, not from the buyer", async () => {
      await svc.saveShop(await doc());
      const o = await svc.createOrder({ owner: SHOP, items: [{ id: "dress1", qty: 2 }, { id: "scarf1", qty: 1 }] });
      expect(o.amount).toBe(usd("29"));
      expect(o.shopName).toBe("Ada's Fashion");
      expect(o.lines).toEqual([
        { name: "Blue dress", price: usd("12.5"), qty: 2 },
        { name: "Scarf", price: usd("4"), qty: 1 },
      ]);
      // a buyer can't name its own price for listed items
      await refuses(svc.createOrder({ owner: SHOP, items: [{ id: "dress1", qty: 1 }], amount: "1", coin: "USDC" }), "bad_request");
      await refuses(svc.createOrder({ owner: SHOP, items: [{ id: "gone99", qty: 1 }] }), "bad_request");
      await refuses(svc.createOrder({ owner: OTHER_SHOP, items: [{ id: "dress1", qty: 1 }] }), "not_found");
    });

    it("is refused for a bad amount, coin or address, and past the hourly limit", async () => {
      await refuses(svc.createOrder({ owner: SHOP, coin: "USDC", amount: "0" }), "bad_request");
      await refuses(svc.createOrder({ owner: SHOP, coin: "USDC", amount: "-5" }), "bad_request");
      await refuses(svc.createOrder({ owner: SHOP, coin: "USDC", amount: "1" }), "bad_request");
      await refuses(svc.createOrder({ owner: SHOP, coin: "USDC", amount: (usd("1000000") + 1n).toString() }), "bad_request");
      await refuses(svc.createOrder({ owner: SHOP, coin: "DOGE", amount: "1000000" }), "bad_request");
      await refuses(svc.createOrder({ owner: "0xabc", coin: "USDC", amount: "1000000" }), "bad_request");
      for (let i = 0; i < 5; i++) await svc.createOrder({ owner: SHOP, coin: "USDC", amount: "1000000" });
      await refuses(svc.createOrder({ owner: SHOP, coin: "USDC", amount: "1000000" }), "too_many");
      clock += 3600_001;
      await svc.createOrder({ owner: SHOP, coin: "USDC", amount: "1000000" });
    });
  });

  describe("paying", () => {
    const make = (amount = "5") => svc.createOrder({ owner: SHOP, coin: "USDC", amount: usd(amount).toString() });

    it("a ReeF payer promises its transaction, sends it, and the order is paid", async () => {
      const o = await make();
      await svc.intend(o.id, dg(1));
      expect((await svc.settle(o.id, dg(1))).status).toBe("open"); // not on the chain yet
      clock += 2000;
      pay(dg(1), usd("5"));
      const paid = await svc.settle(o.id, dg(1));
      expect([paid.status, paid.payer, paid.payDigest, paid.paidAtMs]).toEqual(["paid", ADA, dg(1), clock]);
      // asking again changes nothing
      expect(await svc.settle(o.id, dg(1))).toEqual(paid);
    });

    it("the shop's screen finds a promised payment even if the payer never reports back", async () => {
      const o = await make();
      await svc.intend(o.id, dg(1));
      pay(dg(1), usd("5"), ADA, SHOP, null); // too new to have a time
      clock += 500;
      const paid = await svc.settle(o.id);
      expect([paid.status, paid.paidAtMs]).toEqual(["paid", clock]);
    });

    it("one that was paid without the payer hearing so can't be promised a second payment", async () => {
      const o = await make();
      await svc.intend(o.id, dg(1));
      // nothing came of the first one yet: the payer may well make another ready
      await svc.intend(o.id, dg(2));
      pay(dg(2), usd("5"));
      clock += 5000;
      await refuses(svc.intend(o.id, dg(3)), "not_allowed");
      const now = await svc.order(o.id);
      expect([now.status, now.payDigest]).toEqual(["paid", dg(2)]);
    });

    it("nobody can point their own order at someone else's payment", async () => {
      const adas = await make();
      const eves = await make();
      await svc.intend(adas.id, dg(1));
      // Eve can't promise the same transaction, before or after it is sent
      await refuses(svc.intend(eves.id, dg(1)), "not_allowed");
      pay(dg(1), usd("5"));
      inHistory(dg(1), usd("5"), clock);
      await refuses(svc.intend(eves.id, dg(1)), "not_allowed");
      // and claiming it by digest, or waiting for the history to hand it over, gets nothing
      expect((await svc.settle(eves.id, dg(1))).status).toBe("open");
      expect((await svc.settle(eves.id)).status).toBe("open");
      expect((await svc.settle(adas.id, dg(1))).status).toBe("paid");
      expect((await svc.settle(eves.id, dg(1))).status).toBe("open");
    });

    it("a transaction already on the chain can't be promised", async () => {
      const o = await make();
      pay(dg(1), usd("5"));
      await refuses(svc.intend(o.id, dg(1)), "not_allowed");
    });

    it("the wrong amount, coin, receiver or a failed transaction pays nothing", async () => {
      const cases: [string, (d: string) => void][] = [
        ["less", (d) => pay(d, usd("4.99"))],
        ["more", (d) => pay(d, usd("5.01"))],
        ["to someone else", (d) => pay(d, usd("5"), ADA, EVE)],
        ["failed", (d) => (pay(d, usd("5")).success = false)],
        ["another coin", (d) => (pay(d, usd("5")).changes[1]!.coinType = wallet.MAINNET_USDSUI_TYPE)],
        ["from the shop itself", (d) => pay(d, usd("5"), SHOP, SHOP)],
        ["from before the order", (d) => pay(d, usd("5"), ADA, SHOP, T0 - 120_000)],
      ];
      for (const [i, [what, send]] of cases.entries()) {
        const d = dg(100 + i);
        const o = await svc.createOrder({ owner: SHOP, coin: "USDC", amount: usd("5").toString() });
        await svc.intend(o.id, d);
        send(d);
        expect((await svc.settle(o.id, d)).status, what).toBe("open");
        await store.cancel(o.id);
        clock += 3600_001; // stay under the hourly limit
      }
    });

    it("a payment from another wallet goes to the oldest open order for that amount", async () => {
      const first = await make();
      clock += 10_000;
      const second = await make();
      const other = await make("7");
      clock += 10_000;
      inHistory(dg(5), usd("5"), clock, null);
      // the newer order asks first and still doesn't get it
      expect((await svc.settle(second.id)).status).toBe("open");
      expect((await svc.settle(other.id)).status).toBe("open");
      const paid = await svc.settle(first.id);
      expect([paid.status, paid.payDigest, paid.payer]).toEqual(["paid", dg(5), null]);
      // a second payment then pays the second order, and one payment is never used twice
      expect((await svc.settle(second.id)).status).toBe("open");
      inHistory(dg(6), usd("5"), clock + 1000);
      expect((await svc.settle(second.id)).payDigest).toBe(dg(6));
    });

    it("an old payment of the same amount doesn't pay a new order", async () => {
      inHistory(dg(5), usd("5"), T0 - 3600_000);
      const o = await make();
      expect((await svc.settle(o.id)).status).toBe("open");
    });

    it("stops being payable when cancelled or expired, and a paid order can't be cancelled", async () => {
      const a = await make();
      expect((await svc.cancel(a.id)).status).toBe("cancelled");
      await refuses(svc.intend(a.id, dg(1)), "not_allowed");
      const b = await make();
      await svc.intend(b.id, dg(2));
      pay(dg(2), usd("5"));
      expect((await svc.cancel(b.id)).status).toBe("paid"); // paid a moment before the cancel
      const c = await make();
      clock += shop.ORDER_OPEN_MS + 1;
      await refuses(svc.intend(c.id, dg(3)), "not_allowed");
      expect(shop.orderPayable(await svc.order(c.id), clock)).toBe(false);
    });
  });

  describe("refunds and sales", () => {
    async function paidOrder(amount = "5", digest = dg(1)) {
      const o = await svc.createOrder({ owner: SHOP, coin: "USDC", amount: usd(amount).toString() });
      await svc.intend(o.id, digest);
      pay(digest, usd(amount));
      return svc.settle(o.id, digest);
    }

    it("a refund is the shop sending the money back to whoever paid", async () => {
      const o = await paidOrder();
      clock += 5000;
      await refuses(svc.refund(o.id, dg(9)), "not_yet");
      pay(dg(9), usd("5"), SHOP, ADA);
      const back = await svc.refund(o.id, dg(9));
      expect([back.status, back.refundAmount, back.refundDigest]).toEqual(["refunded", usd("5"), dg(9)]);
      expect(await svc.refund(o.id, dg(9))).toEqual(back);
    });

    it("part of the money back still counts, more than was paid doesn't", async () => {
      const o = await paidOrder();
      pay(dg(9), usd("5.01"), SHOP, ADA);
      await refuses(svc.refund(o.id, dg(9)), "not_allowed");
      pay(dg(10), usd("2"), SHOP, ADA);
      expect((await svc.refund(o.id, dg(10))).refundAmount).toBe(usd("2"));
    });

    it("isn't a refund when someone else sent it, it went elsewhere, or it was counted before", async () => {
      const o = await paidOrder();
      pay(dg(9), usd("5"), EVE, ADA);
      await refuses(svc.refund(o.id, dg(9)), "not_allowed");
      pay(dg(10), usd("5"), SHOP, EVE);
      await refuses(svc.refund(o.id, dg(10)), "not_allowed");
      await refuses(svc.refund(o.id, dg(1)), "not_allowed"); // the payment itself
      const open = await svc.createOrder({ owner: SHOP, coin: "USDC", amount: usd("5").toString() });
      await refuses(svc.refund(open.id, dg(9)), "not_allowed");
      // one refund transaction can't close two orders
      const second = await paidOrder("5", dg(2));
      pay(dg(11), usd("5"), SHOP, ADA);
      await svc.refund(o.id, dg(11));
      await refuses(svc.refund(second.id, dg(11)), "not_allowed");
    });

    it("sales are read only by a device holding one of the shop's keys", async () => {
      await svc.saveShop(await doc());
      const a = await paidOrder("5", dg(1));
      clock += 1000;
      const b = await paidOrder("7", dg(2));
      await svc.createOrder({ owner: SHOP, coin: "USDC", amount: "1000000" }); // unpaid: not a sale
      expect((await svc.sales(SHOP, READER_KEY)).map((o) => o.id)).toEqual([b.id, a.id]);
      await refuses(svc.sales(SHOP, "x".repeat(64)), "bad_signature");
      await refuses(svc.sales(SHOP, ""), "bad_signature");
      await refuses(svc.sales(OTHER_SHOP, READER_KEY), "not_found");
    });
  });

  it("an order travels as JSON without its promise, and comes back whole", async () => {
    const o = order({ intentDigest: dg(1), refundAmount: usd("1") });
    const wire = shop.orderToWire(o);
    expect("intentDigest" in wire).toBe(false);
    expect(shop.orderFromWire(JSON.parse(JSON.stringify(wire)))).toEqual({ ...o, intentDigest: null });
    expect(shop.shopFromWire(JSON.parse(JSON.stringify(shop.shopToWire(aShop()))))).toEqual(aShop());
  });

  it("suggests a link from a name", () => {
    expect(shop.suggestHandle("Ada's Fashion & Co.")).toBe("adas-fashion-co");
    expect(shop.suggestHandle("  Café  Zoë ")).toBe("cafe-zoe");
    expect(shop.HandleSchema.safeParse(shop.suggestHandle("Ada's Fashion")).success).toBe(true);
  });
});
