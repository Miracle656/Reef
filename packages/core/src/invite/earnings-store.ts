/**
 * SERVER-ONLY. What inviters earned and what they were paid: two Postgres tables.
 *
 *   SwapFee        a swap whose fee was read off the chain: the inviters' part of
 *                  it, and the invite it belongs to, or none. Written once and
 *                  never changed. The newest one says how far the chain was read.
 *   InvitePayout   a transfer out of the inviters' wallet, written down before it
 *                  is sent, so that nothing is ever paid twice.
 *
 * Neither holds an address. A digest leads to one, though, on the public chain:
 * whoever has these tables can find out who swapped, and who was paid.
 *
 * Both are also in `services/indexer/prisma/schema.prisma` so `prisma db push`
 * keeps them.
 */
import type { SqlQuery } from "../cashout/store";

export interface FeeRow {
  digest: string;
  /** the dollar's symbol */
  coin: string;
  /** the invite it was earned through; null: nobody's, so it is ReeF's */
  code: string | null;
  /** the inviters' part of the fee, in base units */
  share: bigint;
  checkpoint: number;
  atMs: number;
}

/** "sent": it may still arrive. "paid": it did. "void": it failed, or ran out, and never will. */
export type PayoutState = "sent" | "paid" | "void";

export interface PayoutRow {
  /** `<code>:<coin>:<how many came before it>`, so the same money can't be paid out by two requests at once */
  id: string;
  code: string;
  coin: string;
  amount: bigint;
  digest: string;
  /** what was signed, to send the very same thing again; emptied once it is settled */
  signed: string;
  state: PayoutState;
  createdAtMs: number;
}

/** By coin symbol, in base units. */
export type Amounts = Record<string, bigint>;

export interface EarningsStore {
  /** Create the tables if they aren't there. Safe to call on every cold start. */
  init(): Promise<void>;
  /** Write down fees, oldest first and all together. One that is there already stays as it is. */
  addFees(rows: readonly FeeRow[]): Promise<void>;
  /** The newest checkpoint a fee was written down from; null before the first. */
  readTo(): Promise<number | null>;
  /** All that was earned through an invite. For null: what no invite brought. */
  earned(code: string | null): Promise<Amounts>;
  /** What was paid out to `code`, or is on its way, and how many payouts there ever were, void ones too. */
  paidOut(code: string): Promise<Record<string, { amount: bigint; count: number }>>;
  /** Payouts to `code` that nobody knows the end of yet. */
  open(code: string): Promise<PayoutRow[]>;
  /** The oldest few of all of them, whoever they are to. */
  openForAnyone(): Promise<PayoutRow[]>;
  /** Write a payout down. False if that id is taken: the same money is being paid out by somebody else right now. */
  addPayout(row: PayoutRow): Promise<boolean>;
  settle(id: string, state: "paid" | "void"): Promise<void>;
}

/** How many payouts are seen through at a time. */
const FEW = 5;

const FEE = '"SwapFee"';
const PAYOUT = '"InvitePayout"';

export const EARNINGS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS ${FEE} (
    "digest" TEXT NOT NULL,
    "coin" TEXT NOT NULL,
    "code" TEXT,
    "share" BIGINT NOT NULL,
    "checkpoint" BIGINT NOT NULL,
    "atMs" BIGINT NOT NULL,
    CONSTRAINT "SwapFee_pkey" PRIMARY KEY ("digest", "coin")
)`,
  `CREATE INDEX IF NOT EXISTS "SwapFee_code_idx" ON ${FEE}("code")`,
  `CREATE INDEX IF NOT EXISTS "SwapFee_checkpoint_idx" ON ${FEE}("checkpoint")`,
  `CREATE TABLE IF NOT EXISTS ${PAYOUT} (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "coin" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "digest" TEXT NOT NULL,
    "signed" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "createdAtMs" BIGINT NOT NULL,
    CONSTRAINT "InvitePayout_pkey" PRIMARY KEY ("id")
)`,
  `CREATE INDEX IF NOT EXISTS "InvitePayout_code_idx" ON ${PAYOUT}("code")`,
];

type Row = Record<string, unknown>;
const big = (v: unknown): bigint => BigInt(String(v ?? 0));

export function createSqlEarningsStore(query: SqlQuery): EarningsStore {
  return {
    async init() {
      for (const ddl of EARNINGS_DDL) await query(ddl, []);
    },
    async addFees(rows) {
      if (rows.length === 0) return;
      const values = rows.map((_, i) => `($${i * 6 + 1}, $${i * 6 + 2}, $${i * 6 + 3}, $${i * 6 + 4}, $${i * 6 + 5}, $${i * 6 + 6})`).join(", ");
      await query(
        `INSERT INTO ${FEE} ("digest", "coin", "code", "share", "checkpoint", "atMs") VALUES ${values} ON CONFLICT ("digest", "coin") DO NOTHING`,
        rows.flatMap((r) => [r.digest, r.coin, r.code, String(r.share), String(r.checkpoint), String(r.atMs)]),
      );
    },
    async readTo() {
      const newest = (await query(`SELECT MAX("checkpoint")::text AS "n" FROM ${FEE}`, []))[0]?.n;
      return newest == null ? null : Number(newest);
    },
    async earned(code) {
      const rows = await query(`SELECT "coin", SUM("share")::text AS "n" FROM ${FEE} WHERE ${code === null ? `"code" IS NULL` : `"code" = $1`} GROUP BY "coin"`, code === null ? [] : [code]);
      return Object.fromEntries(rows.map((r) => [String(r.coin), big(r.n)]));
    },
    async paidOut(code) {
      const rows = await query(`SELECT "coin", COALESCE(SUM("amount") FILTER (WHERE "state" <> 'void'), 0)::text AS "n", COUNT(*)::text AS "count" FROM ${PAYOUT} WHERE "code" = $1 GROUP BY "coin"`, [code]);
      return Object.fromEntries(rows.map((r) => [String(r.coin), { amount: big(r.n), count: Number(r.count) }]));
    },
    async open(code) {
      return (await query(`SELECT * FROM ${PAYOUT} WHERE "code" = $1 AND "state" = 'sent' ORDER BY "createdAtMs", "id"`, [code])).map(payoutFrom);
    },
    async openForAnyone() {
      return (await query(`SELECT * FROM ${PAYOUT} WHERE "state" = 'sent' ORDER BY "createdAtMs", "id" LIMIT ${FEW}`, [])).map(payoutFrom);
    },
    async addPayout(row) {
      const added = await query(
        `INSERT INTO ${PAYOUT} ("id", "code", "coin", "amount", "digest", "signed", "state", "createdAtMs") VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT ("id") DO NOTHING RETURNING "id"`,
        [row.id, row.code, row.coin, String(row.amount), row.digest, row.signed, row.state, String(row.createdAtMs)],
      );
      return added.length > 0;
    },
    async settle(id, state) {
      await query(`UPDATE ${PAYOUT} SET "state" = $2, "signed" = '' WHERE "id" = $1 AND "state" = 'sent'`, [id, state]);
    },
  };
}

const payoutFrom = (r: Row): PayoutRow => ({
  id: String(r.id),
  code: String(r.code),
  coin: String(r.coin),
  amount: big(r.amount),
  digest: String(r.digest),
  signed: String(r.signed),
  state: r.state as PayoutState,
  createdAtMs: Number(String(r.createdAtMs)),
});

/** The same behaviour in memory: tests, and local runs without a database. */
export function createMemoryEarningsStore(): EarningsStore {
  const fees = new Map<string, FeeRow>();
  const payouts = new Map<string, PayoutRow>();
  return {
    async init() {},
    async addFees(rows) {
      for (const r of rows) if (!fees.has(`${r.digest}:${r.coin}`)) fees.set(`${r.digest}:${r.coin}`, { ...r });
    },
    async readTo() {
      return fees.size === 0 ? null : Math.max(...[...fees.values()].map((r) => r.checkpoint));
    },
    async earned(code) {
      const sums: Amounts = {};
      for (const r of fees.values()) if (r.code === code) sums[r.coin] = (sums[r.coin] ?? 0n) + r.share;
      return sums;
    },
    async paidOut(code) {
      const sums: Record<string, { amount: bigint; count: number }> = {};
      for (const p of payouts.values()) {
        if (p.code !== code) continue;
        const sum = (sums[p.coin] ??= { amount: 0n, count: 0 });
        sum.count++;
        if (p.state !== "void") sum.amount += p.amount;
      }
      return sums;
    },
    async open(code) {
      return [...payouts.values()].filter((p) => p.code === code && p.state === "sent").map((p) => ({ ...p }));
    },
    async openForAnyone() {
      return [...payouts.values()].filter((p) => p.state === "sent").sort((a, b) => a.createdAtMs - b.createdAtMs).slice(0, FEW).map((p) => ({ ...p }));
    },
    async addPayout(row) {
      if (payouts.has(row.id)) return false;
      payouts.set(row.id, { ...row });
      return true;
    },
    async settle(id, state) {
      const p = payouts.get(id);
      if (p?.state === "sent") payouts.set(id, { ...p, state, signed: "" });
    },
  };
}
