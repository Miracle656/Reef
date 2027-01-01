/**
 * SERVER-ONLY. What "Add money" keeps: two Postgres tables, plain SQL, on the
 * same `SqlQuery` the cash-out store uses.
 *
 * `OnrampCustomer` is one row per wallet: the provider's reference for the
 * person and whether their identity check has passed. NO personal details are
 * kept: no name, email, phone or NIN. `OnrampOrder` is one row per order.
 *
 * Both are also declared in `services/indexer/prisma/schema.prisma` so
 * `prisma db push` keeps them.
 */
import type { SqlQuery } from "../cashout/store";
import type { OnrampStatus } from "./index";

export interface OnrampCustomerRow {
  owner: string;
  network: string;
  /** the provider's reference for this person; usually the wallet address. Several wallets can have the same one. */
  customerRef: string;
  verified: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OnrampOrderRow {
  /** chosen by the client (uuid) */
  id: string;
  owner: string;
  network: string;
  customerRef: string;
  linqOrderId: string;
  /** dollars to arrive, in USDC base units */
  amountStable: bigint;
  amountNgn: string;
  feeNgn: string;
  rate: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  status: OnrampStatus;
  linqStatus: string;
  createdAtMs: number;
  expiresAtMs: number;
  updatedAtMs: number;
  refreshedAtMs: number;
}

export type OnrampOrderPatch = Partial<Pick<OnrampOrderRow, "status" | "linqStatus" | "updatedAtMs" | "refreshedAtMs">>;

export interface OnrampStore {
  /** Create the tables if they aren't there. Safe to call on every cold start. */
  init(): Promise<void>;
  getCustomer(owner: string): Promise<OnrampCustomerRow | null>;
  /**
   * Insert or replace the wallet's row, and say whether that was done. Two things stand in the way:
   * - the row that is there is confirmed and this one isn't: an answer that took longer is no reason to take that away
   * - `most` other wallets or more use this customer already
   */
  putCustomer(row: OnrampCustomerRow, most?: number): Promise<boolean>;
  /** Insert unless an order with this id (or Linq id) exists. Returns whether it inserted. */
  insertOrder(row: OnrampOrderRow): Promise<boolean>;
  getOrder(id: string): Promise<OnrampOrderRow | null>;
  listOrders(owner: string, limit: number): Promise<OnrampOrderRow[]>;
  countOrdersSince(owner: string, sinceMs: number): Promise<number>;
  updateOrder(id: string, patch: OnrampOrderPatch): Promise<void>;
}

const CUSTOMER = '"OnrampCustomer"';
const ORDER = '"OnrampOrder"';

export const ONRAMP_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS ${CUSTOMER} (
    "owner" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "customerRef" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL,
    "createdAtMs" BIGINT NOT NULL,
    "updatedAtMs" BIGINT NOT NULL,
    CONSTRAINT "OnrampCustomer_pkey" PRIMARY KEY ("owner")
)`,
  `CREATE TABLE IF NOT EXISTS ${ORDER} (
    "id" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "customerRef" TEXT NOT NULL,
    "linqOrderId" TEXT NOT NULL,
    "amountStable" BIGINT NOT NULL,
    "amountNgn" TEXT NOT NULL,
    "feeNgn" TEXT NOT NULL,
    "rate" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "linqStatus" TEXT NOT NULL,
    "createdAtMs" BIGINT NOT NULL,
    "expiresAtMs" BIGINT NOT NULL,
    "updatedAtMs" BIGINT NOT NULL,
    "refreshedAtMs" BIGINT NOT NULL,
    CONSTRAINT "OnrampOrder_pkey" PRIMARY KEY ("id")
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "OnrampOrder_linqOrderId_key" ON ${ORDER}("linqOrderId")`,
  `CREATE INDEX IF NOT EXISTS "OnrampOrder_owner_createdAtMs_idx" ON ${ORDER}("owner", "createdAtMs")`,
];

const ORDER_COLUMNS = [
  "id",
  "owner",
  "network",
  "customerRef",
  "linqOrderId",
  "amountStable",
  "amountNgn",
  "feeNgn",
  "rate",
  "bankName",
  "accountNumber",
  "accountName",
  "status",
  "linqStatus",
  "createdAtMs",
  "expiresAtMs",
  "updatedAtMs",
  "refreshedAtMs",
] as const satisfies readonly (keyof OnrampOrderRow)[];
const SELECT_ORDER = `SELECT ${ORDER_COLUMNS.map((c) => `"${c}"`).join(", ")} FROM ${ORDER}`;
const PATCHABLE = new Set<string>(["status", "linqStatus", "updatedAtMs", "refreshedAtMs"] satisfies (keyof OnrampOrderPatch)[]);

// BIGINT travels as text both ways (see the cash-out store).
const toDb = (v: unknown): unknown => (typeof v === "bigint" || typeof v === "number" ? v.toString() : v);
const num = (v: unknown): number => Number(String(v));

function orderFromDb(r: Record<string, unknown>): OnrampOrderRow {
  return {
    id: String(r.id),
    owner: String(r.owner),
    network: String(r.network),
    customerRef: String(r.customerRef),
    linqOrderId: String(r.linqOrderId),
    amountStable: BigInt(String(r.amountStable)),
    amountNgn: String(r.amountNgn),
    feeNgn: String(r.feeNgn),
    rate: String(r.rate),
    bankName: String(r.bankName),
    accountNumber: String(r.accountNumber),
    accountName: String(r.accountName),
    status: String(r.status) as OnrampStatus,
    linqStatus: String(r.linqStatus),
    createdAtMs: num(r.createdAtMs),
    expiresAtMs: num(r.expiresAtMs),
    updatedAtMs: num(r.updatedAtMs),
    refreshedAtMs: num(r.refreshedAtMs),
  };
}

export function createSqlOnrampStore(query: SqlQuery): OnrampStore {
  let ready: Promise<void> | null = null;
  return {
    init() {
      ready ??= (async () => {
        for (const statement of ONRAMP_DDL) await query(statement, []);
      })().catch((e) => {
        ready = null;
        throw e;
      });
      return ready;
    },
    async getCustomer(owner) {
      const rows = await query(`SELECT "owner", "network", "customerRef", "verified", "createdAtMs", "updatedAtMs" FROM ${CUSTOMER} WHERE "owner" = $1`, [owner]);
      const r = rows[0];
      if (!r) return null;
      return { owner: String(r.owner), network: String(r.network), customerRef: String(r.customerRef), verified: r.verified === true || r.verified === "t" || r.verified === "true", createdAtMs: num(r.createdAtMs), updatedAtMs: num(r.updatedAtMs) };
    },
    async putCustomer(row, most) {
      // Counted and written in one statement, so that many asking together, of several servers, can't all find room
      // first and write after. (Two in the very same blink still can.)
      const rows = await query(
        `INSERT INTO ${CUSTOMER} ("owner", "network", "customerRef", "verified", "createdAtMs", "updatedAtMs")
         SELECT $1::text, $2::text, $3::text, $4::boolean, $5::bigint, $6::bigint
         WHERE $7::bigint IS NULL OR (SELECT COUNT(*) FROM ${CUSTOMER} WHERE "customerRef" = $3::text AND "owner" <> $1::text) < $7::bigint
         ON CONFLICT ("owner") DO UPDATE SET "customerRef" = EXCLUDED."customerRef", "verified" = EXCLUDED."verified", "updatedAtMs" = EXCLUDED."updatedAtMs"
         WHERE EXCLUDED."verified" OR NOT ${CUSTOMER}."verified"
         RETURNING "owner"`,
        [row.owner, row.network, row.customerRef, row.verified, String(row.createdAtMs), String(row.updatedAtMs), most === undefined ? null : String(most)],
      );
      return rows.length === 1;
    },
    async insertOrder(row) {
      const rows = await query(
        `INSERT INTO ${ORDER} (${ORDER_COLUMNS.map((c) => `"${c}"`).join(", ")}) VALUES (${ORDER_COLUMNS.map((_, i) => `$${i + 1}`).join(", ")}) ON CONFLICT DO NOTHING RETURNING "id"`,
        ORDER_COLUMNS.map((c) => toDb(row[c])),
      );
      return rows.length === 1;
    },
    async getOrder(id) {
      const rows = await query(`${SELECT_ORDER} WHERE "id" = $1`, [id]);
      return rows[0] ? orderFromDb(rows[0]) : null;
    },
    async listOrders(owner, limit) {
      const rows = await query(`${SELECT_ORDER} WHERE "owner" = $1 ORDER BY "createdAtMs" DESC LIMIT $2`, [owner, String(limit)]);
      return rows.map(orderFromDb);
    },
    async countOrdersSince(owner, sinceMs) {
      const rows = await query(`SELECT COUNT(*) AS "n" FROM ${ORDER} WHERE "owner" = $1 AND "createdAtMs" >= $2`, [owner, String(sinceMs)]);
      return num(rows[0]?.n ?? 0);
    },
    async updateOrder(id, patch) {
      const entries = Object.entries(patch).filter(([k, v]) => PATCHABLE.has(k) && v !== undefined);
      if (entries.length === 0) return;
      await query(`UPDATE ${ORDER} SET ${entries.map(([k], i) => `"${k}" = $${i + 2}`).join(", ")} WHERE "id" = $1`, [id, ...entries.map(([, v]) => toDb(v))]);
    },
  };
}

/** In-memory store with the same behaviour, for tests and local rehearsal. */
export function createMemoryOnrampStore(): OnrampStore {
  const customers = new Map<string, OnrampCustomerRow>();
  const orders = new Map<string, OnrampOrderRow>();
  return {
    async init() {},
    async getCustomer(owner) {
      const r = customers.get(owner);
      return r ? { ...r } : null;
    },
    async putCustomer(row, most) {
      const had = customers.get(row.owner);
      if (had?.verified && !row.verified) return false;
      if (most !== undefined && [...customers.values()].filter((r) => r.customerRef === row.customerRef && r.owner !== row.owner).length >= most) return false;
      customers.set(row.owner, { ...row, createdAtMs: had?.createdAtMs ?? row.createdAtMs });
      return true;
    },
    async insertOrder(row) {
      if (orders.has(row.id) || [...orders.values()].some((r) => r.linqOrderId === row.linqOrderId)) return false;
      orders.set(row.id, { ...row });
      return true;
    },
    async getOrder(id) {
      const r = orders.get(id);
      return r ? { ...r } : null;
    },
    async listOrders(owner, limit) {
      return [...orders.values()]
        .filter((r) => r.owner === owner)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, limit)
        .map((r) => ({ ...r }));
    },
    async countOrdersSince(owner, sinceMs) {
      return [...orders.values()].filter((r) => r.owner === owner && r.createdAtMs >= sinceMs).length;
    },
    async updateOrder(id, patch) {
      const r = orders.get(id);
      if (!r) return;
      for (const [k, v] of Object.entries(patch)) if (PATCHABLE.has(k) && v !== undefined) (r as unknown as Record<string, unknown>)[k] = v;
    },
  };
}
