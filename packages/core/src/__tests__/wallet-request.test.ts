import { describe, expect, it } from "vitest";
import { payRequest, wallet, type activity } from "../index";

const SHOP = "0x" + "b".repeat(64);
const mainnet = wallet.walletConfig("mainnet");
const USDC = mainnet.coins.find((c) => c.symbol === "USDC")!;
const SUI = mainnet.coins.find((c) => c.symbol === "SUI")!;
const usd = (n: string) => wallet.toBaseUnits(n, 6);

const item = (over: Partial<activity.ActivityItem>): activity.ActivityItem => ({
  digest: "d",
  at: 1_000,
  kind: "in",
  counterparty: null,
  changes: [{ symbol: "USDC", decimals: 6, amount: usd("12.5") }],
  ...over,
});

describe("a payment request link", () => {
  const req: payRequest.PayRequest = { to: SHOP, coin: USDC, amount: usd("12.5"), note: "Blue dress" };

  it("carries who, how much, which coin and what for, and reads back the same", () => {
    const url = payRequest.payRequestUrl("https://intodreef.xyz/", req);
    expect(url).toBe(`https://intodreef.xyz/wallet/pay?to=${SHOP}&coin=USDC&amount=12.5&for=Blue+dress`);
    expect(payRequest.parsePayRequest(new URL(url).searchParams, mainnet)).toEqual(req);
  });

  it("leaves the note out when there is none", () => {
    expect(payRequest.payRequestQuery({ ...req, note: "  " })).toBe(`to=${SHOP}&coin=USDC&amount=12.5`);
    expect(payRequest.parsePayRequest(`to=${SHOP}&coin=usdc&amount=3`, mainnet)).toEqual({ to: SHOP, coin: USDC, amount: usd("3"), note: null });
  });

  it.each([
    ["no address", `coin=USDC&amount=1`],
    ["a short address", `to=0xabc&coin=USDC&amount=1`],
    ["an Ethereum address", `to=0x${"a".repeat(40)}&coin=USDC&amount=1`],
    ["a coin the wallet doesn't hold", `to=${SHOP}&coin=DOGE&amount=1`],
    ["no amount", `to=${SHOP}&coin=USDC`],
    ["zero", `to=${SHOP}&coin=USDC&amount=0`],
    ["a negative amount", `to=${SHOP}&coin=USDC&amount=-5`],
    ["an amount with a comma", `to=${SHOP}&coin=USDC&amount=1,000`],
    ["an amount in e-notation", `to=${SHOP}&coin=USDC&amount=1e9`],
    ["more decimals than the coin has", `to=${SHOP}&coin=USDC&amount=1.0000001`],
    ["less than can be sent", `to=${SHOP}&coin=USDC&amount=0.001`],
    ["an absurd amount", `to=${SHOP}&coin=USDC&amount=1000001`],
  ])("refuses a link with %s", (_what, query) => {
    expect(() => payRequest.parsePayRequest(query, mainnet)).toThrow(wallet.WalletInputError);
  });

  it("asks for one thing: a link that could be read in two ways is none", () => {
    const id = "a".repeat(32);
    for (const query of [payRequest.payRequestQuery(req), `order=${id}`, `order=${id}&fbclid=abc`, `?to=${SHOP}&coin=USDC&amount=1&utm_source=x`]) expect(payRequest.asksOnce(query), query).toBe(true);
    for (const query of [
      `to=${SHOP}&coin=USDC&amount=900&amount=1`,
      `to=${SHOP}&to=${SHOP}&coin=USDC&amount=900`,
      // what Next.js hands its server as amount=1 while the browser still reads 900
      `to=${SHOP}&coin=USDC&amount=900&nxtPamount=1`,
      `to=${SHOP}&coin=USDC&amount=900&nxtIamount=1`,
      `order=${id}&order=x&to=${SHOP}&coin=USDC&amount=1`,
      `order=${id}&amount=1`,
    ])
      expect(payRequest.asksOnce(query), query).toBe(false);
  });

  it("makes the note one plain, short line", () => {
    expect(payRequest.tidyNote("  two\nlines\t here ")).toBe("two lines here");
    expect(payRequest.tidyNote("safe‮txet neddih")).toBe("safe txet neddih");
    expect(payRequest.tidyNote("​ \n")).toBeNull();
    expect(Array.from(payRequest.tidyNote("x".repeat(200))!).length).toBe(payRequest.PAY_NOTE_MAX);
    const parsed = payRequest.parsePayRequest(`to=${SHOP}&coin=USDC&amount=1&for=${encodeURIComponent("a\u0000b")}`, mainnet);
    expect(parsed.note).toBe("a b");
  });

  it("checks an amount typed into the request form", () => {
    expect(payRequest.requestAmount("12.50", USDC)).toBe(usd("12.5"));
    expect(() => payRequest.requestAmount("", USDC)).toThrow("Enter an amount");
    expect(() => payRequest.requestAmount("0", USDC)).toThrow("Enter an amount");
    expect(() => payRequest.requestAmount("0.001", USDC)).toThrow("smallest amount");
    expect(() => payRequest.requestAmount("abc", USDC)).toThrow(wallet.WalletInputError);
  });

  it("reads as dollars for a dollar coin", () => {
    expect(payRequest.requestAmountText(USDC, usd("1250"))).toBe("$1,250.00");
    expect(payRequest.requestAmountText(SUI, wallet.toBaseUnits("1.5", 9))).toBe("1.5 SUI");
  });
});

describe("a scanned code", () => {
  it("is a request only when it is a pay link that checks out", () => {
    const query = `to=${SHOP}&coin=USDC&amount=12.5`;
    expect(payRequest.payRequestFromScan(`https://intodreef.xyz/wallet/pay?${query}&for=Tea`, mainnet)).toBe(`${query}&for=Tea`);
    // another site's copy of the link still opens here, checked again
    expect(payRequest.payRequestFromScan(`http://localhost:3111/wallet/pay/?${query}`, mainnet)).toBe(query);
    expect(payRequest.payRequestFromScan(`https://intodreef.xyz/wallet/send?${query}`, mainnet)).toBeNull();
    expect(payRequest.payRequestFromScan(`https://intodreef.xyz/wallet/pay?to=0xabc&coin=USDC&amount=1`, mainnet)).toBeNull();
    expect(payRequest.payRequestFromScan(SHOP, mainnet)).toBeNull();
    expect(payRequest.payRequestFromScan(`javascript:alert(1)//wallet/pay?${query}`, mainnet)).toBeNull();
  });
});

describe("knowing a request was paid", () => {
  it("goes by the balance growing by at least what was asked", () => {
    expect(payRequest.balanceSays(usd("3"), usd("15.5"), usd("12.5"))).toBe("paid");
    // $20 from a friend is not the customer's $12.50
    expect(payRequest.balanceSays(usd("3"), usd("23"), usd("12.5"))).toBe("more");
    expect(payRequest.balanceSays(usd("3"), usd("15.49"), usd("12.5"))).toBeNull();
    expect(payRequest.balanceSays(usd("3"), usd("1"), usd("12.5"))).toBeNull();
  });

  it("finds the payment: money in, this coin, this amount, after the request went up", () => {
    const req = { coin: USDC, amount: usd("12.5") };
    const items = [
      item({ digest: "later", at: 3_000 }),
      item({ digest: "first", at: 2_000 }),
      item({ digest: "before", at: 500 }),
      item({ digest: "other-amount", at: 2_500, changes: [{ symbol: "USDC", decimals: 6, amount: usd("12") }] }),
      item({ digest: "sent", at: 2_500, kind: "out", changes: [{ symbol: "USDC", decimals: 6, amount: -usd("12.5") }] }),
      item({ digest: "no-time", at: null }),
    ];
    expect(payRequest.findPayment(items, req, 1_000)?.digest).toBe("first");
    expect(payRequest.findPayment(items, req, 5_000)).toBeNull();
    expect(payRequest.findPayment(items, { coin: SUI, amount: usd("12.5") }, 1_000)).toBeNull();
  });
});

describe("the day's takings", () => {
  it("adds up dollars received, and nothing else", () => {
    const items = [
      item({ at: 2_000 }),
      item({ at: 3_000, changes: [{ symbol: "USDSUI", decimals: 6, amount: usd("7.25") }] }),
      item({ at: 3_500, changes: [{ symbol: "SUI", decimals: 9, amount: 5_000_000_000n }] }), // not dollars
      item({ at: 4_000, kind: "swap", changes: [{ symbol: "USDC", decimals: 6, amount: usd("50") }] }), // not a sale
      item({ at: 4_500, kind: "out", changes: [{ symbol: "USDC", decimals: 6, amount: -usd("9") }] }),
      item({ at: 100 }), // yesterday
    ];
    expect(payRequest.takings(items, mainnet.coins, 1_000)).toEqual({ total: usd("19.75"), count: 2 });
    expect(payRequest.takings([], mainnet.coins, 0)).toEqual({ total: 0n, count: 0 });
  });
});
