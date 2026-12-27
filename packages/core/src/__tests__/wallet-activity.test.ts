import { describe, expect, it } from "vitest";
import { activity, wallet } from "../index";

const ME = "0x" + "a".repeat(64);
const FRIEND = "0x" + "b".repeat(64);
const POOL = "0x" + "c".repeat(64);
const mainnet = wallet.walletConfig("mainnet");
const type = (symbol: string) => mainnet.coins.find((c) => c.symbol === symbol)!.type;
const change = (address: string, symbol: string, amount: string) => ({ owner: { address }, amount, coinType: { repr: type(symbol) } });
const tx = (sender: string, changes: ReturnType<typeof change>[], status = "SUCCESS"): activity.RawActivity => ({
  digest: "D1",
  sender: { address: sender },
  effects: { status, timestamp: "2026-11-28T00:11:33.025Z", balanceChanges: { nodes: changes } },
});
const read = (raw: activity.RawActivity) => activity.activityFrom(raw, ME, mainnet.coins);

describe("a wallet's history", () => {
  it("shows money that came in, and who sent it", () => {
    const got = read(tx(FRIEND, [change(ME, "USDC", "5000000"), change(FRIEND, "USDC", "-5000000")]));
    expect(got).toMatchObject({ kind: "in", counterparty: FRIEND, at: Date.parse("2026-11-28T00:11:33.025Z") });
    expect(got!.changes).toEqual([{ symbol: "USDC", decimals: 6, amount: 5_000_000n }]);
  });

  it("shows money sent, who got it, and leaves the fee out", () => {
    const got = read(tx(ME, [change(ME, "USDC", "-2500000"), change(ME, "SUI", "-1200000"), change(FRIEND, "USDC", "2500000")]));
    expect(got).toMatchObject({ kind: "out", counterparty: FRIEND });
    expect(got!.changes).toEqual([{ symbol: "USDC", decimals: 6, amount: -2_500_000n }]);
  });

  it("doesn't call a payment a swap when the network gave back more than its fee", () => {
    // Real numbers: clearing away an old coin returned 0.00125 SUI on top of the fee.
    const got = read(tx(ME, [change(ME, "USDC", "-25000000"), change(ME, "SUI", "1252295"), change(FRIEND, "USDC", "25000000")]));
    expect(got).toMatchObject({ kind: "out", counterparty: FRIEND });
    expect(got!.changes).toEqual([{ symbol: "USDC", decimals: 6, amount: -25_000_000n }]);
    // SUI that somebody else sent, or that came back together with dollars, is money and stays
    expect(read(tx(FRIEND, [change(ME, "USDC", "3000000"), change(ME, "SUI", "18900000")]))!.changes.map((c) => c.symbol)).toEqual(["USDC", "SUI"]);
    expect(read(tx(ME, [change(ME, "USDC", "3000000"), change(ME, "SUI", "18900000")]))!.changes.map((c) => c.symbol)).toEqual(["USDC", "SUI"]);
    // and dollars that became SUI are still a swap
    expect(read(tx(ME, [change(ME, "USDC", "-1000000"), change(ME, "SUI", "1744000000")]))).toMatchObject({ kind: "swap" });
  });

  it("shows SUI sent as SUI sent, fee and all", () => {
    const got = read(tx(ME, [change(ME, "SUI", "-1001200000"), change(FRIEND, "SUI", "1000000000")]));
    expect(got).toMatchObject({ kind: "out", counterparty: FRIEND });
    expect(got!.changes[0]!.amount).toBe(-1_001_200_000n);
  });

  it("shows a swap as one line: what came in first, then what was paid", () => {
    const got = read(tx(ME, [change(ME, "SUI", "-1405062000"), change(ME, "USDC", "896500"), change(POOL, "SUI", "1400350000")]));
    expect(got).toMatchObject({ kind: "swap", counterparty: null });
    expect(got!.changes.map((c) => [c.symbol, c.amount])).toEqual([
      ["USDC", 896_500n],
      ["SUI", -1_405_062_000n],
    ]);
  });

  it("calls a transaction that only cost its fee a fee", () => {
    expect(read(tx(ME, [change(ME, "SUI", "-1200000")]))).toMatchObject({ kind: "fee", counterparty: null });
  });

  it("names nobody when the money went to more than one address", () => {
    const got = read(tx(ME, [change(ME, "USDC", "-3000000"), change(FRIEND, "USDC", "1000000"), change(POOL, "USDC", "2000000")]));
    expect(got).toMatchObject({ kind: "out", counterparty: null });
  });

  it("leaves out what failed, what moved nothing of ours, and coins the wallet doesn't list", () => {
    expect(read(tx(FRIEND, [change(ME, "USDC", "5000000")], "FAILURE"))).toBeNull();
    expect(read(tx(FRIEND, [change(FRIEND, "USDC", "-5000000"), change(POOL, "USDC", "5000000")]))).toBeNull();
    expect(read(tx(FRIEND, [{ owner: { address: ME }, amount: "7", coinType: { repr: "0x2::other::COIN" } }]))).toBeNull();
    expect(read({ digest: "D2" })).toBeNull();
    // a number that isn't one is skipped, not thrown on
    expect(read(tx(FRIEND, [{ owner: { address: ME }, amount: "lots", coinType: { repr: type("USDC") } }]))).toBeNull();
  });

  it("calls a send to one of the wallet's cash-out addresses a cash-out", () => {
    const sent = read(tx(ME, [change(ME, "USDC", "-4990000"), change(POOL, "USDC", "4990000")]))!;
    const got = read(tx(FRIEND, [change(ME, "USDC", "5000000")]))!;
    expect(activity.markCashouts([sent, got], [POOL.toUpperCase().replace("0X", "0x")]).map((i) => i.kind)).toEqual(["cashout", "in"]);
    // a send to anyone else stays a send, and money coming from a deposit address isn't a cash-out
    expect(activity.markCashouts([sent], [FRIEND])[0]!.kind).toBe("out");
    expect(activity.markCashouts([got], [FRIEND])[0]!.kind).toBe("in");
    expect(activity.markCashouts([sent], [])[0]!.kind).toBe("out");
  });

  it("reads the service's answer newest first", async () => {
    const older = { ...tx(FRIEND, [change(ME, "USDC", "1000000")]), digest: "OLD" };
    const newer = { ...tx(FRIEND, [change(ME, "USDC", "2000000")]), digest: "NEW" };
    const fake = (async () => new Response(JSON.stringify({ data: { transactions: { nodes: [older, newer] } } }))) as unknown as typeof fetch;
    const got = await activity.readActivity(mainnet, ME, { fetch: fake });
    expect(got.map((a) => a.digest)).toEqual(["NEW", "OLD"]);
    const broken = (async () => new Response(JSON.stringify({ errors: [{ message: "busy" }] }))) as unknown as typeof fetch;
    await expect(activity.readActivity(mainnet, ME, { fetch: broken })).rejects.toThrow(/busy/);
  });

  it("reads history a page at a time, handing back where the older page starts", async () => {
    const asked: unknown[] = [];
    const node = { ...tx(FRIEND, [change(ME, "USDC", "1000000")]), digest: "P1" };
    const answer = (pageInfo: object) =>
      (async (_url: unknown, init?: { body?: unknown }) => {
        asked.push(JSON.parse(String(init?.body)).variables);
        return new Response(JSON.stringify({ data: { transactions: { pageInfo, nodes: [node] } } }));
      }) as unknown as typeof fetch;
    const first = await activity.readActivityPage(mainnet, ME, { fetch: answer({ startCursor: "CUR", hasPreviousPage: true }) });
    expect(first.older).toBe("CUR");
    expect(first.items.map((i) => i.digest)).toEqual(["P1"]);
    const lastPage = await activity.readActivityPage(mainnet, ME, { before: "CUR", fetch: answer({ startCursor: "X", hasPreviousPage: false }) });
    expect(lastPage.older).toBeNull();
    expect(asked).toEqual([
      { owner: ME, last: 20, before: null },
      { owner: ME, last: 20, before: "CUR" },
    ]);
  });
});
