import { describe, expect, it } from "vitest";
import { wrapped } from "../index";

const PKG_A = "0x" + "a".repeat(64);
const PKG_B = "0x" + "b".repeat(64);
const at = (iso: string) => Date.parse(iso);
const row = (iso: string, over: Partial<wrapped.WrappedRow> = {}): wrapped.WrappedRow => ({ t: at(iso), ok: true, gas: 1_000_000, calls: [], coins: ["SUI"], kind: "ptb", ...over });

describe("wrapped.rowFrom", () => {
  it("keeps app calls, drops Sui's own packages, and nets the gas", () => {
    const r = wrapped.rowFrom({
      effects: {
        status: "SUCCESS",
        timestamp: "2026-03-04T10:00:00Z",
        gasEffects: { gasSummary: { computationCost: 100, storageCost: 50, storageRebate: 30 } },
        balanceChanges: { nodes: [{ coinType: { repr: "0x2::sui::SUI" } }, { coinType: { repr: `${PKG_A}::usdc::USDC` } }] },
      },
      kind: {
        __typename: "ProgrammableTransaction",
        commands: {
          nodes: [
            { __typename: "MoveCallCommand", function: { name: "none", module: { name: "option", package: { address: "0x1" } } } },
            { __typename: "MoveCallCommand", function: { name: "swap", module: { name: "pool", package: { address: PKG_A } } } },
            { __typename: "MoveCallCommand", function: { name: "swap", module: { name: "pool", package: { address: PKG_A } } } },
          ],
        },
      },
    });
    expect(r).toEqual({ t: at("2026-03-04T10:00:00Z"), ok: true, gas: 120, calls: [`${PKG_A}::pool::swap`], coins: ["SUI", "USDC"], kind: "ptb" });
  });

  it("is null without a time, and knows a publish", () => {
    expect(wrapped.rowFrom({ effects: { status: "SUCCESS" } })).toBeNull();
    expect(wrapped.rowFrom({ effects: { status: "SUCCESS", timestamp: "2026-01-01T00:00:00Z" }, kind: { __typename: "ProgrammableTransaction", commands: { nodes: [{ __typename: "PublishCommand" }] } } })?.kind).toBe("publish");
  });
});

describe("wrapped.rowFrom: who paid, and what for", () => {
  const paid = { effects: { status: "SUCCESS", timestamp: "2026-03-04T10:00:00Z", gasEffects: { gasSummary: { computationCost: 100, storageCost: 50, storageRebate: 30 } } } };

  it("counts no gas when an app paid it", () => {
    expect(wrapped.rowFrom({ ...paid, sender: { address: "0xa1" }, gasInput: { gasSponsor: { address: "0xb2" } } })?.gas).toBe(0);
    // the same address written two ways is still the wallet itself, and an unknown payer is taken for it
    expect(wrapped.rowFrom({ ...paid, sender: { address: "0xa1" }, gasInput: { gasSponsor: { address: "0x" + "0".repeat(62) + "a1" } } })?.gas).toBe(120);
    expect(wrapped.rowFrom({ ...paid, sender: { address: "0xa1" }, gasInput: null })?.gas).toBe(120);
  });

  it("knows staking from sending, and a farmer from a dolphin", () => {
    const call = (pkg: string, fn: string) => ({ ...paid, kind: { __typename: "ProgrammableTransaction", commands: { nodes: [{ __typename: "MoveCallCommand", function: { name: fn, module: { name: "sui_system", package: { address: pkg } } } }] } } });
    expect(wrapped.rowFrom(call("0x3", "request_add_stake"))?.kind).toBe("stake");
    expect(wrapped.rowFrom(call("0x3", "request_withdraw_stake"))?.kind).toBe("stake");
    expect(wrapped.rowFrom(call("0x3", "request_add_validator"))?.kind).toBe("ptb");
    expect(wrapped.rowFrom(call(PKG_A, "request_add_stake"))?.kind).toBe("ptb");
    const year = (kind: "stake" | "ptb") => wrapped.summarise(["02", "05", "08", "11"].map((m) => row(`2026-${m}-01T12:00:00Z`, { kind }))).persona;
    expect(year("stake")).toBe("farmer");
    expect(year("ptb")).toBe("sender");
  });
});

describe("wrapped.coinSymbol", () => {
  it("names a coin by its type, and tells Wormhole's apart", () => {
    expect(wrapped.coinSymbol("0x2::sui::SUI")).toBe("SUI");
    expect(wrapped.coinSymbol(`${PKG_A}::a_very_long_name::A_VERY_LONG_NAME`)).toBe("A_VERY_LONG…");
    expect(wrapped.coinSymbol("0x5d4b302506645c37ff133b98c4b50a5ae14841659738d6d733d59d0d217a93bf::coin::COIN")).toBe("wUSDC");
    expect(wrapped.coinSymbol(`${PKG_A}::coin::COIN`)).toBe("COIN 0xaaaa");
    expect(wrapped.coinSymbol(`${PKG_B}::coin::COIN`)).toBe("COIN 0xbbbb");
  });
});

describe("wrapped.appFromRegistryName", () => {
  it("names an app by its organisation", () => {
    expect(wrapped.appFromRegistryName("@deepbook/core")).toBe("DeepBook");
    expect(wrapped.appFromRegistryName("@bluefinprotocol/bluefin-spot")).toBe("Bluefin");
    expect(wrapped.appFromRegistryName("@some-new-app/thing")).toBe("Some New App");
  });
});

describe("wrapped.summarise", () => {
  const names = { [PKG_A]: "@deepbook/core" };
  const rows = [
    row("2026-01-10T09:00:00Z", { calls: [`${PKG_A}::pool::swap_exact`] }),
    row("2026-01-11T09:30:00Z", { calls: [`${PKG_A}::pool::swap_exact`], coins: ["SUI", "USDC"] }),
    row("2026-01-12T23:30:00Z", { calls: [`${PKG_A}::pool::place_order`, `${PKG_B}::thing::do_it`], ok: false }),
    row("2026-03-01T14:00:00Z", { calls: [`${PKG_B}::thing::do_it`], gas: -500 }),
    row("2026-03-01T15:00:00Z"),
  ];

  it("counts the year", () => {
    const s = wrapped.summarise(rows, names);
    expect(s.total).toBe(5);
    expect(s.failed).toBe(1);
    expect(s.activeDays).toBe(4);
    expect(s.longestStreak).toBe(3);
    expect(s.months[0]).toBe(3);
    expect(s.months[2]).toBe(2);
    expect(s.busiestMonth).toBe(0);
    expect(s.busiestDay?.count).toBe(2);
    expect(new Date(s.busiestDay!.at).toISOString().slice(0, 10)).toBe("2026-03-01");
    expect(s.gas).toBe(4 * 1_000_000 - 500);
    expect(s.contracts).toBe(2);
    expect(s.first).toBe(at("2026-01-10T09:00:00Z"));
    expect(s.coins[0]).toEqual({ symbol: "SUI", count: 5 });
    expect(s.rhythm).toEqual({ morning: 2, afternoon: 2, evening: 1, night: 0 });
  });

  it("ranks apps by transactions, named or not, and gives each month its era", () => {
    const s = wrapped.summarise(rows, names);
    expect(s.apps[0]).toMatchObject({ name: "DeepBook", count: 3, module: "pool" });
    expect(s.apps[1]).toMatchObject({ name: null, pkg: PKG_B, count: 2, module: "thing" });
    expect(s.eras).toEqual([{ month: 0, app: "DeepBook", count: 3 }]);
    expect(s.persona).toBe("trader");
  });

  it("uses the viewer's clock", () => {
    // 23:30 UTC on the 12th is 00:30 on the 13th in Lagos: night, and no longer a 3-day run broken.
    const s = wrapped.summarise(rows, names, { offsetMinutes: 60 });
    expect(s.rhythm.night).toBe(1);
    expect(s.rhythm.evening).toBe(0);
    expect(s.activeDays).toBe(4);
  });

  it("names a busiest day or month only when one stands alone", () => {
    const tied = wrapped.summarise(["2026-03-03", "2026-05-03", "2026-05-03", "2026-11-28", "2026-11-28"].map((d) => row(`${d}T12:00:00Z`)));
    expect(tied.busiestDay).toBeNull();
    expect(tied.busiestMonth).toBeNull();
    const once = wrapped.summarise(["2026-03-03", "2026-05-03", "2026-05-04"].map((d) => row(`${d}T12:00:00Z`)));
    expect(once.busiestDay).toBeNull();
    expect(once.busiestMonth).toBe(4);
    expect(wrapped.summarise([row("2026-03-03T12:00:00Z")]).busiestMonth).toBeNull();
  });

  it("keeps the year's first and last hours at their own end of it", () => {
    const west = wrapped.summarise([row("2026-01-01T02:00:00Z"), row("2026-01-01T03:00:00Z")], {}, { offsetMinutes: -300 });
    expect(west.months[0]).toBe(2);
    expect(west.rhythm.evening).toBe(2);
    expect(new Date(west.busiestDay!.at - 300 * 60_000).toISOString().slice(0, 10)).toBe("2026-01-01");
    const east = wrapped.summarise([row("2026-12-31T23:10:00Z"), row("2026-12-31T23:30:00Z")], {}, { offsetMinutes: 60 });
    expect(east.months[11]).toBe(2);
    expect(east.rhythm.night).toBe(2);
  });

  it("follows the clocks where they change", () => {
    // London: an hour ahead in summer. 23:10 to 23:40 UTC on 30 June is already 1 July there.
    const london = (t: number) => (t > at("2026-03-29T01:00:00Z") && t < at("2026-10-25T01:00:00Z") ? 60 : 0);
    const s = wrapped.summarise(["2026-06-30T23:10:00Z", "2026-06-30T23:40:00Z", "2026-12-01T12:00:00Z"].map((d) => row(d)), {}, { offsetMinutes: london });
    expect(s.months[5]).toBe(0);
    expect(s.busiestMonth).toBe(6);
    expect(new Date(s.busiestDay!.at + 60 * 60_000).toISOString().slice(0, 10)).toBe("2026-07-01");
    expect(s.rhythm).toEqual({ morning: 0, afternoon: 1, evening: 0, night: 2 });
  });

  it("draws no conclusion from one swap", () => {
    const swap = { calls: [`${PKG_A}::pool::swap_exact`] };
    expect(wrapped.summarise([row("2026-05-05T05:00:00Z", swap)], names).persona).toBe("drifter");
    expect(wrapped.summarise(["01", "02", "03"].map((d) => row(`2026-05-${d}T09:00:00Z`, swap)), names).persona).toBe("trader");
  });

  it("gives an empty year a quiet answer, and a publisher the builder", () => {
    const empty = wrapped.summarise([]);
    expect(empty).toMatchObject({ total: 0, busiestMonth: null, busiestDay: null, first: null, persona: "drifter", apps: [], eras: [] });
    expect(wrapped.summarise([row("2026-05-05T05:00:00Z", { kind: "publish" })]).persona).toBe("builder");
  });

  it("picks the packages to name, most used first", () => {
    expect(wrapped.packagesToName(rows)).toEqual([PKG_A, PKG_B]);
  });
});

describe("wrapped: whose year", () => {
  it("reads an address or a SuiNS name, and nothing else", () => {
    expect(wrapped.parseWrappedInput(" 0xAB ")).toEqual({ address: "0x" + "0".repeat(62) + "ab" });
    expect(wrapped.parseWrappedInput("Alice.SUI")).toEqual({ name: "alice.sui" });
    expect(wrapped.parseWrappedInput("pay.alice.sui")).toEqual({ name: "pay.alice.sui" });
    expect(wrapped.parseWrappedInput("@alice")).toEqual({ name: "@alice" });
    expect(wrapped.parseWrappedInput("alice")).toBeNull();
    expect(wrapped.parseWrappedInput("alice.eth")).toBeNull();
    expect(wrapped.parseWrappedInput("a b.sui")).toBeNull();
  });

  const answer = (address: unknown) => (async () => new Response(JSON.stringify({ data: { address } }))) as unknown as typeof fetch;

  it("looks a name up, and keeps the name that was typed", async () => {
    const who = await wrapped.resolveWrappedOwner("alice.sui", { fetch: answer({ address: "0xab", defaultNameRecord: { domain: "other.sui" } }) });
    expect(who).toEqual({ address: "0x" + "0".repeat(62) + "ab", name: "alice.sui" });
    expect(await wrapped.resolveWrappedOwner("nobody.sui", { fetch: answer(null) })).toBeNull();
  });

  it("gives an address its default name, and still works when the lookup fails", async () => {
    expect((await wrapped.resolveWrappedOwner("0xab", { fetch: answer({ address: "0xab", defaultNameRecord: { domain: "alice.sui" } }) }))?.name).toBe("alice.sui");
    const down = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
    expect(await wrapped.resolveWrappedOwner("0xab", { fetch: down })).toEqual({ address: "0x" + "0".repeat(62) + "ab", name: null });
    await expect(wrapped.resolveWrappedOwner("alice.sui", { fetch: down })).rejects.toThrow();
  });
});
