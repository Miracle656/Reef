/**
 * SERVER-ONLY. Where shops and their orders are kept: two Postgres tables,
 * plain SQL, the same shape as the cash-out and review stores (a `SqlQuery`
 * function, so the SQL runs on Neon in production and on an in-process
 * Postgres in tests). Both tables are also in
 * `services/indexer/prisma/schema.prisma` (`Shop`, `ShopOrder`) so
 * `prisma db push` keeps them.
 *
 * The unique indexes are part of the rules, not only speed: one payment
 * settles one order because `payDigest` is unique, and a payer's promised
 * transaction belongs to one order because `intentDigest` is.
 */
import type { SqlQuery } from "../cashout/store";
import type { OrderLine, OrderStatus, Shop, ShopItem, ShopOrder } from "./index";

export interface ShopStore {
  /** Create the tables if they aren't there. Safe to call on every cold start. */
  init(): Promise<void>;
  getShop(owner: string): Promise<Shop | null>;
  getShopByHandle(handle: string): Promise<Shop | null>;
  /** Insert or replace this owner's shop. False when another owner has the handle. */
  putShop(shop: Shop): Promise<boolean>;

  insertOrder(order: ShopOrder): Promise<void>;
  getOrder(id: string): Promise<ShopOrder | null>;
  /** how many orders were made for `owner` at or after `sinceMs` */
  countOrdersSince(owner: string, sinceMs: number): Promise<number>;
  /** Open orders for this owner, coin and amount, oldest first. */
  openMatching(owner: string, coin: string, amount: bigint): Promise<ShopOrder[]>;
  /** Note the transaction a payer is about to send. False when another order holds that digest, or the order isn't open. */
  setIntent(id: string, digest: string): Promise<boolean>;
  /** The order that holds this digest as its intent, if any. */
  intentHolder(digest: string): Promise<string | null>;
  /** Whether this transaction already paid or refunded some order. */
  digestUsed(digest: string): Promise<boolean>;
  /** Open -> paid. False when it wasn't open, or the payment already settled another order. */
  markPaid(id: string, paid: { payer: string | null; payDigest: string; paidAtMs: number }): Promise<boolean>;
  /** Paid -> refunded. False when it wasn't paid, or that transaction was already counted. */
  markRefunded(id: string, refund: { refundDigest: string; refundAmount: bigint; refundedAtMs: number }): Promise<boolean>;
  /** Open -> cancelled. False when it wasn't open. */
  cancel(id: string): Promise<boolean>;
  /** Paid and refunded orders, newest payment first. */
  listSales(owner: string, limit: number): Promise<ShopOrder[]>;
}

const SHOP = '"Shop"';
const ORDER = '"ShopOrder"';

export const SHOP_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS ${SHOP} (
    "owner" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL,
    "coin" TEXT NOT NULL,
    "items" TEXT NOT NULL,
    "readers" TEXT NOT NULL,
    "createdAtMs" BIGINT NOT NULL,
    "updatedAtMs" BIGINT NOT NULL,
    CONSTRAINT "Shop_pkey" PRIMARY KEY ("owner")
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Shop_handle_key" ON ${SHOP}("handle")`,
  `CREATE TABLE IF NOT EXISTS ${ORDER} (
    "id" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "coin" TEXT NOT NULL,
    "coinType" TEXT NOT NULL,
    "decimals" INTEGER NOT NULL,
    "amount" BIGINT NOT NULL,
    "note" TEXT,
    "lines" TEXT NOT NULL,
    "shopName" TEXT,
    "status" TEXT NOT NULL,
    "intentDigest" TEXT,
    "payer" TEXT,
    "payDigest" TEXT,
    "paidAtMs" BIGINT,
    "refundDigest" TEXT,
    "refundAmount" BIGINT,
    "refundedAtMs" BIGINT,
    "createdAtMs" BIGINT NOT NULL,
    "expiresAtMs" BIGINT NOT NULL,
    CONSTRAINT "ShopOrder_pkey" PRIMARY KEY ("id")
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "ShopOrder_intentDigest_key" ON ${ORDER}("intentDigest")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "ShopOrder_payDigest_key" ON ${ORDER}("payDigest")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "ShopOrder_refundDigest_key" ON ${ORDER}("refundDigest")`,
  `CREATE INDEX IF NOT EXISTS "ShopOrder_owner_createdAtMs_idx" ON ${ORDER}("owner", "createdAtMs")`,
  `CREATE INDEX IF NOT EXISTS "ShopOrder_owner_paidAtMs_idx" ON ${ORDER}("owner", "paidAtMs")`,
];

const num = (v: unknown): number => Number(String(v ?? 0));
const numOrNull = (v: unknown): number | null => (v == null ? null : num(v));
const big = (v: unknown): bigint => BigInt(String(v));
const bigOrNull = (v: unknown): bigint | null => (v == null ? null : big(v));
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v));

const itemsToDb = (items: ShopItem[]) => JSON.stringify(items.map((i) => [i.id, i.name, i.price.toString()]));
const itemsFromDb = (text: unknown): ShopItem[] => (JSON.parse(String(text)) as [string, string, string][]).map(([id, name, price]) => ({ id, name, price: BigInt(price) }));
const linesToDb = (lines: OrderLine[]) => JSON.stringify(lines.map((l) => [l.name, l.price.toString(), l.qty]));
const linesFromDb = (text: unknown): OrderLine[] => (JSON.parse(String(text)) as [string, string, number][]).map(([name, price, qty]) => ({ name, price: BigInt(price), qty }));

const shopFromDb = (r: Record<string, unknown>): Shop => ({
  owner: String(r.owner),
  handle: String(r.handle),
  name: String(r.name),
  about: String(r.about),
  coin: String(r.coin),
  items: itemsFromDb(r.items),
  readers: JSON.parse(String(r.readers)) as string[],
  createdAtMs: num(r.createdAtMs),
  updatedAtMs: num(r.updatedAtMs),
});

const orderFromDb = (r: Record<string, unknown>): ShopOrder => ({
  id: String(r.id),
  owner: String(r.owner),
  network: String(r.network),
  coin: String(r.coin),
  coinType: String(r.coinType),
  decimals: num(r.decimals),
  amount: big(r.amount),
  note: strOrNull(r.note),
  lines: linesFromDb(r.lines),
  shopName: strOrNull(r.shopName),
  status: String(r.status) as OrderStatus,
  intentDigest: strOrNull(r.intentDigest),
  payer: strOrNull(r.payer),
  payDigest: strOrNull(r.payDigest),
  paidAtMs: numOrNull(r.paidAtMs),
  refundDigest: strOrNull(r.refundDigest),
  refundAmount: bigOrNull(r.refundAmount),
  refundedAtMs: numOrNull(r.refundedAtMs),
  createdAtMs: num(r.createdAtMs),
  expiresAtMs: num(r.expiresAtMs),
});

/** Postgres says 23505 when a unique index refuses a row. */
const isUnique = (e: unknown) => (e as { code?: string } | null)?.code === "23505" || /duplicate key|unique constraint/i.test(e instanceof Error ? e.message : String(e));

export function createSqlShopStore(query: SqlQuery): ShopStore {
  let ready: Promise<void> | null = null;
  const refusedIfUnique = async (run: () => Promise<Record<string, unknown>[]>): Promise<boolean> => {
    try {
      return (await run()).length > 0;
    } catch (e) {
      if (isUnique(e)) return false;
      throw e;
    }
  };
  return {
    init() {
      // One attempt at a time; a failed attempt can be retried on the next call.
      ready ??= (async () => {
        for (const ddl of SHOP_DDL) await query(ddl, []);
      })().catch((e) => {
        ready = null;
        throw e;
      });
      return ready;
    },
    async getShop(owner) {
      const rows = await query(`SELECT * FROM ${SHOP} WHERE "owner" = $1`, [owner]);
      return rows[0] ? shopFromDb(rows[0]) : null;
    },
    async getShopByHandle(handle) {
      const rows = await query(`SELECT * FROM ${SHOP} WHERE "handle" = $1`, [handle]);
      return rows[0] ? shopFromDb(rows[0]) : null;
    },
    putShop(s) {
      return refusedIfUnique(() =>
        query(
          `INSERT INTO ${SHOP} ("owner", "handle", "name", "about", "coin", "items", "readers", "createdAtMs", "updatedAtMs") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT ("owner") DO UPDATE SET "handle" = EXCLUDED."handle", "name" = EXCLUDED."name", "about" = EXCLUDED."about", "coin" = EXCLUDED."coin", "items" = EXCLUDED."items", "readers" = EXCLUDED."readers", "updatedAtMs" = EXCLUDED."updatedAtMs"
           RETURNING "owner"`,
          [s.owner, s.handle, s.name, s.about, s.coin, itemsToDb(s.items), JSON.stringify(s.readers), String(s.createdAtMs), String(s.updatedAtMs)],
        ),
      );
    },
    async insertOrder(o) {
      await query(
        `INSERT INTO ${ORDER} ("id", "owner", "network", "coin", "coinType", "decimals", "amount", "note", "lines", "shopName", "status", "createdAtMs", "expiresAtMs") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [o.id, o.owner, o.network, o.coin, o.coinType, o.decimals, o.amount.toString(), o.note, linesToDb(o.lines), o.shopName, o.status, String(o.createdAtMs), String(o.expiresAtMs)],
      );
    },
    async getOrder(id) {
      const rows = await query(`SELECT * FROM ${ORDER} WHERE "id" = $1`, [id]);
      return rows[0] ? orderFromDb(rows[0]) : null;
    },
    async countOrdersSince(owner, sinceMs) {
      const rows = await query(`SELECT COUNT(*) AS "n" FROM ${ORDER} WHERE "owner" = $1 AND "createdAtMs" >= $2`, [owner, String(sinceMs)]);
      return num(rows[0]?.n);
    },
    async openMatching(owner, coin, amount) {
      const rows = await query(`SELECT * FROM ${ORDER} WHERE "owner" = $1 AND "coin" = $2 AND "amount" = $3 AND "status" = 'open' ORDER BY "createdAtMs" ASC, "id" ASC LIMIT 50`, [owner, coin, amount.toString()]);
      return rows.map(orderFromDb);
    },
    setIntent(id, digest) {
      return refusedIfUnique(() => query(`UPDATE ${ORDER} SET "intentDigest" = $2 WHERE "id" = $1 AND "status" = 'open' RETURNING "id"`, [id, digest]));
    },
    async intentHolder(digest) {
      const rows = await query(`SELECT "id" FROM ${ORDER} WHERE "intentDigest" = $1`, [digest]);
      return rows[0] ? String(rows[0].id) : null;
    },
    async digestUsed(digest) {
      const rows = await query(`SELECT 1 AS "x" FROM ${ORDER} WHERE "payDigest" = $1 OR "refundDigest" = $1 LIMIT 1`, [digest]);
      return rows.length > 0;
    },
    markPaid(id, p) {
      return refusedIfUnique(() =>
        query(`UPDATE ${ORDER} SET "status" = 'paid', "payer" = $2, "payDigest" = $3, "paidAtMs" = $4 WHERE "id" = $1 AND "status" = 'open' RETURNING "id"`, [id, p.payer, p.payDigest, String(p.paidAtMs)]),
      );
    },
    markRefunded(id, r) {
      return refusedIfUnique(() =>
        query(`UPDATE ${ORDER} SET "status" = 'refunded', "refundDigest" = $2, "refundAmount" = $3, "refundedAtMs" = $4 WHERE "id" = $1 AND "status" = 'paid' RETURNING "id"`, [
          id,
          r.refundDigest,
          r.refundAmount.toString(),
          String(r.refundedAtMs),
        ]),
      );
    },
    async cancel(id) {
      return (await query(`UPDATE ${ORDER} SET "status" = 'cancelled' WHERE "id" = $1 AND "status" = 'open' RETURNING "id"`, [id])).length > 0;
    },
    async listSales(owner, limit) {
      const rows = await query(`SELECT * FROM ${ORDER} WHERE "owner" = $1 AND "status" IN ('paid', 'refunded') ORDER BY "paidAtMs" DESC, "id" ASC LIMIT $2`, [owner, limit]);
      return rows.map(orderFromDb);
    },
  };
}

/** The same behaviour in memory: tests, and local runs without a database. */
export function createMemoryShopStore(): ShopStore {
  const shops = new Map<string, Shop>();
  const orders = new Map<string, ShopOrder>();
  const all = () => [...orders.values()];
  return {
    async init() {},
    async getShop(owner) {
      return shops.get(owner) ?? null;
    },
    async getShopByHandle(handle) {
      return [...shops.values()].find((s) => s.handle === handle) ?? null;
    },
    async putShop(s) {
      if ([...shops.values()].some((o) => o.handle === s.handle && o.owner !== s.owner)) return false;
      shops.set(s.owner, { ...s, createdAtMs: shops.get(s.owner)?.createdAtMs ?? s.createdAtMs });
      return true;
    },
    async insertOrder(o) {
      if (orders.has(o.id)) throw new Error("duplicate key");
      orders.set(o.id, { ...o });
    },
    async getOrder(id) {
      const o = orders.get(id);
      return o ? { ...o } : null;
    },
    async countOrdersSince(owner, sinceMs) {
      return all().filter((o) => o.owner === owner && o.createdAtMs >= sinceMs).length;
    },
    async openMatching(owner, coin, amount) {
      return all()
        .filter((o) => o.owner === owner && o.coin === coin && o.amount === amount && o.status === "open")
        .sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id))
        .map((o) => ({ ...o }));
    },
    async setIntent(id, digest) {
      const o = orders.get(id);
      if (!o || o.status !== "open") return false;
      if (all().some((x) => x.intentDigest === digest && x.id !== id)) return false;
      o.intentDigest = digest;
      return true;
    },
    async intentHolder(digest) {
      return all().find((o) => o.intentDigest === digest)?.id ?? null;
    },
    async digestUsed(digest) {
      return all().some((o) => o.payDigest === digest || o.refundDigest === digest);
    },
    async markPaid(id, p) {
      const o = orders.get(id);
      if (!o || o.status !== "open" || all().some((x) => x.payDigest === p.payDigest)) return false;
      Object.assign(o, { status: "paid", ...p });
      return true;
    },
    async markRefunded(id, r) {
      const o = orders.get(id);
      if (!o || o.status !== "paid" || all().some((x) => x.refundDigest === r.refundDigest)) return false;
      Object.assign(o, { status: "refunded", ...r });
      return true;
    },
    async cancel(id) {
      const o = orders.get(id);
      if (!o || o.status !== "open") return false;
      o.status = "cancelled";
      return true;
    },
    async listSales(owner, limit) {
      return all()
        .filter((o) => o.owner === owner && (o.status === "paid" || o.status === "refunded"))
        .sort((a, b) => (b.paidAtMs ?? 0) - (a.paidAtMs ?? 0) || a.id.localeCompare(b.id))
        .slice(0, limit)
        .map((o) => ({ ...o }));
    },
  };
}
