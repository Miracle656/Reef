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
    expect(s.eras).toEqual([{ month: 0, app: "DeepBook" }]);
    expect(s.persona).toBe("trader");
  });

  it("uses the viewer's clock", () => {
    // 23:30 UTC on the 12th is 00:30 on the 13th in Lagos: night, and no longer a 3-day run broken.
    const s = wrapped.summarise(rows, names, { offsetMinutes: 60 });
    expect(s.rhythm.night).toBe(1);
    expect(s.rhythm.evening).toBe(0);
    expect(s.activeDays).toBe(4);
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
