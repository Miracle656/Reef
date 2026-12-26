import { describe, expect, it } from "vitest";
import * as cashout from "../cashout/index";

const PAID_AT = new Date(2026, 11, 13, 9, 14, 50).getTime();

function order(over: Partial<cashout.CashoutOrderView> = {}): cashout.CashoutOrderView {
  return {
    id: "7c2a19f4-9b4d-4c2e-9f11-0a1b2c3d4e5f",
    status: "paid",
    coin: "usdc",
    coinType: "0x1::usdc::USDC",
    depositAddress: "0x" + "d".repeat(64),
    amountStable: "15000000",
    amountNgn: "22312.50",
    rate: "1487.5",
    bankName: "OPay",
    accountName: "CHIDINMA OKAFOR",
    accountNumberMasked: "******4471",
    depositDigest: "9UaN13guxdbdKgTEe6KGLYMd2RPQQDETFEvx4PFrogL5",
    createdAtMs: new Date(2026, 11, 13, 9, 14, 2).getTime(),
    expiresAtMs: new Date(2026, 11, 13, 9, 24, 2).getTime(),
    updatedAtMs: PAID_AT,
    depositAtMs: PAID_AT - 48_000,
    paidAtMs: PAID_AT,
    settledNgn: null,
    ...over,
  };
}

describe("a paid receipt", () => {
  const r = cashout.receiptOf(order());

  it("says naira first, with the dollars and rate below", () => {
    expect(r).toMatchObject({
      tone: "paid",
      stamp: "SETTLED",
      note: null,
      naira: "₦22,312.50",
      nairaWhole: "₦22,312",
      nairaKobo: ".50",
      paidLabel: "You paid",
      dollars: "$15.00 USDC",
      rate: "$1 = ₦1,487.50",
      account: "•••• 4471",
      bank: "OPay",
      name: "Chidinma Okafor",
      date: "13 Dec 2026, 9:14 AM",
      day: "13 Dec 2026",
      reference: "RF-7C2A-19F4",
      canShare: true,
    });
    expect(r.took).toEqual({ short: "48s", long: "48 seconds" });
  });

  it("shows the naira that really went out when the provider reports it", () => {
    expect(cashout.receiptOf(order({ settledNgn: "22000.00" })).naira).toBe("₦22,000.00");
  });

  it("gives no time when the payment wasn't seen as it happened", () => {
    expect(cashout.receiptOf(order({ paidAtMs: null })).took).toBeNull();
    expect(cashout.receiptOf(order({ depositAtMs: null })).took).toBeNull();
    // the deposit was only reported after the payout was seen
    expect(cashout.receiptOf(order({ depositAtMs: PAID_AT + 1000 })).took).toBeNull();
  });

  it("gives no time when an older server sends none", () => {
    const old = order() as Partial<cashout.CashoutOrderView>;
    delete old.paidAtMs;
    delete old.settledNgn;
    expect(cashout.receiptOf(old as cashout.CashoutOrderView)).toMatchObject({ took: null, naira: "₦22,312.50" });
  });

  it("rounds longer waits to minutes and hours", () => {
    expect(cashout.receiptOf(order({ depositAtMs: PAID_AT - 1_000 })).took?.long).toBe("1 second");
    expect(cashout.receiptOf(order({ depositAtMs: PAID_AT - 200_000 })).took).toEqual({ short: "3m", long: "3 minutes" });
    expect(cashout.receiptOf(order({ depositAtMs: PAID_AT - 7_200_000 })).took).toEqual({ short: "2h", long: "2 hours" });
  });
});

describe("a receipt for money that hasn't arrived", () => {
  it.each(["awaiting_deposit", "processing"] as const)("%s is pending and can't be shared", (status) => {
    expect(cashout.receiptOf(order({ status }))).toMatchObject({ tone: "pending", stamp: "PENDING", canShare: false, took: null });
  });

  it("doesn't claim dollars were sent before they were", () => {
    expect(cashout.receiptOf(order({ status: "awaiting_deposit", depositDigest: null }))).toMatchObject({ paidLabel: "You were sending", note: "Waiting for your dollars" });
    expect(cashout.receiptOf(order({ status: "processing" }))).toMatchObject({ paidLabel: "You sent", note: "Your dollars arrived. Paying your bank." });
  });

  it("says a failed payout's dollars are coming back", () => {
    expect(cashout.receiptOf(order({ status: "failed" }))).toMatchObject({ tone: "failed", stamp: "FAILED", paidLabel: "You sent", note: "Your $15.00 is coming back", canShare: false });
  });

  it("says nothing left the wallet only when nothing did", () => {
    expect(cashout.receiptOf(order({ status: "expired", depositDigest: null }))).toMatchObject({
      tone: "expired",
      stamp: "EXPIRED",
      paidLabel: "You were sending",
      note: "Your dollars never left",
    });
    const stranded = cashout.receiptOf(order({ status: "expired" }));
    expect(stranded.paidLabel).toBe("You sent");
    expect(stranded.note).toBe("Your transfer went out but wasn't matched in time. Contact support with this reference.");
  });
});

describe("the share picture's words", () => {
  const text = (c: cashout.ShareCard) => c.words.map((w) => w.text).join(" ");

  it("is one sentence, with the money and the time picked out", () => {
    const card = cashout.shareCardOf(order(), { hideMoney: false })!;
    expect(text(card)).toBe("₦22,312.50 went to Chidinma Okafor at OPay in 48 seconds.");
    expect(card.words.filter((w) => w.strong).map((w) => w.text)).toEqual(["₦22,312.50", "48 seconds."]);
    expect(card.facts).toEqual([
      ["Paid with", "$15.00"],
      ["Rate", "₦1,487.50"],
      ["Account", "•••• 4471"],
    ]);
    expect(card.mark).toBe("48s");
  });

  it("leaves out the dollars and rate when asked", () => {
    expect(cashout.shareCardOf(order(), { hideMoney: true })!.facts).toEqual([
      ["Bank", "OPay"],
      ["Account", "•••• 4471"],
    ]);
  });

  it("drops the time when it isn't known", () => {
    const card = cashout.shareCardOf(order({ paidAtMs: null }), { hideMoney: false })!;
    expect(text(card)).toBe("₦22,312.50 went to Chidinma Okafor at OPay.");
    expect(card.mark).toBe("₦");
  });

  it("is only made for money that arrived", () => {
    for (const status of ["awaiting_deposit", "processing", "failed", "expired"] as const) {
      expect(cashout.shareCardOf(order({ status }), { hideMoney: false })).toBeNull();
    }
  });
});

describe("kept receipts", () => {
  const address = "0x" + "d".repeat(64);

  it("are found by the one-time address a cash-out paid", () => {
    expect(cashout.keepReceipts({}, [order()])[address]?.id).toBe(order().id);
  });

  it("are replaced by a newer copy, never by an older one", () => {
    const paid = cashout.keepReceipts({}, [order()]);
    const after = cashout.keepReceipts(paid, [order({ status: "processing", updatedAtMs: PAID_AT - 1000 })]);
    expect(after[address]?.status).toBe("paid");
  });

  it("are capped, dropping the oldest", () => {
    const at = (i: number) => "0x" + i.toString(16).padStart(64, "0");
    const many = Array.from({ length: 70 }, (_, i) => order({ depositAddress: at(i + 1), createdAtMs: i }));
    const kept = cashout.keepReceipts({}, many);
    expect(Object.keys(kept)).toHaveLength(60);
    expect(kept[at(1)]).toBeUndefined();
    expect(kept[at(70)]).toBeDefined();
  });

  it("name the list line after who was paid", () => {
    expect(cashout.receiptRow(order())).toEqual({ title: "To Chidinma Okafor", sub: "OPay •••• 4471 · Paid", naira: "₦22,312.50", dollars: "−$15.00" });
    expect(cashout.receiptRow(order({ status: "failed" })).sub).toBe("OPay •••• 4471 · Failed");
  });
});

describe("the share picture's colours", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };

  it.each(["light", "dark"] as const)("%s rises in the reef colour and keeps its words readable", (tone) => {
    const c = cashout.SHARE_PICTURE[tone];
    expect(c.glow[0]).toBe("#18c2c2");
    for (const text of [c.ink, c.strong, c.soft]) expect(contrast(text, c.ground)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the picture as a PDF", () => {
  // just enough of a JPEG: start, an APP0 segment, the frame header with its size, end
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x05, 0x46, 0x04, 0x38, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  const pdf = cashout.pdfOfPicture(jpeg);
  const text = Array.from(pdf, (b) => String.fromCharCode(b)).join("");

  it("is one page the shape of the picture, holding it untouched", () => {
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text.endsWith("%%EOF\n")).toBe(true);
    expect(text).toContain("/Count 1");
    expect(text).toContain("/MediaBox [0 0 540 675]");
    expect(text).toContain("/Width 1080 /Height 1350");
    expect(text).toContain(`stream\n${String.fromCharCode(...jpeg)}\nendstream`);
  });

  it("points at each of its objects, so a reader can open it", () => {
    const table = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(table, table + 4)).toBe("xref");
    const offsets = [...text.slice(table).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(5);
    offsets.forEach((at, i) => expect(text.slice(at).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });

  it("refuses what isn't a JPEG", () => {
    expect(() => cashout.pdfOfPicture(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow("Not a JPEG");
  });
});
