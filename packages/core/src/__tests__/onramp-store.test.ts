import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createMemoryOnrampStore, createSqlOnrampStore, type OnrampOrderRow, type OnrampStore } from "../server";

const OWNER = "0x" + "a".repeat(64);
const OTHER = "0x" + "b".repeat(64);

let n = 0;
function row(over: Partial<OnrampOrderRow> = {}): OnrampOrderRow {
  n++;
  return {
    id: `00000000-0000-4000-8000-${n.toString().padStart(12, "0")}`,
    owner: OWNER,
    network: "mainnet",
    customerRef: OWNER,
    linqOrderId: `linq-${n}`,
    amountStable: 10_000_000n,
    amountNgn: "15600.00",
    feeNgn: "100.00",
    rate: "1550",
    bankName: "Test Bank",
    accountNumber: "0123456789",
    accountName: "COLLECT'IONS \"Q\"; DROP TABLE", // hostile text must round-trip as data
    status: "awaiting_payment",
    linqStatus: "pending",
    createdAtMs: 1_800_000_000_000 + n,
    expiresAtMs: 1_800_001_800_000 + n,
    updatedAtMs: 1_800_000_000_000 + n,
    refreshedAtMs: 1_800_000_000_000 + n,
    ...over,
  };
}

/** The same behaviour is required of the real SQL store and the in-memory one. */
function suite(name: string, make: () => Promise<OnrampStore>) {
  describe(name, () => {
    let store: OnrampStore;
    beforeAll(async () => {
      store = await make();
      await store.init();
      await store.init(); // again, without harm
    }, 60_000);

    it("keeps one row per wallet, replaced on a second write", async () => {
      expect(await store.getCustomer(OWNER)).toBeNull();
      const c = { owner: OWNER, network: "mainnet", customerRef: OWNER, verified: false, createdAtMs: 1, updatedAtMs: 1 };
      await store.putCustomer(c);
      expect(await store.getCustomer(OWNER)).toEqual(c);
      await store.putCustomer({ ...c, verified: true, updatedAtMs: 2 });
      expect(await store.getCustomer(OWNER)).toMatchObject({ verified: true, updatedAtMs: 2 });
      expect(await store.getCustomer(OTHER)).toBeNull();
    });

    it("keeps a confirmed row when an unconfirmed one comes after it, and says so", async () => {
      const c = { owner: `0x${"e".repeat(64)}`, network: "mainnet", customerRef: "first", verified: false, createdAtMs: 1, updatedAtMs: 1 };
      expect(await store.putCustomer(c)).toBe(true);
      expect(await store.putCustomer({ ...c, customerRef: "second", updatedAtMs: 2 })).toBe(true);
      expect(await store.putCustomer({ ...c, customerRef: "second", verified: true, updatedAtMs: 3 })).toBe(true);
      expect(await store.putCustomer({ ...c, customerRef: "third", updatedAtMs: 4 })).toBe(false);
      expect(await store.getCustomer(c.owner)).toEqual({ ...c, customerRef: "second", verified: true, updatedAtMs: 3 });
      expect(await store.putCustomer({ ...c, customerRef: "third", verified: true, updatedAtMs: 5 })).toBe(true);
      expect(await store.getCustomer(c.owner)).toMatchObject({ customerRef: "third", verified: true });
    });

    it("lets so many wallets use one customer, and no more, asked all at once", async () => {
      const wallet = (i: number) => `0x${(i + 16).toString(16).repeat(32)}`;
      const row = (i: number, customerRef = "shared-1") => ({ owner: wallet(i), network: "mainnet", customerRef, verified: true, createdAtMs: 1, updatedAtMs: 1 });
      const put = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => store.putCustomer(row(i), 3)));
      expect(put.filter(Boolean)).toHaveLength(3);
      const kept = (await Promise.all([0, 1, 2, 3, 4, 5].map((i) => store.getCustomer(wallet(i))))).map(Boolean);
      expect(kept).toEqual(put);
      // one that has it already doesn't stand in its own way, and another customer has its own count
      expect(await store.putCustomer({ ...row(put.indexOf(true)), updatedAtMs: 2 }, 3)).toBe(true);
      expect(await store.putCustomer(row(put.indexOf(false)), 3)).toBe(false);
      expect(await store.putCustomer(row(put.indexOf(false), "shared-"), 3)).toBe(true);
      // and with no number there is no limit
      expect(await store.putCustomer(row(6))).toBe(true);
    });

    it("stores an order and reads back exactly what was stored", async () => {
      const r = row();
      expect(await store.insertOrder(r)).toBe(true);
      expect(await store.getOrder(r.id)).toEqual(r);
      expect(await store.getOrder("00000000-0000-4000-8000-999999999999")).toBeNull();
    });

    it("refuses a second order with the same id or the same provider id", async () => {
      const r = row();
      expect(await store.insertOrder(r)).toBe(true);
      expect(await store.insertOrder({ ...row(), id: r.id })).toBe(false);
      expect(await store.insertOrder({ ...row(), linqOrderId: r.linqOrderId })).toBe(false);
      expect(await store.getOrder(r.id)).toEqual(r);
    });

    it("lists a wallet's own orders, newest first, and counts recent ones", async () => {
      const a = row({ owner: OTHER, createdAtMs: 5_000 });
      const b = row({ owner: OTHER, createdAtMs: 9_000 });
      await store.insertOrder(a);
      await store.insertOrder(b);
      expect((await store.listOrders(OTHER, 10)).map((o) => o.id)).toEqual([b.id, a.id]);
      expect(await store.listOrders(OTHER, 1)).toHaveLength(1);
      expect(await store.countOrdersSince(OTHER, 6_000)).toBe(1);
      expect(await store.countOrdersSince(OTHER, 0)).toBe(2);
    });

    it("changes only the fields it is given", async () => {
      const r = row();
      await store.insertOrder(r);
      await store.updateOrder(r.id, { status: "delivered", linqStatus: "completed", updatedAtMs: 77 });
      expect(await store.getOrder(r.id)).toEqual({ ...r, status: "delivered", linqStatus: "completed", updatedAtMs: 77 });
    });
  });
}

suite("memory store", async () => createMemoryOnrampStore());

suite("SQL store on real Postgres (PGlite)", async () => {
  const db = new PGlite();
  return createSqlOnrampStore(async (text, params) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[]);
});
