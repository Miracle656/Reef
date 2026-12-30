import { PGlite } from "@electric-sql/pglite";
import type { ClientWithCoreApi } from "@mysten/sui/client";
import { Transaction, TransactionDataBuilder } from "@mysten/sui/transactions";
import { toBase64 } from "@mysten/sui/utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invite, swap, wallet } from "../index";
import {
  createEarnings,
  createFeeReader,
  createLookUp,
  createMemoryEarningsStore,
  createMemoryInviteStore,
  createPayer,
  createSqlEarningsStore,
  feeFrom,
  payable,
  type ChainFee,
  type Earnings,
  type EarningsDeps,
  type EarningsStore,
  type InviteStore,
  type LookUp,
  type Payer,
  type SqlQuery,
} from "../server";

const T0 = 1_800_000_000_000;
const DAY = 24 * 3600_000;
const ADDRESS = (c: string) => `0x${c.repeat(64)}`;
const POT = ADDRESS("2");
const [BEN, CHI, ADA] = [ADDRESS("b"), ADDRESS("c"), ADDRESS("a")];
const coins = wallet.walletConfig("mainnet").coins.filter((c) => c.stable);
const [USDC, USDSUI] = [coins.find((c) => c.symbol === "USDC")!, coins.find((c) => c.symbol === "USDSUI")!];
const ADAS = "BSYPfTpYKX3";
const BENS = "BSYPfTpYKX4";
const usd = (n: string) => wallet.toBaseUnits(n, 6);

// ---- the two tables ---------------------------------------------------------------

let db: PGlite;
const onPostgres = async () => {
  db ??= new PGlite();
  await db.exec('DROP TABLE IF EXISTS "SwapFee"; DROP TABLE IF EXISTS "InvitePayout";');
  const query: SqlQuery = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows;
  const store = createSqlEarningsStore(query);
  await store.init();
  return store;
};

for (const [name, make] of [
  ["in memory", async () => createMemoryEarningsStore()],
  ["on real Postgres (PGlite)", onPostgres],
] as const) {
  describe(`earnings store ${name}`, () => {
    let store: EarningsStore;
    beforeEach(async () => {
      store = await make();
    });
    const fee = (digest: string, more: object = {}) => ({ digest, coin: "USDC", code: ADAS, share: 5n, checkpoint: 10, atMs: T0, ...more });
    const payout = (id: string, more: object = {}) => ({ id, code: ADAS, coin: "USDC", amount: 7n, digest: `d-${id}`, signed: "{}", state: "sent" as const, createdAtMs: T0, ...more });

    it("can be set up twice", async () => {
      await store.addFees([fee("a")]);
      await store.init();
      expect(await store.earned(ADAS)).toEqual({ USDC: 5n });
    });
    it("knows how far the chain was read", async () => {
      expect(await store.readTo()).toBeNull();
      await store.addFees([]);
      expect(await store.readTo()).toBeNull();
      await store.addFees([fee("a", { checkpoint: 412_345_678 }), fee("b", { checkpoint: 9 })]);
      expect(await store.readTo()).toBe(412_345_678);
    });
    it("counts a fee once, as it was first written down, and in each coin apart", async () => {
      await store.addFees([fee("a"), fee("a", { coin: "USDSUI", share: 9_007_199_254_740_993n }), fee("b", { code: null, share: 3n }), fee("c", { code: BENS })]);
      await store.addFees([fee("a", { code: BENS, share: 500n }), fee("d", { share: 6n })]);
      expect(await store.earned(ADAS)).toEqual({ USDC: 11n, USDSUI: 9_007_199_254_740_993n });
      expect(await store.earned(BENS)).toEqual({ USDC: 5n });
      expect(await store.earned("nobody")).toEqual({});
    });
    it("writes a payout down once, and adds up all but the void ones", async () => {
      expect(await store.addPayout(payout("x:0"))).toBe(true);
      expect(await store.addPayout(payout("x:0", { amount: 900n }))).toBe(false);
      expect(await store.addPayout(payout("x:1", { amount: 20n, createdAtMs: T0 + 1 }))).toBe(true);
      expect(await store.addPayout(payout("y:0", { code: BENS }))).toBe(true);
      expect(await store.paidOut(ADAS)).toEqual({ USDC: { amount: 27n, count: 2 } });
      expect((await store.open(ADAS)).map((p) => [p.id, p.amount, p.digest])).toEqual([
        ["x:0", 7n, "d-x:0"],
        ["x:1", 20n, "d-x:1"],
      ]);
      await store.settle("x:0", "void");
      await store.settle("x:1", "paid");
      expect(await store.open(ADAS)).toEqual([]);
      expect(await store.paidOut(ADAS)).toEqual({ USDC: { amount: 20n, count: 2 } });
      // settled is settled
      await store.settle("x:1", "void");
      expect(await store.paidOut(ADAS)).toEqual({ USDC: { amount: 20n, count: 2 } });
      expect(await store.paidOut("nobody")).toEqual({});
    });
    it("finds the oldest few payouts nobody knows the end of, whoever they are to", async () => {
      for (const [i, code] of ["b", "c", "a", "d", "e", "f"].entries()) await store.addPayout(payout(`${code}:0`, { code: code.repeat(11), createdAtMs: T0 + i }));
      await store.settle("c:0", "paid");
      expect((await store.openForAnyone()).map((p) => p.id)).toEqual(["b:0", "a:0", "d:0", "e:0", "f:0"]);
      await store.addPayout(payout("g:0", { createdAtMs: T0 + 9 }));
      expect(await store.openForAnyone()).toHaveLength(5);
    });
    it("treats what it is given as words, not as SQL", async () => {
      const code = `'; DROP TABLE "SwapFee"; --`;
      await store.addFees([fee("a", { code })]);
      expect(await store.earned(code)).toEqual({ USDC: 5n });
      expect(await store.paidOut(code)).toEqual({});
    });
  });
}

// ---- reading the chain ------------------------------------------------------------

type Change = [who: string, coin: wallet.WalletCoin, amount: bigint];
const raw = (digest: string, sender: string | null, changes: Change[], more: object = {}) => ({
  digest,
  sender: sender ? { address: sender } : null,
  effects: {
    status: "SUCCESS",
    timestamp: new Date(T0).toISOString(),
    checkpoint: { sequenceNumber: 77 },
    balanceChanges: { nodes: changes.map(([address, coin, amount]) => ({ owner: { address }, amount: String(amount), coinType: { repr: coin.type } })) },
    ...more,
  },
});

describe("what a transaction paid for an inviter", () => {
  const read = (sender: string | null, changes: Change[], more: object = {}) => feeFrom(raw("d", sender, changes, more), POT, coins).shares;

  it("is all that came into the inviters' wallet with a swap, whichever way it went", () => {
    // $100 of SUI sold, and $100 spent on SUI
    expect(read(BEN, [[BEN, USDC, usd("99.5")], [POT, USDC, usd("0.5")]])).toEqual({ USDC: usd("0.5") });
    expect(read(BEN, [[BEN, USDSUI, -usd("100.5")], [POT, USDSUI, usd("0.5")]])).toEqual({ USDSUI: usd("0.5") });
    // whatever the amount, and also when the price fell by all that a swap allows before it landed: nothing is lost
    for (const size of [200n, 799n, 827_540n, usd("56.22"), 12_345_678_901n]) {
      const part = wallet.inviterPart(size);
      for (const got of [size, swap.minOutFor(size)]) {
        expect(read(BEN, [[BEN, USDC, got - part], [POT, USDC, part]]), `sold for ${size}, got ${got}`).toEqual({ USDC: part });
        expect(read(BEN, [[BEN, USDC, -(got + part)], [POT, USDC, part]]), `${size} spent`).toEqual({ USDC: part });
      }
    }
  });
  it("is a hundredth at most of what the sender's own wallet moved, so of money that was only sent there as well", () => {
    expect(read(BEN, [[BEN, USDC, -usd("1000")], [POT, USDC, usd("1000")]])).toEqual({ USDC: usd("10") });
    expect(read(BEN, [[BEN, USDC, usd("1000")], [POT, USDC, usd("1000")]])).toEqual({ USDC: usd("10") });
  });
  it("is nothing when none of the same dollars moved in the sender's own wallet", () => {
    expect(read(BEN, [[POT, USDC, usd("1000")]])).toEqual({});
    expect(read(BEN, [[BEN, USDSUI, usd("3000")], [POT, USDC, usd("1000")]])).toEqual({});
    expect(read(BEN, [[CHI, USDC, usd("3000")], [POT, USDC, usd("10")]])).toEqual({});
    expect(read(null, [[BEN, USDC, usd("3000")], [POT, USDC, usd("10")]])).toEqual({});
  });
  it("is nothing for a transaction that failed, moved another coin, or was a payout", () => {
    const paid: Change[] = [[BEN, USDC, 1_990n], [POT, USDC, 10n]];
    expect(read(BEN, paid)).toEqual({ USDC: 10n });
    expect(read(BEN, paid, { status: "FAILURE" })).toEqual({});
    expect(read(POT, paid)).toEqual({});
    expect(read(BEN, [[BEN, { ...USDC, type: "0x5::fake::USDC" }, 1_990n], [POT, { ...USDC, type: "0x5::fake::USDC" }, 10n]])).toEqual({});
    expect(read(ADA, [[POT, USDC, -10n], [ADA, USDC, 1_990n]])).toEqual({});
  });
  it("is still read when a stranger sent a coin of a type that isn't a coin's, which anybody can make", () => {
    for (const type of ["u64", "u8", "bool", "address", "vector<u8>", "vector<0x9::m::T>", "0x9::m::T<vector<u8>>", "?"]) {
      const odd: Change = [POT, { ...USDC, type }, 1n];
      expect(read(CHI, [odd]), type).toEqual({});
      expect(read(BEN, [odd, [BEN, USDC, 1_990n], [POT, USDC, 10n]]), type).toEqual({ USDC: 10n });
    }
    // however the service writes the type of the coin itself
    const short = USDC.type.replace(/^0x0+/, "0x");
    expect(read(BEN, [[BEN, { ...USDC, type: short }, 1_990n], [POT, { ...USDC, type: short }, 10n]])).toEqual({ USDC: 10n });
  });
  it("isn't guessed when the answer has holes in it", () => {
    for (const gone of [{ status: null }, { timestamp: null }, { checkpoint: null }, { balanceChanges: null }]) expect(() => read(BEN, [], gone), JSON.stringify(gone)).toThrow(/isn't whole/);
  });
  it("is asked of the public service, oldest first, page by page", async () => {
    const asked: { variables: unknown }[] = [];
    const answers = [
      { data: { transactions: { pageInfo: { endCursor: "c1", hasNextPage: true }, nodes: [raw("a", BEN, [[BEN, USDC, 1_990n], [POT, USDC, 10n]])] } } },
      { data: { transactions: { pageInfo: { endCursor: "c2", hasNextPage: false }, nodes: [] } } },
      { errors: [{ message: "busy" }] },
    ];
    const by = (async (url: string, init: RequestInit) => {
      expect(String(url)).toBe("https://graphql.mainnet.sui.io/graphql");
      asked.push(JSON.parse(String(init.body)) as { variables: unknown });
      return Response.json(answers.shift());
    }) as unknown as typeof fetch;
    const readFees = createFeeReader({ network: "mainnet", inviters: POT, coins, fetch: by });
    expect(await readFees(76, null)).toEqual({ found: [{ digest: "a", sender: BEN, checkpoint: 77, atMs: T0, shares: { USDC: 10n } }], next: "c1" });
    expect(await readFees(76, "c1")).toEqual({ found: [], next: null });
    await expect(readFees(76, null)).rejects.toThrow("busy");
    expect(asked.map((a) => a.variables)).toEqual([
      { to: POT, since: 76, after: null },
      { to: POT, since: 76, after: "c1" },
      { to: POT, since: 76, after: null },
    ]);
  });
});

// ---- who earned what, and paying it -------------------------------------------------

/** A chain with nothing on it but transactions that touched the inviters' wallet. Two to a page. */
function chain() {
  const all: ChainFee[] = [];
  let reads = 0;
  return {
    all,
    reads: () => reads,
    swap(digest: string, sender: string, dollars: string, checkpoint: number, atMs = T0, coin = "USDC") {
      all.push({ digest, sender, checkpoint, atMs, shares: { [coin]: wallet.inviterPart(usd(dollars)) } });
    },
    junk(digest: string, checkpoint: number) {
      all.push({ digest, sender: CHI, checkpoint, atMs: T0, shares: {} });
    },
    read: (async (after, cursor) => {
      reads++;
      const from = all.filter((f) => after === null || f.checkpoint > after);
      const at = Number(cursor ?? 0);
      return { found: from.slice(at, at + 2), next: from.length > at + 2 ? String(at + 2) : null };
    }) as EarningsDeps["readFees"],
  };
}

/** A wallet that pays, and what the network would do with what it sends. */
interface Pot {
  payer: Payer;
  paid: { to: string; coin: string; amount: bigint }[];
  signed: Map<string, { to: string; coin: string; amount: bigint; ran: boolean }>;
  /** what the next sends come to; "paid" when there is none */
  next: ("paid" | "void" | "sent")[];
  short: boolean;
  before: () => Promise<void>;
}
function pot(): Pot {
  const paid: Pot["paid"] = [];
  const signed: Pot["signed"] = new Map();
  let n = 0;
  const p: Pot = {
    paid,
    signed,
    next: [],
    short: false,
    before: async () => {},
    payer: {
      async sign(coin, amount, to) {
        if (p.short) return null;
        const digest = `tx${++n}`;
        signed.set(digest, { to, coin: coin.symbol, amount, ran: false });
        return { digest, amount, bytes: `bytes-${digest}`, signature: "s" };
      },
      async send({ digest, bytes }) {
        await p.before();
        const t = signed.get(digest)!;
        expect(bytes).toBe(`bytes-${digest}`);
        const outcome = t.ran ? "paid" : (p.next.shift() ?? "paid");
        if (outcome === "paid" && !t.ran) {
          t.ran = true;
          paid.push({ to: t.to, coin: t.coin, amount: t.amount });
        }
        return outcome;
      },
    },
  };
  return p;
}

for (const [name, make] of [
  ["in memory", async () => createMemoryEarningsStore()],
  ["on real Postgres (PGlite)", onPostgres],
] as const) {
  describe(`earning on what friends swap, ${name}`, () => {
    let now: number;
    let store: EarningsStore;
    let invites: InviteStore;
    let sui: ReturnType<typeof chain>;
    let from: Pot;
    let notes: string[];
    let e: Earnings;
    const service = (more: Partial<EarningsDeps> = {}) => createEarnings({ store, invites, readFees: sui.read, payer: from.payer, coins, now: () => now, note: (what) => void notes.push(what), ...more });
    const joins = async (who: string, code: string, at: number) => invites.add({ wallet: await invite.joinedWallet(who), code, createdAtMs: at });
    const later = (ms = 60_000) => {
      now += ms;
    };
    beforeEach(async () => {
      now = T0;
      store = await make();
      invites = createMemoryInviteStore();
      sui = chain();
      from = pot();
      notes = [];
      e = service();
    });

    it("gives the inviter all of it: 50 cents when a friend swaps $100", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      expect(await e.of(ADAS)).toEqual({ earned: usd("0.5"), ready: usd("0.5"), coming: 0n });
      expect(await e.of(BENS)).toEqual({ earned: 0n, ready: 0n, coming: 0n });
    });
    it("gives the inviter whatever a friend's swaps paid: for how long they pay is asked before each swap, not here", async () => {
      await joins(BEN, ADAS, T0);
      sui.swap("first", BEN, "100", 2, T0);
      // built in the last minute of the six months, say, and landed after them
      sui.swap("last", BEN, "100", 3, T0 + invite.EARNS_FOR_MS + 5);
      expect((await e.of(ADAS)).earned).toBe(usd("1"));
    });
    it("pays nobody what came from somebody no invite brought, and ReeF least of all", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", CHI, "100000", 5);
      expect(await e.collect(ADAS, ADA)).toEqual({ earned: 0n, ready: 0n, coming: 0n, paid: 0n });
      await e.seeThrough();
      expect(from.signed.size).toBe(0);
    });
    it("counts every swap once, however often and by however many servers the chain is read", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      const other = service();
      for (let i = 0; i < 7; i++) sui.swap(`s${i}`, BEN, "100", 5 + Math.floor(i / 3));
      await Promise.all([e.of(ADAS), other.of(ADAS), e.of(ADAS)]);
      later();
      // two more in a checkpoint of which one was read already
      sui.swap("s7", BEN, "100", 7);
      sui.swap("s8", BEN, "100", 7);
      await Promise.all([e.of(ADAS), other.of(ADAS)]);
      expect((await other.of(ADAS)).earned).toBe(9n * usd("0.5"));
    });
    it("reads on from where it stopped, also when nothing there was a swap", async () => {
      for (let i = 0; i < 6; i++) sui.junk(`j${i}`, 10 + i);
      await e.of(ADAS);
      expect(await store.readTo()).toBe(15);
      const before = sui.reads();
      later();
      await e.of(ADAS);
      expect(sui.reads() - before).toBe(1);
    });
    it("gets past a moment with more in it than it has time to read", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      // Somebody sends the wallet 240 tiny transfers at once: 120 pages, and there is time for about 40.
      for (let i = 0; i < 240; i++) sui.junk(`j${i}`, 5);
      sui.swap("a", BEN, "100", 6);
      const slow = service({ readFees: async (...at) => ((now += 1_000), sui.read(...at)) });
      for (let i = 0; i < 3; i++) await slow.seeThrough();
      expect(await store.readTo()).toBe(6);
      expect((await slow.of(ADAS)).earned).toBe(usd("0.5"));
    });
    it("goes on counting after a stranger sent a coin of a strange type", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      const fee: Change[] = [[BEN, USDC, usd("99.5")], [POT, USDC, usd("0.5")]];
      const nodes = [raw("a", BEN, fee), raw("odd", CHI, [[POT, { ...USDC, type: "u64" }, 1n]]), raw("b", BEN, fee)].map((r, i) => ({ ...r, effects: { ...r.effects, checkpoint: { sequenceNumber: 5 + i } } }));
      const by = (async () => Response.json({ data: { transactions: { pageInfo: { endCursor: "c", hasNextPage: false }, nodes } } })) as unknown as typeof fetch;
      const real = service({ readFees: createFeeReader({ network: "mainnet", inviters: POT, coins, fetch: by }) });
      expect((await real.of(ADAS)).earned).toBe(usd("1"));
      expect(notes).toEqual([]);
    });
    it("starts over from what is written down when the service no longer knows its place", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      for (let i = 0; i < 6; i++) sui.junk(`j${i}`, 5);
      sui.swap("a", BEN, "100", 6);
      let version = "one";
      let slow = 30_000;
      const changes = service({
        readFees: async (after, cursor) => {
          now += slow;
          const [made, at] = cursor?.split("/") ?? [version, null];
          if (made !== version) throw new Error("no such cursor");
          const page = await sui.read(after, at!);
          return { ...page, next: page.next && `${version}/${page.next}` };
        },
      });
      await changes.seeThrough();
      expect(await store.readTo()).toBe(5);
      [version, slow] = ["two", 0];
      await changes.seeThrough();
      expect(notes).toEqual(["reading the chain"]);
      later();
      expect((await changes.of(ADAS)).earned).toBe(usd("0.5"));
    });
    it("doesn't read the chain again within 20 seconds", async () => {
      sui.junk("j", 1);
      await e.of(ADAS);
      later(19_000);
      await e.of(ADAS);
      expect(sui.reads()).toBe(1);
      later(1_000);
      await e.of(ADAS);
      expect(sui.reads()).toBe(2);
    });
    it("still answers when the chain can't be read, and doesn't keep people waiting on it", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      await e.of(ADAS);
      let asked = 0;
      const deaf = service({
        readFees: async () => {
          asked++;
          throw new Error("down");
        },
      });
      expect((await deaf.of(ADAS)).earned).toBe(usd("0.5"));
      expect((await deaf.of(ADAS)).earned).toBe(usd("0.5"));
      expect(asked).toBe(1);
      expect(notes).toEqual(["reading the chain"]);
    });

    it("answers with what it knows when the chain is slow, and reads the rest behind their back", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      let answer = () => {};
      const slow = service({ waitMs: 5, readFees: async (...asked) => (await new Promise<void>((r) => (answer = r)), sui.read(...asked)) });
      expect((await slow.of(ADAS)).earned).toBe(0n);
      const rest = slow.seeThrough();
      answer();
      await rest;
      expect((await slow.of(ADAS)).earned).toBe(usd("0.5"));
    });

    it("pays all that is owed, in both dollars, to the inviter's own wallet", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      sui.swap("b", BEN, "40", 6, T0, "USDSUI");
      sui.swap("c", CHI, "1000", 6);
      expect(await e.collect(ADAS, ADA)).toEqual({ earned: usd("0.7"), ready: 0n, coming: 0n, paid: usd("0.7") });
      expect(from.paid).toEqual([
        { to: ADA, coin: "USDC", amount: usd("0.5") },
        { to: ADA, coin: "USDSUI", amount: usd("0.2") },
      ]);
      // asking again pays nothing more, until more is earned
      expect((await e.collect(ADAS, ADA))?.paid).toBe(0n);
      sui.swap("d", BEN, "20", 9);
      later();
      expect(await e.collect(ADAS, ADA)).toEqual({ earned: usd("0.8"), ready: 0n, coming: 0n, paid: usd("0.1") });
      expect(from.paid).toHaveLength(3);
    });
    it("starts at one cent of a dollar: the network sends no less", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "1.99", 5);
      expect(await e.collect(ADAS, ADA)).toEqual({ earned: 9_950n, ready: 0n, coming: 0n, paid: 0n });
      sui.swap("b", BEN, "1.99", 6);
      later();
      expect((await e.collect(ADAS, ADA))?.paid).toBe(19_900n);
    });
    it("never pays the same money twice when it is asked for twice at once", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      await e.of(ADAS);
      await Promise.all([e.collect(ADAS, ADA), service().collect(ADAS, ADA), service().collect(ADAS, ADA)]);
      expect(from.paid).toEqual([{ to: ADA, coin: "USDC", amount: usd("0.5") }]);
    });
    it("writes a payout down before it is sent", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      let there = 0;
      from.before = async () => {
        there = (await store.open(ADAS)).length;
      };
      await e.collect(ADAS, ADA);
      expect(there).toBe(1);
      expect(await store.open(ADAS)).toEqual([]);
    });
    it("sends the very same payout again when nobody knows whether it arrived, and no other", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      from.next = ["sent", "sent"];
      expect(await e.collect(ADAS, ADA)).toEqual({ earned: usd("0.5"), ready: 0n, coming: usd("0.5"), paid: 0n });
      // more is earned meanwhile: that is paid beside it
      sui.swap("b", BEN, "20", 6);
      later();
      expect(await e.collect(ADAS, ADA)).toEqual({ earned: usd("0.6"), ready: 0n, coming: usd("0.5"), paid: usd("0.1") });
      later();
      expect(await e.collect(ADAS, ADA)).toEqual({ earned: usd("0.6"), ready: 0n, coming: 0n, paid: usd("0.5") });
      expect(from.signed.size).toBe(2);
      expect(from.paid.map((p) => p.amount)).toEqual([usd("0.1"), usd("0.5")]);
    });
    it("sees a payout through that was cut off halfway, whoever comes next", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      from.next = ["sent", "sent"];
      expect((await e.collect(ADAS, ADA))?.coming).toBe(usd("0.5"));
      // Another inviter opens their page, on another server. The page of the first one only has to be looked at again.
      await service().seeThrough();
      expect((await e.of(ADAS)).coming).toBe(usd("0.5"));
      await service().seeThrough();
      expect(await e.of(ADAS)).toEqual({ earned: usd("0.5"), ready: 0n, coming: 0n });
      expect(from.paid).toEqual([{ to: ADA, coin: "USDC", amount: usd("0.5") }]);
    });
    it("pays again what failed for good", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      from.next = ["void"];
      expect(await e.collect(ADAS, ADA)).toEqual({ earned: usd("0.5"), ready: usd("0.5"), coming: 0n, paid: 0n });
      expect((await e.collect(ADAS, ADA))?.paid).toBe(usd("0.5"));
      expect(from.paid).toHaveLength(1);
    });
    it("loses nothing when the wallet it pays from is short", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      from.short = true;
      expect(await e.collect(ADAS, ADA)).toEqual({ earned: usd("0.5"), ready: usd("0.5"), coming: 0n, paid: 0n });
      expect(notes).toEqual(["paying USDC"]);
      from.short = false;
      expect((await e.collect(ADAS, ADA))?.paid).toBe(usd("0.5"));
    });
    it("pays the one dollar when the other can't be paid just now", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      sui.swap("b", BEN, "40", 6, T0, "USDSUI");
      const sign = from.payer.sign.bind(from.payer);
      from.payer.sign = async (coin, ...rest) => {
        if (coin.symbol === "USDC") throw new Error("no answer");
        return sign(coin, ...rest);
      };
      expect(await e.collect(ADAS, ADA)).toEqual({ earned: usd("0.7"), ready: usd("0.5"), coming: 0n, paid: usd("0.2") });
      expect(notes).toEqual(["paying USDC"]);
    });
    it("says so when payouts are switched off, and still knows what was earned", async () => {
      await joins(BEN, ADAS, T0 - DAY);
      sui.swap("a", BEN, "100", 5);
      const off = service({ payer: null });
      expect(await off.collect(ADAS, ADA)).toBeNull();
      expect((await off.of(ADAS)).ready).toBe(usd("0.5"));
      await off.seeThrough();
      expect(from.paid).toEqual([]);
    });
  });
}

// ---- the wallet it is paid from -------------------------------------------------------

describe("the wallet inviters are paid from", () => {
  const signer = { toSuiAddress: () => POT, signTransaction: async () => ({ signature: "signed" }) };

  const chain = "4btiuiMPvEENsttpZC7CZ53DruC3MAgfznDbASZ7DR6S";
  const between = { minEpoch: "7", maxEpoch: "8", minTimestamp: null, maxTimestamp: null, chain, nonce: 1 };
  /** The three ways a transaction can say that epoch 8 is its last. The network's own kit uses the last one today. */
  const UNTIL_8 = [{ Epoch: "8" }, { ValidDuring: between }, { Validity: { ...between, allowedProposers: null } }] as const;

  /** Signed by hand: a transaction that can run until epoch 8, or for ever. */
  async function made(until: (typeof UNTIL_8)[number] | null = UNTIL_8[2]) {
    const tx = new Transaction();
    tx.setSender(POT);
    tx.setGasPrice(0);
    tx.setGasBudget(0);
    tx.setGasPayment([]);
    tx.setExpiration(until ?? { None: true });
    const bytes = await tx.build();
    return { digest: TransactionDataBuilder.getDigestFromBytes(bytes), bytes: toBase64(bytes), signature: "signed" };
  }

  /** A node: what it knows of the transaction each time it is asked, and what it does when it is sent. */
  function node(knows: ("absent" | "done" | "failed" | "deaf")[], { epoch = "7", onSend = () => {}, kept = async () => ({ ran: null, epoch: BigInt(epoch) }) }: { epoch?: string; onSend?: () => void; kept?: LookUp } = {}) {
    const execute = vi.fn(async (_: { transaction: Uint8Array; signatures: string[] }) => {
      onSend();
      return {};
    });
    const answer = () => {
      const now = knows.length > 1 ? knows.shift()! : knows[0]!;
      if (now === "absent") throw Object.assign(new Error("not found"), { reason: "notFound" });
      if (now === "deaf") throw new Error("connection reset");
      const effects = { status: now === "done" ? { success: true, error: null } : { success: false, error: { message: "no" } }, gasUsed: null };
      return now === "done" ? { $kind: "Transaction", Transaction: { digest: "d", effects, balanceChanges: [] } } : { $kind: "FailedTransaction", FailedTransaction: { digest: "d", effects } };
    };
    const client = { core: { network: "mainnet", getTransaction: async () => answer(), executeTransaction: execute, getCurrentSystemState: async () => ({ systemState: { epoch } }) } } as unknown as ClientWithCoreApi;
    return { payer: createPayer(client, signer, kept, 1), execute };
  }

  it("sends what was signed, and says it arrived once the network says so", async () => {
    const { payer, execute } = node(["absent", "done"]);
    const p = await made();
    expect(await payer.send(p)).toBe("paid");
    expect(execute).toHaveBeenCalledTimes(1);
    expect(toBase64(execute.mock.calls[0]![0].transaction)).toBe(p.bytes);
    expect(execute.mock.calls[0]![0].signatures).toEqual(["signed"]);
  });
  it("doesn't send what has arrived already, or has failed", async () => {
    for (const [known, says] of [["done", "paid"], ["failed", "void"]] as const) {
      const { payer, execute } = node([known]);
      expect(await payer.send(await made())).toBe(says);
      expect(execute).not.toHaveBeenCalled();
    }
  });
  it("leaves it open when nobody can say, also when the network refused it", async () => {
    const refuses = { onSend: () => { throw new Error("refused"); } };
    expect(await node(["absent"], refuses).payer.send(await made())).toBe("sent");
    expect(await node(["deaf"], refuses).payer.send(await made())).toBe("sent");
    expect(await node(["absent", "failed"], refuses).payer.send(await made())).toBe("void");
    expect(await node(["absent", "done"], refuses).payer.send(await made())).toBe("paid");
  });
  it("gives up only on what can't run any more, and only an epoch later", async () => {
    for (const until of UNTIL_8) {
      const p = await made(until);
      // it can still run in epoch 8, so it is sent again
      const last = node(["absent"], { epoch: "8" });
      expect(await last.payer.send(p)).toBe("sent");
      expect(last.execute).toHaveBeenCalledTimes(1);
      const over = node(["absent"], { epoch: "9" });
      expect(await over.payer.send(p)).toBe("sent");
      expect(over.execute).not.toHaveBeenCalled();
      expect(await node(["absent"], { epoch: "10" }).payer.send(p)).toBe("void");
      // a node that can't be asked isn't a reason to pay again
      expect(await node(["deaf"], { epoch: "10" }).payer.send(p)).toBe("sent");
    }
    // nothing says when this one runs out
    expect(await node(["absent"], { epoch: "900" }).payer.send(await made(null))).toBe("sent");
  });

  it("never takes one for lost that a node has only forgotten, however long ago it ran", async () => {
    const p = await made();
    const later = (kept: LookUp, knows: "absent" | "deaf" = "absent") => node([knows], { epoch: "60", kept }).payer.send(p);
    expect(await later(async () => ({ ran: "paid", epoch: 60n }))).toBe("paid");
    expect(await later(async () => ({ ran: "paid", epoch: 60n }), "deaf")).toBe("paid");
    expect(await later(async () => ({ ran: "void", epoch: 60n }))).toBe("void");
    expect(await later(async () => ({ ran: null, epoch: 60n }))).toBe("void");
    // It can't be asked, or hasn't come far enough itself: the payout stays open, and no other is made for the same money.
    expect(await later(async () => Promise.reject(new Error("503")))).toBe("sent");
    for (const epoch of [7n, 8n, 9n]) expect(await later(async () => ({ ran: null, epoch }))).toBe("sent");
    // the service is asked about this very one
    const kept = vi.fn(async () => ({ ran: "paid" as const, epoch: 60n }));
    await later(kept);
    expect(kept.mock.calls).toEqual([[p.digest]]);
  });
  it("asks Sui's public service what became of one, and takes only a whole answer", async () => {
    const sent: { url: string; variables: unknown }[] = [];
    const says = (data: unknown, more: object = {}, ok = true) =>
      createLookUp({
        network: "mainnet",
        fetch: (async (url: string, init: RequestInit) => {
          sent.push({ url, variables: (JSON.parse(String(init.body)) as { variables: unknown }).variables });
          return { ok, status: ok ? 200 : 503, json: async () => ({ data, ...more }) };
        }) as unknown as typeof fetch,
      })("DIGEST");
    const epoch = { epochId: 1357 };
    expect(await says({ epoch, transaction: { effects: { status: "SUCCESS" } } })).toEqual({ ran: "paid", epoch: 1357n });
    expect(await says({ epoch, transaction: { effects: { status: "FAILURE" } } })).toEqual({ ran: "void", epoch: 1357n });
    expect(await says({ epoch, transaction: null })).toEqual({ ran: null, epoch: 1357n });
    expect(sent[0]).toEqual({ url: "https://graphql.mainnet.sui.io/graphql", variables: { digest: "DIGEST" } });
    for (const holes of [{ epoch: null, transaction: null }, { epoch, transaction: { effects: null } }, { epoch, transaction: {} }, null]) await expect(says(holes)).rejects.toThrow();
    await expect(says({ epoch, transaction: null }, { errors: [{ message: "timed out" }] })).rejects.toThrow("timed out");
    await expect(says({ epoch, transaction: null }, {}, false)).rejects.toThrow("503");
  });

  it("pays what is owed, or a hair less when the rest would be too small for the network to leave behind", () => {
    const cent = usd("0.01");
    expect(payable(usd("5"), usd("5"), cent)).toBe(usd("5"));
    expect(payable(usd("5"), usd("1"), cent)).toBe(usd("1"));
    expect(payable(usd("5"), usd("4.99"), cent)).toBe(usd("4.99"));
    expect(payable(usd("5"), usd("4.995"), cent)).toBe(usd("4.99"));
    expect(payable(usd("0.02"), usd("0.015"), cent)).toBe(cent);
    expect(payable(usd("0.019"), usd("0.015"), cent)).toBe(0n);
    // it is short: something is wrong, and that is looked into before anybody is paid part of it
    expect(payable(usd("1"), usd("2"), cent)).toBe(0n);
    expect(payable(0n, usd("2"), cent)).toBe(0n);
  });
  it("only signs from its own balance", async () => {
    const empty = { core: { network: "mainnet", getBalance: async () => ({ balance: { balance: "50000000", coinBalance: "50000000", addressBalance: "0" } }) } } as unknown as ClientWithCoreApi;
    expect(await createPayer(empty, signer, async () => ({ ran: null, epoch: 7n }), 1).sign(USDC, usd("2"), ADA)).toBeNull();
  });
});
