import { describe, expect, it } from "vitest";
import { earn, wallet } from "../index";

const ME = "0x" + "a".repeat(64);
const NAVI = "0x" + "b".repeat(64);
const mainnet = wallet.walletConfig("mainnet");
const USDC = mainnet.coins.find((c) => c.symbol === "USDC")!;
const USDSUI = mainnet.coins.find((c) => c.symbol === "USDSUI")!;
const SUI = mainnet.coins.find((c) => c.symbol === "SUI")!;
const usd = (n: string) => wallet.toBaseUnits(n, 6);
const change = (address: string, coin: wallet.WalletCoin | string, amount: bigint) => ({ address, coinType: typeof coin === "string" ? coin : coin.type, amount: amount.toString() });
const refused = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("expected a refusal");
};

describe("earn: what it is offered on", () => {
  it("is the dollar coins on mainnet, and nothing on testnet", () => {
    expect(earn.earnCoins(mainnet).map((c) => c.symbol)).toEqual(["USDC", "USDSUI"]);
    expect(earn.earnCoins(wallet.walletConfig("testnet"))).toEqual([]);
  });
});

describe("earn: amounts", () => {
  it("accepts an amount the wallet can cover, down to a cent", () => {
    expect(() => earn.checkEarnAmount("deposit", USDC, usd("5"), usd("5"))).not.toThrow();
    expect(() => earn.checkEarnAmount("withdraw", USDC, usd("0.01"), usd("3"))).not.toThrow();
  });

  it("refuses nothing, under a cent, and more than there is, in words that fit the action", () => {
    expect(refused(() => earn.checkEarnAmount("deposit", USDC, 0n, usd("5")))).toMatch(/Enter an amount/);
    expect(refused(() => earn.checkEarnAmount("deposit", USDC, 9_999n, usd("5")))).toMatch(/smallest amount is 0\.01 USDC/);
    expect(refused(() => earn.checkEarnAmount("deposit", USDC, usd("6"), usd("5")))).toMatch(/You only have 5\.00 USDC$/);
    expect(refused(() => earn.checkEarnAmount("withdraw", USDC, usd("6"), usd("5")))).toMatch(/You only have 5\.00 USDC deposited/);
  });

  it("reads NAVI's 9-decimal figure into the coin's own units", () => {
    // seen on mainnet: "60328333" for 0.060328 USDC
    expect(earn.suppliedFromNavi("60328333", 6)).toBe(60_328n);
    expect(earn.suppliedFromNavi("1000000000", 6)).toBe(1_000_000n);
    expect(earn.suppliedFromNavi("1500000000", 9)).toBe(1_500_000_000n);
    expect(earn.suppliedFromNavi("0", 6)).toBe(0n);
    expect(earn.suppliedFromNavi("not a number", 6)).toBe(0n);
    expect(earn.suppliedFromNavi("-5", 6)).toBe(0n);
  });
});

describe("earn: the check before signing", () => {
  it("passes a deposit that takes exactly the amount and a small fee", () => {
    const out = earn.checkEarnOutcome(ME, "deposit", USDC, usd("5"), [change(ME, USDC, -usd("5")), change(ME, SUI, -3_000_000n), change(NAVI, USDC, usd("5"))]);
    expect(out).toEqual({ moved: usd("5"), fee: 3_000_000n });
  });

  it("passes a withdrawal that brings the amount back, a touch less at most, and reports what really came", () => {
    expect(earn.checkEarnOutcome(ME, "withdraw", USDC, usd("5"), [change(ME, USDC, usd("5")), change(ME, SUI, -4_000_000n)])).toEqual({ moved: usd("5"), fee: 4_000_000n });
    expect(earn.checkEarnOutcome(ME, "withdraw", USDC, usd("5"), [change(ME, USDC, 4_999_000n)]).moved).toBe(4_999_000n);
    // a fee refunded in full shows as no fee
    expect(earn.checkEarnOutcome(ME, "withdraw", USDC, usd("5"), [change(ME, USDC, usd("5")), change(ME, SUI, 2_000_000n)]).fee).toBe(0n);
  });

  it("lets a reward arrive", () => {
    const out = earn.checkEarnOutcome(ME, "withdraw", USDSUI, usd("2"), [change(ME, USDSUI, usd("2")), change(ME, "0x549e8b69270defbfafd4f94e17ec44cdbdd99820b33bda2278dea3b9a32d3f55::cert::CERT", 12_345n)]);
    expect(out.moved).toBe(usd("2"));
  });

  it("refuses a deposit that takes a different amount, or none", () => {
    for (const taken of [usd("5.01"), usd("4.99"), 0n]) {
      expect(refused(() => earn.checkEarnOutcome(ME, "deposit", USDC, usd("5"), [change(ME, USDC, -taken)]))).toMatch(/wasn't signed/);
    }
    expect(refused(() => earn.checkEarnOutcome(ME, "deposit", USDC, usd("5"), []))).toMatch(/wasn't signed/);
  });

  it("refuses a withdrawal that brings back too little, nothing, or takes money out", () => {
    expect(refused(() => earn.checkEarnOutcome(ME, "withdraw", USDC, usd("5"), [change(ME, USDC, usd("4.9"))]))).toMatch(/wasn't signed/);
    expect(refused(() => earn.checkEarnOutcome(ME, "withdraw", USDC, usd("5"), []))).toMatch(/wasn't signed/);
    expect(refused(() => earn.checkEarnOutcome(ME, "withdraw", USDC, usd("5"), [change(ME, USDC, -usd("5"))]))).toMatch(/wasn't signed/);
  });

  it("refuses anything else leaving the wallet: another coin, an unknown coin, or a fee that is too big", () => {
    const base = [change(ME, USDC, -usd("5"))];
    expect(refused(() => earn.checkEarnOutcome(ME, "deposit", USDC, usd("5"), [...base, change(ME, USDSUI, -1n)]))).toMatch(/wasn't signed/);
    expect(refused(() => earn.checkEarnOutcome(ME, "deposit", USDC, usd("5"), [...base, change(ME, "0x2::other::COIN", -1n)]))).toMatch(/wasn't signed/);
    expect(refused(() => earn.checkEarnOutcome(ME, "deposit", USDC, usd("5"), [...base, change(ME, SUI, -(earn.EARN_MAX_FEE + 1n))]))).toMatch(/wasn't signed/);
    expect(() => earn.checkEarnOutcome(ME, "deposit", USDC, usd("5"), [...base, change(ME, SUI, -earn.EARN_MAX_FEE)])).not.toThrow();
  });

  it("looks only at this wallet's lines, however its address is written", () => {
    const out = earn.checkEarnOutcome(ME.toUpperCase().replace("0X", "0x"), "deposit", USDC, usd("1"), [
      change(ME, USDC, -usd("1")),
      change(NAVI, USDSUI, -usd("900")),
    ]);
    expect(out.moved).toBe(usd("1"));
  });
});
