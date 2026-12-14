import { describe, expect, it } from "vitest";
import * as cashout from "../cashout/index";

const SENDER = "0x3f9a" + "0".repeat(56) + "c21e";

function item(over: Partial<cashout.ReceivedItem> = {}): cashout.ReceivedItem {
  return {
    digest: "9UaN13guxdbdKgTEe6KGLYMd2RPQQDETFEvx4PFrogL5",
    at: new Date(2026, 11, 14, 14, 32).getTime(),
    kind: "in",
    changes: [{ symbol: "USDC", decimals: 6, amount: 120_000_000n }],
    counterparty: SENDER,
    ...over,
  };
}
const open = { senderName: null, hideSender: false };

describe("money received", () => {
  it("says how much, when and from whom", () => {
    expect(cashout.receivedCardOf(item(), { ...open, senderName: "tunde.sui" })).toEqual({
      whole: "$120",
      cents: ".00",
      coin: "USDC",
      date: "14 Dec 2026, 2:32 PM",
      from: "tunde.sui",
      reference: "9UaN13gu…FrogL5",
      summary: "$120.00 USDC came in from tunde.sui",
      fileStem: "received-9uan13gu",
    });
  });

  it("shows the short address of a sender with no name", () => {
    expect(cashout.receivedCardOf(item(), open)!.from).toBe("0x3f9a…c21e");
  });

  it("hides the sender, and the transaction that would give them away", () => {
    const card = cashout.receivedCardOf(item(), { senderName: "tunde.sui", hideSender: true })!;
    expect(card).toMatchObject({ from: null, reference: null, summary: "$120.00 USDC came in" });
    expect(JSON.stringify(card)).not.toMatch(/tunde|3f9a|FrogL5/i);
  });

  it("copes with no single sender and no time", () => {
    expect(cashout.receivedCardOf(item({ counterparty: null, at: null }), open)).toMatchObject({ from: null, date: null });
  });

  it("reads amounts as the phone holds them, with thousands marked and small change kept", () => {
    const card = cashout.receivedCardOf(item({ changes: [{ symbol: "USDSUI", decimals: 6, amount: "1250000010001" }] }), open)!;
    expect(card).toMatchObject({ whole: "$1,250,000", cents: ".010001", coin: "USDSUI" });
  });

  it("is only made for dollars that came in", () => {
    expect(cashout.receivedCardOf(item({ kind: "out" }), open)).toBeNull();
    expect(cashout.receivedCardOf(item({ kind: "swap" }), open)).toBeNull();
    expect(cashout.receivedCardOf(item({ changes: [{ symbol: "SUI", decimals: 9, amount: 5n }] }), open)).toBeNull();
    expect(cashout.receivedCardOf(item({ changes: [] }), open)).toBeNull();
  });
});
