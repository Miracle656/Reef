/**
 * SERVER-ONLY. Where app reviews are kept: one Postgres table, plain SQL, one
 * row per (app, wallet). Same shape as the cash-out store: it takes a
 * `SqlQuery` function so the SQL runs on Neon in production and on an
 * in-process Postgres in tests. The table is also in
 * `services/indexer/prisma/schema.prisma` (`AppReview`) so `prisma db push`
 * keeps it.
 */
import type { SqlQuery } from "../cashout/store";
import type { AppReview } from "./index";

export interface AppRatingSums {
  app: string;
  count: number;
  sum: number;
  usedCount: number;
}

export interface AppReviewStore {
  /** Create the table if it isn't there. Safe to call on every cold start. */
  init(): Promise<void>;
  get(app: string, owner: string): Promise<AppReview | null>;
  /** Insert, or replace this wallet's review of this app (keeping when it was first written). */
  upsert(row: AppReview): Promise<void>;
  remove(app: string, owner: string): Promise<void>;
  /** newest first */
  list(app: string, limit: number): Promise<AppReview[]>;
  /** one entry per app that has reviews, most reviewed first */
  sums(limit: number): Promise<AppRatingSums[]>;
  sumsFor(app: string): Promise<AppRatingSums>;
  /** how many reviews `owner` wrote or changed at or after `sinceMs` */
  countSince(owner: string, sinceMs: number): Promise<number>;
}

const TABLE = '"AppReview"';

export const APP_REVIEW_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS ${TABLE} (
    "app" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "used" BOOLEAN NOT NULL,
    "createdAtMs" BIGINT NOT NULL,
    "updatedAtMs" BIGINT NOT NULL,
    CONSTRAINT "AppReview_pkey" PRIMARY KEY ("app", "owner")
)`,
  `CREATE INDEX IF NOT EXISTS "AppReview_app_updatedAtMs_idx" ON ${TABLE}("app", "updatedAtMs")`,
  `CREATE INDEX IF NOT EXISTS "AppReview_owner_updatedAtMs_idx" ON ${TABLE}("owner", "updatedAtMs")`,
];

const num = (v: unknown): number => Number(String(v ?? 0));
const fromDb = (r: Record<string, unknown>): AppReview => ({
  app: String(r.app),
  owner: String(r.owner),
  rating: num(r.rating),
  text: String(r.text),
  used: r.used === true || r.used === "t" || r.used === "true",
  createdAtMs: num(r.createdAtMs),
  updatedAtMs: num(r.updatedAtMs),
});
const sumsFromDb = (r: Record<string, unknown>): AppRatingSums => ({ app: String(r.app), count: num(r.count), sum: num(r.sum), usedCount: num(r.usedCount) });

const SUMS = `SELECT "app", COUNT(*) AS "count", COALESCE(SUM("rating"), 0) AS "sum", COALESCE(SUM(CASE WHEN "used" THEN 1 ELSE 0 END), 0) AS "usedCount" FROM ${TABLE}`;

export function createSqlAppReviewStore(query: SqlQuery): AppReviewStore {
  return {
    async init() {
      for (const ddl of APP_REVIEW_DDL) await query(ddl, []);
    },
    async get(app, owner) {
      const rows = await query(`SELECT * FROM ${TABLE} WHERE "app" = $1 AND "owner" = $2`, [app, owner]);
      return rows[0] ? fromDb(rows[0]) : null;
    },
    async upsert(row) {
      await query(
        `INSERT INTO ${TABLE} ("app", "owner", "rating", "text", "used", "createdAtMs", "updatedAtMs") VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT ("app", "owner") DO UPDATE SET "rating" = EXCLUDED."rating", "text" = EXCLUDED."text", "used" = EXCLUDED."used", "updatedAtMs" = EXCLUDED."updatedAtMs"`,
        [row.app, row.owner, row.rating, row.text, row.used, String(row.createdAtMs), String(row.updatedAtMs)],
      );
    },
    async remove(app, owner) {
      await query(`DELETE FROM ${TABLE} WHERE "app" = $1 AND "owner" = $2`, [app, owner]);
    },
    async list(app, limit) {
      const rows = await query(`SELECT * FROM ${TABLE} WHERE "app" = $1 ORDER BY "updatedAtMs" DESC, "owner" ASC LIMIT $2`, [app, limit]);
      return rows.map(fromDb);
    },
    async sums(limit) {
      const rows = await query(`${SUMS} GROUP BY "app" ORDER BY COUNT(*) DESC, "app" ASC LIMIT $1`, [limit]);
      return rows.map(sumsFromDb);
    },
    async sumsFor(app) {
      const rows = await query(`${SUMS} WHERE "app" = $1 GROUP BY "app"`, [app]);
      return rows[0] ? sumsFromDb(rows[0]) : { app, count: 0, sum: 0, usedCount: 0 };
    },
    async countSince(owner, sinceMs) {
      const rows = await query(`SELECT COUNT(*) AS "n" FROM ${TABLE} WHERE "owner" = $1 AND "updatedAtMs" >= $2`, [owner, String(sinceMs)]);
      return num(rows[0]?.n);
    },
  };
}

/** The same behaviour in memory: tests, and local runs without a database. */
export function createMemoryAppReviewStore(): AppReviewStore {
  const rows = new Map<string, AppReview>();
  const key = (app: string, owner: string) => `${app}\n${owner}`;
  const sumsOf = (app: string): AppRatingSums => {
    const mine = [...rows.values()].filter((r) => r.app === app);
    return { app, count: mine.length, sum: mine.reduce((n, r) => n + r.rating, 0), usedCount: mine.filter((r) => r.used).length };
  };
  return {
    async init() {},
    async get(app, owner) {
      return rows.get(key(app, owner)) ?? null;
    },
    async upsert(row) {
      const old = rows.get(key(row.app, row.owner));
      rows.set(key(row.app, row.owner), { ...row, createdAtMs: old?.createdAtMs ?? row.createdAtMs });
    },
    async remove(app, owner) {
      rows.delete(key(app, owner));
    },
    async list(app, limit) {
      return [...rows.values()]
        .filter((r) => r.app === app)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.owner.localeCompare(b.owner))
        .slice(0, limit);
    },
    async sums(limit) {
      return [...new Set([...rows.values()].map((r) => r.app))]
        .map(sumsOf)
        .sort((a, b) => b.count - a.count || a.app.localeCompare(b.app))
        .slice(0, limit);
    },
    async sumsFor(app) {
      return sumsOf(app);
    },
    async countSince(owner, sinceMs) {
      return [...rows.values()].filter((r) => r.owner === owner && r.updatedAtMs >= sinceMs).length;
    },
  };
}
