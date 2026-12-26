/**
 * SERVER-ONLY. The short codes of claim links: one Postgres table, one row per
 * link, written once and never changed. A row holds the public half of a link
 * and its name and note locked with a key ReeF doesn't have, so reading the
 * whole table opens no link and shows no note. The table is also in
 * `services/indexer/prisma/schema.prisma` (`ClaimShort`) so `prisma db push`
 * keeps it.
 */
import type { SqlQuery } from "../cashout/store";

export interface ShortLinkRow {
  code: string;
  /** the public half, as in a long link */
  linkId: string;
  /** the name and note, locked; null when there are none */
  words: string | null;
  createdAtMs: number;
}

export interface ShortLinkStore {
  /** Create the table if it isn't there. Safe to call on every cold start. */
  init(): Promise<void>;
  get(code: string): Promise<ShortLinkRow | null>;
  /** Keep a row unless its code is taken, and return what is kept for the code. The first one stays. */
  add(row: ShortLinkRow): Promise<ShortLinkRow>;
}

const TABLE = '"ClaimShort"';

export const CLAIM_SHORT_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS ${TABLE} (
    "code" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "words" TEXT,
    "createdAtMs" BIGINT NOT NULL,
    CONSTRAINT "ClaimShort_pkey" PRIMARY KEY ("code")
)`,
];

const fromDb = (r: Record<string, unknown>): ShortLinkRow => ({
  code: String(r.code),
  linkId: String(r.linkId),
  words: r.words == null ? null : String(r.words),
  createdAtMs: Number(String(r.createdAtMs)),
});

export function createSqlShortLinkStore(query: SqlQuery): ShortLinkStore {
  const get = async (code: string) => {
    const rows = await query(`SELECT * FROM ${TABLE} WHERE "code" = $1`, [code]);
    return rows[0] ? fromDb(rows[0]) : null;
  };
  return {
    async init() {
      for (const ddl of CLAIM_SHORT_DDL) await query(ddl, []);
    },
    get,
    async add(row) {
      await query(`INSERT INTO ${TABLE} ("code", "linkId", "words", "createdAtMs") VALUES ($1, $2, $3, $4) ON CONFLICT ("code") DO NOTHING`, [row.code, row.linkId, row.words, String(row.createdAtMs)]);
      const kept = await get(row.code);
      if (!kept) throw new Error("The short link wasn't kept");
      return kept;
    },
  };
}

/** The same behaviour in memory: tests, and local runs without a database. */
export function createMemoryShortLinkStore(): ShortLinkStore {
  const rows = new Map<string, ShortLinkRow>();
  return {
    async init() {},
    async get(code) {
      return rows.get(code) ?? null;
    },
    async add(row) {
      const kept = rows.get(row.code) ?? { ...row };
      rows.set(row.code, kept);
      return kept;
    },
  };
}
