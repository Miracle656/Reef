/**
 * SERVER-ONLY. Who joined through which invite: one Postgres table, one row per
 * new wallet, written once and never changed. A row holds a fingerprint of the
 * new wallet, the invite's code, and when. There is no address in it, and
 * nothing in it says whose invite it was. (Addresses are public, so somebody
 * holding the table could still ask "is this one in it?". It keeps a list of
 * addresses out of ReeF's hands; it doesn't make the rows secret.)
 *
 * The table is also in `services/indexer/prisma/schema.prisma` (`InviteJoin`)
 * so `prisma db push` keeps it.
 */
import type { SqlQuery } from "../cashout/store";

export interface InviteJoinRow {
  /** a fingerprint of the new wallet's address: `invite.joinedWallet` */
  wallet: string;
  code: string;
  createdAtMs: number;
}

export interface InviteStore {
  /** Create the table if it isn't there. Safe to call on every cold start. */
  init(): Promise<void>;
  /** Count a wallet for an invite, unless it was counted already. The first one stays. */
  add(row: InviteJoinRow): Promise<void>;
  countFor(code: string): Promise<number>;
  /** The invites these wallets came with, by wallet. Those that came with none are left out. */
  joinsOf(wallets: readonly string[]): Promise<Map<string, InviteJoinRow>>;
  /** how many joined at or after `sinceMs`, through any invite */
  countSince(sinceMs: number): Promise<number>;
}

const TABLE = '"InviteJoin"';

export const INVITE_JOIN_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS ${TABLE} (
    "wallet" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdAtMs" BIGINT NOT NULL,
    CONSTRAINT "InviteJoin_pkey" PRIMARY KEY ("wallet")
)`,
  `CREATE INDEX IF NOT EXISTS "InviteJoin_code_idx" ON ${TABLE}("code")`,
  `CREATE INDEX IF NOT EXISTS "InviteJoin_createdAtMs_idx" ON ${TABLE}("createdAtMs")`,
];

const count = (rows: Record<string, unknown>[]): number => Number(String(rows[0]?.n ?? 0));

export function createSqlInviteStore(query: SqlQuery): InviteStore {
  return {
    async init() {
      for (const ddl of INVITE_JOIN_DDL) await query(ddl, []);
    },
    async add(row) {
      await query(`INSERT INTO ${TABLE} ("wallet", "code", "createdAtMs") VALUES ($1, $2, $3) ON CONFLICT ("wallet") DO NOTHING`, [row.wallet, row.code, String(row.createdAtMs)]);
    },
    async countFor(code) {
      return count(await query(`SELECT COUNT(*) AS "n" FROM ${TABLE} WHERE "code" = $1`, [code]));
    },
    async joinsOf(wallets) {
      if (wallets.length === 0) return new Map();
      const rows = await query(`SELECT * FROM ${TABLE} WHERE "wallet" IN (${wallets.map((_, i) => `$${i + 1}`).join(", ")})`, [...wallets]);
      return new Map(rows.map((r) => [String(r.wallet), { wallet: String(r.wallet), code: String(r.code), createdAtMs: Number(String(r.createdAtMs)) }]));
    },
    async countSince(sinceMs) {
      return count(await query(`SELECT COUNT(*) AS "n" FROM ${TABLE} WHERE "createdAtMs" >= $1`, [String(sinceMs)]));
    },
  };
}

/** The same behaviour in memory: tests, and local runs without a database. */
export function createMemoryInviteStore(): InviteStore {
  const rows = new Map<string, InviteJoinRow>();
  const matching = (is: (row: InviteJoinRow) => boolean) => [...rows.values()].filter(is).length;
  return {
    async init() {},
    async add(row) {
      if (!rows.has(row.wallet)) rows.set(row.wallet, { ...row });
    },
    async countFor(code) {
      return matching((r) => r.code === code);
    },
    async joinsOf(wallets) {
      return new Map([...rows].filter(([wallet]) => wallets.includes(wallet)).map(([wallet, row]) => [wallet, { ...row }]));
    },
    async countSince(sinceMs) {
      return matching((r) => r.createdAtMs >= sinceMs);
    },
  };
}
