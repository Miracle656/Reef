import { describe, expect, it } from "vitest";
import type { DeepBookCompatibleClient } from "@mysten/deepbook-v3";
import { swap, wallet } from "../index";
import { priceFromBook } from "../server";

const ME = "0x" + "a".repeat(64);
const mainnet = wallet.walletConfig("mainnet");
const USDC = mainnet.coins.find((c) => c.symbol === "USDC")!;
const USDSUI = mainnet.coins.find((c) => c.symbol === "USDSUI")!;
const SUI = mainnet.coins.find((c) => c.symbol === "SUI")!;
const bal = (coin: wallet.WalletCoin, total: bigint): wallet.WalletBalance => ({ coin, total, inCoins: total, inAddressBalance: 0n });

/** The trade alone. What goes to an inviter has tests of its own, at the end. */
const market = swap.swapMarket(mainnet)!;
const rules: swap.SwapRules = { step: 100_000_000n, smallest: 1_000_000_000n, feePpb: 250_000n }; // 0.1 SUI, 1 SUI, 0.025%
const sui = (n: string) => wallet.toBaseUnits(n, 9);

describe("what the wallet is worth", () => {
  it("adds SUI at its price to the dollar coins", () => {
    // 1.5005 SUI at $0.6529 = $0.97967645, plus $3.75
    const v = wallet.walletValue([bal(USDC, 1_500_000n), bal(USDSUI, 2_250_000n), bal(SUI, 1_500_500_000n)], { SUI: 652_900n });
    expect(v.dollars).toBe(3_750_000n);
    expect(v.priced).toEqual({ SUI: 979_676n }); // rounded down, never up
    expect(v.total).toBe(4_729_676n);
    expect(v.unpriced).toEqual([]);
  });

  it("is the user's case: only SUI in the wallet", () => {
    const v = wallet.walletValue([bal(USDC, 0n), bal(USDSUI, 0n), bal(SUI, 1_500_500_000n)], { SUI: 652_900n });
    expect(wallet.formatAmount(v.total, 6)).toBe("0.97");
    expect(v.dollars).toBe(0n);
  });

  it("leaves a coin with no price out of the total, and says which", () => {
    const held = bal(SUI, 2_000_000_000n);
    for (const prices of [{}, { SUI: undefined }, { SUI: 0n }, { SUI: -5n }]) {
      const v = wallet.walletValue([bal(USDC, 1_000_000n), held], prices);
      expect(v.total).toBe(1_000_000n);
      expect(v.unpriced).toEqual([held]);
      expect(v.priced).toEqual({});
    }
    // with no argument at all it is the dollar coins alone
    expect(wallet.walletValue([bal(USDC, 1_000_000n), held]).total).toBe(wallet.stableTotal([bal(USDC, 1_000_000n), held]));
  });

  it("doesn't call an empty balance unpriced", () => {
    const v = wallet.walletValue([bal(USDC, 0n), bal(SUI, 0n)], {});
    expect(v).toEqual({ total: 0n, dollars: 0n, priced: {}, unpriced: [] });
  });

  it("stays exact for large balances", () => {
    // 313,694.136543 SUI at $0.6529
    const v = wallet.walletValue([bal(SUI, 313_694_136_543_000n)], { SUI: 652_900n });
    expect(v.total).toBe(204_810_901_748n);
  });
});

describe("SUI's price from the order book", () => {
  it("is halfway between the best bid and the best ask", () => {
    expect(priceFromBook({ bid_prices: [0.65439, 0.65432], ask_prices: [0.65474, 0.65495] })).toBe(654_565n);
    expect(priceFromBook({ bid_prices: [0.999], ask_prices: [1.001] })).toBe(1_000_000n);
  });

  it("is nothing when the book can't be trusted", () => {
    expect(priceFromBook({ bid_prices: [], ask_prices: [0.66] })).toBeNull(); // nobody buying
    expect(priceFromBook({ bid_prices: [0.65], ask_prices: [] })).toBeNull(); // nobody selling
    expect(priceFromBook({ bid_prices: [0.5], ask_prices: [0.9] })).toBeNull(); // far apart
    expect(priceFromBook({ bid_prices: [0.7], ask_prices: [0.6] })).toBeNull(); // crossed
    expect(priceFromBook({ bid_prices: [0], ask_prices: [0.6] })).toBeNull();
    expect(priceFromBook({ bid_prices: [Number.NaN], ask_prices: [0.6] })).toBeNull();
    expect(priceFromBook({ bid_prices: [0.6], ask_prices: [Number.POSITIVE_INFINITY] })).toBeNull();
  });

  it("allows a gap of up to about 2 percent", () => {
    expect(priceFromBook({ bid_prices: [0.991], ask_prices: [1.009] })).toBe(1_000_000n); // 1.8% apart
    expect(priceFromBook({ bid_prices: [0.98], ask_prices: [1.02] })).toBeNull(); // 4% apart
  });
});

describe("the swap on offer", () => {
  it("is SUI to USDC on mainnet, and nothing on testnet", () => {
    expect(market).toMatchObject({ network: "mainnet", poolKey: "SUI_USDC", from: SUI, to: USDC });
    expect(market.deepType).toMatch(/::deep::DEEP$/);
    // testnet's DeepBook trades its own test dollar, not the wallet's test USDC
    expect(swap.swapMarket(wallet.walletConfig("testnet"))).toBeNull();
  });
});

describe("the least to accept", () => {
  it("is the quote less 1 percent, rounded down", () => {
    expect(swap.minOutFor(849_238n)).toBe(840_745n);
    expect(swap.minOutFor(1_000_000n)).toBe(990_000n);
    expect(swap.minOutFor(100n, 50n)).toBe(99n);
  });

  it("is never zero, so a swap can't be built that accepts nothing", () => {
    expect(swap.minOutFor(0n)).toBe(1n);
    expect(swap.minOutFor(1n)).toBe(1n);
  });
});

describe("what to hand the pool", () => {
  it("rounds what was typed down to a whole step", () => {
    expect(swap.sellable(rules, sui("1.4"))).toBe(sui("1.4"));
    expect(swap.sellable(rules, sui("1.45"))).toBe(sui("1.4"));
    expect(swap.sellable(rules, sui("1.4999"))).toBe(sui("1.4"));
    expect(swap.sellable(rules, sui("0.05"))).toBe(0n);
    expect(swap.sellable(rules, 0n)).toBe(0n);
    expect(swap.sellable(rules, -5n)).toBe(0n);
  });

  it("adds the pool's fee on top, so the whole quantity is sold", () => {
    // 1.4 SUI + 0.025% = 1.40035, plus one unit of slack
    expect(swap.offerFor(rules, sui("1.4"))).toBe(1_400_350_001n);
    expect(swap.offerFor(rules, sui("1"))).toBe(1_000_250_001n);
    // what the pool then sells: the offer with its fee taken out, down to a step
    for (const q of ["1", "1.4", "2.3", "100", "313694.1"]) {
      const quantity = sui(q);
      const sold = (swap.offerFor(rules, quantity) * 1_000_000_000n) / (1_000_000_000n + rules.feePpb);
      expect(sold - (sold % rules.step), q).toBe(quantity);
    }
  });
});

describe("checking an amount before asking the network", () => {
  const refuses = (check: () => unknown, text: RegExp) => {
    let err: unknown;
    try {
      check();
    } catch (e) {
      err = e;
    }
    expect(err, `expected a refusal matching ${text}`).toBeInstanceOf(wallet.WalletInputError);
    expect((err as Error).message).toMatch(text);
  };
  const check = (quantity: bigint, balance: bigint) => () => swap.checkSwapAmount(market, rules, quantity, balance);

  it("passes the user's case: 1.4 of 1.5005 SUI", () => {
    expect(check(sui("1.4"), sui("1.5005"))).not.toThrow();
    expect(check(sui("1"), sui("1.5005"))).not.toThrow(); // the minimum itself is fine: the fee is added on top
  });

  it("refuses nothing, too little, a part step, and more than there is", () => {
    refuses(check(0n, sui("5")), /Enter an amount/);
    refuses(check(-1n, sui("5")), /Enter an amount/);
    refuses(check(sui("0.5"), sui("5")), /The smallest swap is 1\.00 SUI/);
    refuses(check(sui("1.45"), sui("5")), /steps of 0\.10 SUI/);
    refuses(check(sui("6"), sui("5")), /You only have 5\.00 SUI/);
  });

  it("keeps the network fee back, and says how much can be swapped instead", () => {
    refuses(check(sui("1.5"), sui("1.5005")), /0\.05 SUI stays behind for the network fee, so the most you can swap is 1\.40 SUI/);
    // not enough for any swap once the fee is kept back
    refuses(check(sui("1"), sui("1.04")), /You need a little more SUI/);
  });

  it("works out the most that can be swapped", () => {
    expect(swap.maxSwap(rules, sui("1.5005"))).toBe(sui("1.4"));
    expect(swap.maxSwap(rules, sui("100"))).toBe(sui("99.9"));
    expect(swap.maxSwap(rules, sui("1.0503"))).toBe(sui("1")); // just enough: 1 + its fee + the reserve
    expect(swap.maxSwap(rules, sui("1.05025"))).toBe(0n); // one unit short of that
    expect(swap.maxSwap(rules, sui("1.05"))).toBe(0n);
    expect(swap.maxSwap(rules, sui("0.3"))).toBe(0n);
    expect(swap.maxSwap(rules, sui("0.05"))).toBe(0n);
    expect(swap.maxSwap(rules, 0n)).toBe(0n);
    // whatever it says can be swapped passes the check, and one step more does not
    for (const have of ["1.0503", "1.5005", "7", "313694.136543"]) {
      const most = swap.maxSwap(rules, sui(have));
      expect(check(most, sui(have)), have).not.toThrow();
      expect(check(most + rules.step, sui(have)), have).toThrow(wallet.WalletInputError);
    }
  });

  it("fills in a share of the balance for the 25% / 50% / Max buttons", () => {
    // a share of what is held, in whole steps
    expect(swap.swapShare(rules, sui("10"), 25n)).toBe(sui("2.5"));
    expect(swap.swapShare(rules, sui("10"), 50n)).toBe(sui("5"));
    expect(swap.swapShare(rules, sui("4.07"), 25n)).toBe(sui("1")); // 1.0175, down to a step
    // "Max" is the most that can be swapped, not the whole balance
    expect(swap.swapShare(rules, sui("10"), 100n)).toBe(swap.maxSwap(rules, sui("10")));
    expect(swap.swapShare(rules, sui("10"), 100n)).toBe(sui("9.9"));
    // a small wallet: a quarter or a half is under the 1 SUI minimum, so those buttons are off
    expect(swap.swapShare(rules, sui("1.5005"), 25n)).toBe(0n);
    expect(swap.swapShare(rules, sui("1.5005"), 50n)).toBe(0n);
    expect(swap.swapShare(rules, sui("1.5005"), 100n)).toBe(sui("1.4"));
    expect(swap.swapShare(rules, sui("3.9"), 25n)).toBe(0n); // 0.975, under the minimum
    // never more than can be swapped once the fees are kept back
    expect(swap.swapShare(rules, sui("1.14"), 99n)).toBe(sui("1"));
    // nothing to swap, or nothing asked for
    expect(swap.swapShare(rules, 0n, 100n)).toBe(0n);
    expect(swap.swapShare(rules, sui("1.05"), 100n)).toBe(0n);
    expect(swap.swapShare(rules, sui("10"), 0n)).toBe(0n);
    expect(swap.swapShare(rules, sui("10"), -25n)).toBe(0n);
    // whatever a button fills in passes the check
    for (const have of ["1.0503", "1.14", "1.5005", "2.2", "4", "7.77", "313694.136543"]) {
      for (const percent of [25n, 50n, 75n, 99n, 100n]) {
        const part = swap.swapShare(rules, sui(have), percent);
        if (part > 0n) expect(check(part, sui(have)), `${percent}% of ${have}`).not.toThrow();
      }
    }
  });

  it("turns what was typed into a quantity and what to hand over", () => {
    expect(swap.planSwap(market, rules, sui("1.4"), sui("1.5005"))).toEqual({ quantity: sui("1.4"), offer: 1_400_350_001n });
    // a part step is dropped, not refused
    expect(swap.planSwap(market, rules, sui("1.45"), sui("1.5005"))).toEqual({ quantity: sui("1.4"), offer: 1_400_350_001n });
    refuses(() => swap.planSwap(market, rules, 0n, sui("5")), /Enter an amount/);
    // under one step rounds to nothing: the message is about the minimum, not "enter an amount"
    refuses(() => swap.planSwap(market, rules, sui("0.05"), sui("5")), /The smallest swap is 1\.00 SUI/);
    refuses(() => swap.planSwap(market, rules, sui("0.99"), sui("5")), /The smallest swap is 1\.00 SUI/);
    refuses(() => swap.planSwap(market, rules, sui("1.5"), sui("1.5005")), /the most you can swap is 1\.40 SUI/);
  });
});

describe("the swap transaction", () => {
  // Building the commands needs no network: the pool and coin ids come from the SDK's own list.
  const db = swap.createSwapClient({} as DeepBookCompatibleClient, market, ME);
  const tx = swap.buildSwapTx(db, market, ME, sui("1.4"), 840_745n);
  const data = tx.getData();
  const commands = data.commands;
  const kinds = commands.map((c) => c.$kind);

  it("comes from the wallet, with the fee capped at the reserve", () => {
    expect(data.sender).toBe(ME);
    expect(BigInt(data.gasData.budget ?? 0)).toBe(swap.SWAP_FEE_RESERVE);
  });

  it("trades on the SUI/USDC pool with no DEEP offered", () => {
    const call = commands.find((c) => c.$kind === "MoveCall" && c.MoveCall.function === "swap_exact_base_for_quote");
    expect(call, "the pool's swap call").toBeDefined();
    if (call?.$kind !== "MoveCall") throw new Error("unreachable");
    expect(call.MoveCall.module).toBe("pool");
    expect(call.MoveCall.typeArguments).toEqual([expect.stringMatching(/::sui::SUI$/), USDC.type]);
  });

  it("puts unsold SUI back, clears the empty DEEP coin, and checks the minimum itself", () => {
    // ... the swap, MergeCoins(unsold into the gas coin), destroy_zero(DEEP), SplitCoins(minimum), MergeCoins(back), TransferObjects
    expect(kinds.slice(-5)).toEqual(["MergeCoins", "MoveCall", "SplitCoins", "MergeCoins", "TransferObjects"]);
    const [putBack, destroy, split, , transfer] = commands.slice(-5);
    if (putBack?.$kind !== "MergeCoins" || destroy?.$kind !== "MoveCall" || split?.$kind !== "SplitCoins" || transfer?.$kind !== "TransferObjects") {
      throw new Error("unexpected command shapes");
    }
    expect(putBack.MergeCoins.destination.$kind).toBe("GasCoin");
    expect(`${destroy.MoveCall.module}::${destroy.MoveCall.function}`).toBe("coin::destroy_zero");
    expect(destroy.MoveCall.typeArguments).toEqual([market.deepType]);
    // exactly one thing leaves the transaction for the wallet: the USDC
    expect(transfer.TransferObjects.objects).toHaveLength(1);
    expect(split.SplitCoins.coin).toEqual(transfer.TransferObjects.objects[0]);
  });

  it("can't be built without a minimum, or for nothing", () => {
    expect(() => swap.buildSwapTx(db, market, ME, sui("1.4"), 0n)).toThrow(/minimum/);
    expect(() => swap.buildSwapTx(db, market, ME, 0n, 1n)).toThrow(wallet.WalletInputError);
  });
});

describe("reading what a swap did", () => {
  const gas = { computationCost: "100000", storageCost: "3000000", storageRebate: "1200000" }; // net fee 1,900,000
  const SUI_LONG = "0x0000000000000000000000000000000000000000000000000000000000000002::sui::SUI";

  it("separates the trade from the network fee", () => {
    const out = swap.readSwapOutcome(
      market,
      ME,
      [
        { coinType: SUI_LONG, address: ME, amount: "-1302225000" }, // 1.300325 SUI traded + 0.0019 SUI fee
        { coinType: USDC.type, address: ME, amount: "848900" },
      ],
      gas,
    );
    expect(out).toEqual({ received: 848_900n, paid: 1_300_325_000n, fee: 1_900_000n });
  });

  it("handles a refund bigger than the fee (many small coins merged)", () => {
    const out = swap.readSwapOutcome(
      market,
      ME,
      [
        { coinType: "0x2::sui::SUI", address: ME, amount: "-1055432548" },
        { coinType: USDC.type, address: ME, amount: "849758" },
      ],
      { computationCost: "100000", storageCost: "70550800", storageRebate: "315543252" },
    );
    expect(out.fee).toBe(0n);
    expect(out.paid).toBe(1_300_325_000n);
    expect(out.received).toBe(849_758n);
  });

  it("ignores other people's balances and other coins", () => {
    const out = swap.readSwapOutcome(
      market,
      ME,
      [
        { coinType: SUI_LONG, address: "0x" + "b".repeat(64), amount: "999999999" },
        { coinType: USDSUI.type, address: ME, amount: "5000000" },
        { coinType: USDC.type, address: "0x" + "b".repeat(64), amount: "7000000" },
      ],
      gas,
    );
    expect(out).toEqual({ received: 0n, paid: 0n, fee: 1_900_000n });
  });

  it("reports a swap that did nothing as nothing received", () => {
    const out = swap.readSwapOutcome(market, ME, [{ coinType: SUI_LONG, address: ME, amount: "-1900000" }], gas);
    expect(out).toEqual({ received: 0n, paid: 0n, fee: 1_900_000n });
  });
});

describe("the swap the other way round: USDC for SUI", () => {
  const buy = swap.flipMarket(market);
  const usdc = (n: string) => wallet.toBaseUnits(n, 6);
  const ENOUGH_SUI = swap.SWAP_FEE_RESERVE;

  it("is the same pool with the coins changed over, and flips back", () => {
    expect(market.side).toBe("sell");
    expect(buy).toMatchObject({ side: "buy", poolKey: market.poolKey, from: USDC, to: SUI, deepType: market.deepType });
    expect(swap.swapMarket(mainnet, "buy")).toEqual(buy);
    expect(swap.flipMarket(buy)).toEqual(market);
    // the pool counts its steps in SUI whichever way the swap goes
    expect(swap.stepCoin(market)).toBe(SUI);
    expect(swap.stepCoin(buy)).toBe(SUI);
    expect(swap.swapMarket(wallet.walletConfig("testnet"), "buy")).toBeNull();
  });

  it("offers every dollar typed: the pool decides how much buys whole steps", () => {
    expect(swap.planSwap(buy, rules, usdc("2.5"), usdc("10"), ENOUGH_SUI)).toEqual({ quantity: usdc("2.5"), offer: usdc("2.5") });
    // all of it can go: the network fee isn't paid in dollars
    expect(swap.planSwap(buy, rules, usdc("10"), usdc("10"), ENOUGH_SUI).offer).toBe(usdc("10"));
  });

  it("refuses nothing, more than is held, and a wallet with no SUI for the network fee", () => {
    expect(() => swap.planSwap(buy, rules, 0n, usdc("10"), ENOUGH_SUI)).toThrow("Enter an amount");
    expect(() => swap.planSwap(buy, rules, usdc("10.01"), usdc("10"), ENOUGH_SUI)).toThrow("You only have 10.00 USDC");
    expect(() => swap.planSwap(buy, rules, usdc("5"), usdc("10"), ENOUGH_SUI - 1n)).toThrow(/network fee is paid in SUI.*0\.05 SUI/);
    expect(() => swap.planSwap(buy, rules, usdc("5"), usdc("10"), 0n)).toThrow(wallet.WalletInputError);
  });

  it("fills quick amounts in whole cents, and Max is everything", () => {
    expect(swap.quickAmount(buy, rules, usdc("10.555555"), 25n)).toBe(usdc("2.63"));
    expect(swap.quickAmount(buy, rules, usdc("10.555555"), 50n)).toBe(usdc("5.27"));
    expect(swap.quickAmount(buy, rules, usdc("10.555555"), 100n)).toBe(usdc("10.555555"));
    expect(swap.quickAmount(buy, rules, 0n, 50n)).toBe(0n);
    // selling SUI it is the old rule
    expect(swap.quickAmount(market, rules, sui("10"), 50n)).toBe(swap.swapShare(rules, sui("10"), 50n));
  });

  it("says what the smallest swap is when the dollars buy nothing", () => {
    expect(() => swap.checkQuote(buy, rules, { out: 0n, back: usdc("0.2") })).toThrow("That is too little: the smallest swap buys 1.00 SUI");
    expect(() => swap.checkQuote(market, rules, { out: 0n, back: sui("0.5") })).toThrow(/won't take that amount/);
    expect(() => swap.checkQuote(buy, rules, { out: sui("4.2"), back: 13_399n })).not.toThrow();
  });

  it("counts what the pool hands back as not spent", () => {
    const plan = { quantity: usdc("2.5"), offer: usdc("2.5") };
    expect(swap.swapTerms(buy, plan, { out: sui("4.2"), back: 13_399n })).toEqual({ spend: 2_486_601n, receive: sui("4.2"), least: sui("4.158"), forInviter: 0n });
    expect(swap.swapTerms(market, { quantity: sui("1.4"), offer: sui("1.40035") }, { out: 827_540n, back: 0n })).toEqual({ spend: sui("1.4"), receive: 827_540n, least: 819_264n, forInviter: 0n });
  });

  describe("its transaction", () => {
    const db = swap.createSwapClient({} as DeepBookCompatibleClient, buy, ME);
    const tx = swap.buildSwapTx(db, buy, ME, usdc("2.5"), sui("4.158"));
    const data = tx.getData();
    const commands = data.commands;

    it("comes from the wallet, with the fee capped at the reserve", () => {
      expect(data.sender).toBe(ME);
      expect(BigInt(data.gasData.budget ?? 0)).toBe(swap.SWAP_FEE_RESERVE);
    });

    it("trades on the same pool, dollars in, with no DEEP offered", () => {
      const call = commands.find((c) => c.$kind === "MoveCall" && c.MoveCall.function === "swap_exact_quote_for_base");
      if (call?.$kind !== "MoveCall") throw new Error("no swap call");
      expect(call.MoveCall.module).toBe("pool");
      expect(call.MoveCall.typeArguments).toEqual([expect.stringMatching(/::sui::SUI$/), USDC.type]);
      expect(commands.some((c) => c.$kind === "MoveCall" && c.MoveCall.function === "swap_exact_base_for_quote")).toBe(false);
    });

    it("clears the empty DEEP coin, checks the minimum itself, keeps the SUI and hands the unspent dollars back", () => {
      // ... the swap, destroy_zero(DEEP), SplitCoins(minimum), MergeCoins(back), MergeCoins(SUI into the wallet's SUI), TransferObjects(unspent USDC)
      expect(commands.map((c) => c.$kind).slice(-5)).toEqual(["MoveCall", "SplitCoins", "MergeCoins", "MergeCoins", "TransferObjects"]);
      const [destroy, split, , keep, transfer] = commands.slice(-5);
      if (destroy?.$kind !== "MoveCall" || split?.$kind !== "SplitCoins" || keep?.$kind !== "MergeCoins" || transfer?.$kind !== "TransferObjects") {
        throw new Error("unexpected command shapes");
      }
      expect(`${destroy.MoveCall.module}::${destroy.MoveCall.function}`).toBe("coin::destroy_zero");
      expect(destroy.MoveCall.typeArguments).toEqual([buy.deepType]);
      // the bought SUI is the coin the minimum is taken from, and it joins the wallet's own SUI
      expect(keep.MergeCoins.destination.$kind).toBe("GasCoin");
      expect(keep.MergeCoins.sources).toEqual([split.SplitCoins.coin]);
      // exactly one thing is sent to the wallet, and it isn't the SUI
      expect(transfer.TransferObjects.objects).toHaveLength(1);
      expect(transfer.TransferObjects.objects[0]).not.toEqual(split.SplitCoins.coin);
    });

    it("can't be built without a minimum, or for nothing", () => {
      expect(() => swap.buildSwapTx(db, buy, ME, usdc("2.5"), 0n)).toThrow(/minimum/);
      expect(() => swap.buildSwapTx(db, buy, ME, 0n, 1n)).toThrow(wallet.WalletInputError);
    });
  });

  it("reads what it did: the network fee comes out of the SUI received, not the dollars paid", () => {
    const out = swap.readSwapOutcome(
      buy,
      ME,
      [
        { coinType: "0x2::sui::SUI", address: ME, amount: "4198100000" }, // 4.2 SUI bought - 0.0019 SUI fee
        { coinType: USDC.type, address: ME, amount: "-2486601" },
        { coinType: USDC.type, address: "0x" + "b".repeat(64), amount: "2486601" },
      ],
      { computationCost: "100000", storageCost: "3000000", storageRebate: "1200000" },
    );
    expect(out).toEqual({ received: sui("4.2"), paid: 2_486_601n, fee: 1_900_000n });
  });
});

describe("the Sui Dollar market", () => {
  const usdsui = mainnet.coins.find((c) => c.symbol === "USDSUI")!;
  const sui = mainnet.coins.find((c) => c.symbol === "SUI")!;
  it("is the same swap against another book", () => {
    const sell = swap.swapMarket(mainnet, "sell", "USDSUI")!;
    expect(sell.poolKey).toBe("SUI_USDSUI");
    expect([sell.from, sell.to]).toEqual([sui, usdsui]);
    expect(swap.stepCoin(sell)).toEqual(sui);
    expect(swap.marketDollar(sell)).toEqual(usdsui);
    const buy = swap.flipMarket(sell);
    expect(buy).toEqual(swap.swapMarket(mainnet, "buy", "USDSUI"));
    expect(swap.marketDollar(buy)).toEqual(usdsui);
  });
  it("leaves the USDC market as it was", () => {
    expect(swap.swapMarket(mainnet)!.poolKey).toBe("SUI_USDC");
    expect(swap.marketDollar(swap.swapMarket(mainnet, "buy")!).symbol).toBe("USDC");
  });
  it("offers both dollars on mainnet and none on testnet", () => {
    expect(swap.swapDollars(mainnet).map((c) => c.symbol)).toEqual(["USDC", "USDSUI"]);
    expect(swap.swapDollars(wallet.walletConfig("testnet"))).toEqual([]);
    expect(swap.swapMarket(wallet.walletConfig("testnet"), "sell", "USDSUI")).toBeNull();
  });
  it("refuses a dollar it has no book for", () => {
    expect(swap.swapMarket(mainnet, "sell", "DOGE" as never)).toBeNull();
  });
});

describe("the inviter's part of a swap", () => {
  const POT = "0x" + "2".repeat(64);
  const sell = swap.swapMarket(mainnet, "sell", "USDC", POT)!;
  const buy = swap.flipMarket(sell);
  const usdc = (n: string) => wallet.toBaseUnits(n, 6);
  const LOTS = 1n << 80n;

  it("isn't there unless somebody brought whoever swaps: ReeF takes nothing for itself", () => {
    for (const side of ["sell", "buy"] as const) expect(swap.swapMarket(mainnet, side)!.inviters).toBeNull();
    const plan = swap.planSwap(swap.flipMarket(market), rules, usdc("2.5"), usdc("2.5"), swap.SWAP_FEE_RESERVE);
    expect(plan.offer).toBe(usdc("2.5"));
    expect(swap.swapTerms(market, { quantity: sui("1.4"), offer: sui("1.40035") }, { out: 827_540n, back: 0n })).toMatchObject({ receive: 827_540n, forInviter: 0n });
  });

  it("is half a percent of the dollars, as every page says", () => {
    expect(wallet.inviterPart(usdc("100"))).toBe(usdc("0.5"));
    expect(`${wallet.formatUnits(wallet.INVITER_BPS, 2)}%`).toBe(wallet.INVITER_SAID);
    // rounded down, so nobody pays more than that
    expect(wallet.inviterPart(827_540n)).toBe(4_137n);
    expect(wallet.inviterPart(199n)).toBe(0n);
    expect(wallet.inviterPart(0n)).toBe(0n);
    expect(wallet.inviterPart(-5n)).toBe(0n);
  });

  it("comes out of the dollars when SUI is sold, and out of the least as well", () => {
    const terms = swap.swapTerms(sell, { quantity: sui("1.4"), offer: sui("1.40035") }, { out: 827_540n, back: 0n });
    expect(terms).toEqual({ spend: sui("1.4"), receive: 823_403n, least: 819_264n - 4_137n, forInviter: 4_137n });
  });

  it("goes to the inviters' wallet when an invite brought whoever swaps, and in every other case nowhere", () => {
    expect(wallet.INVITERS_WALLET).toMatch(/^0x[0-9a-f]{64}$/);
    expect(wallet.invitersFor(true)).toBe(wallet.INVITERS_WALLET);
    expect(wallet.invitersFor(false)).toBeNull();
    expect(wallet.invitersFor(undefined)).toBeNull();
  });

  it("fits in the dollars typed when SUI is bought, and is on what was traded, not on what came back", () => {
    const plan = swap.planSwap(buy, rules, usdc("2.5"), usdc("2.5"), swap.SWAP_FEE_RESERVE);
    expect(plan).toEqual({ quantity: usdc("2.5"), offer: 2_487_562n });
    const terms = swap.swapTerms(buy, plan, { out: sui("4.1"), back: 60_000n });
    expect(terms).toEqual({ spend: 2_427_562n + 12_137n, receive: sui("4.1"), least: sui("4.059"), forInviter: 12_137n });
    // never more than was typed, whatever that is and however little comes back
    for (const typed of [1n, 7n, 199n, 200n, 201n, 999_999n, usdc("2.5"), usdc("10.555555"), usdc("123456.789012")]) {
      const { offer } = swap.planSwap(buy, rules, typed, typed, swap.SWAP_FEE_RESERVE);
      expect(swap.swapTerms(buy, { quantity: typed, offer }, { out: 1n, back: 0n }).spend, String(typed)).toBeLessThanOrEqual(typed);
    }
  });

  it("is left out of the rate: that is the market's own", () => {
    // 1.4 SUI for 0.84 dollars is 0.6 a SUI, with it and without it, both ways
    const sold = swap.swapTerms(sell, { quantity: sui("1.4"), offer: sui("1.40035") }, { out: usdc("0.84"), back: 0n });
    expect(swap.marketRate(sell, sold.spend, sold.receive, sold.forInviter)).toBe(usdc("0.6"));
    const bought = swap.swapTerms(buy, { quantity: usdc("1"), offer: usdc("0.9") }, { out: sui("1.4"), back: usdc("0.06") });
    expect(swap.marketRate(buy, bought.spend, bought.receive, bought.forInviter)).toBe(usdc("0.6"));
    expect(swap.marketRate(sell, 0n, 0n, 0n)).toBe(0n);
  });

  type Command = ReturnType<ReturnType<typeof swap.buildSwapTx>["getData"]>["commands"][number];
  const sendsFunds = (c: Command) => c.$kind === "MoveCall" && c.MoveCall.module === "coin" && c.MoveCall.function === "send_funds";
  /** who is sent how much, read back from a built transaction, and who else is handed anything */
  function paidOut(tx: ReturnType<typeof swap.buildSwapTx>) {
    const { commands, inputs } = tx.getData();
    const pure = (arg: { $kind: string; Input?: number } | undefined) => {
      const input = arg?.$kind === "Input" ? inputs[arg.Input!] : null;
      if (input?.$kind !== "Pure") throw new Error("not a plain value");
      return Buffer.from(input.Pure.bytes, "base64");
    };
    const address = (arg: Parameters<typeof pure>[0]) => `0x${pure(arg).toString("hex")}`;
    const paid = commands.filter(sendsFunds).map((c) => {
      if (c.$kind !== "MoveCall") throw new Error("unreachable");
      const [coin, to] = c.MoveCall.arguments;
      // cut out of what the pool paid, or taken from the wallet's own dollars
      const made = commands[coin?.$kind === "NestedResult" ? coin.NestedResult[0] : coin?.$kind === "Result" ? coin.Result : -1];
      const amount = made?.$kind === "SplitCoins" ? pure(made.SplitCoins.amounts[0]).readBigUInt64LE() : made?.$kind === "$Intent" ? BigInt(made.$Intent.data.balance as bigint) : null;
      return { to: address(to), type: c.MoveCall.typeArguments[0]!, amount };
    });
    return { paid, handed: commands.flatMap((c) => (c.$kind === "TransferObjects" ? [address(c.TransferObjects.address)] : [])) };
  }

  it("is paid inside the swap, all of it to the inviters' wallet and nothing to anybody else, both ways and in either dollar", () => {
    for (const dollar of ["USDC", "USDSUI"] as const) {
      for (const side of ["sell", "buy"] as const) {
        const m = swap.swapMarket(mainnet, side, dollar, POT)!;
        const db = swap.createSwapClient({} as DeepBookCompatibleClient, m, ME);
        const tx = swap.buildSwapTx(db, m, ME, side === "sell" ? sui("1.4") : usdc("2.5"), side === "sell" ? 815_127n : sui("4.1"), 4_137n);
        // everything else goes to whoever swaps
        expect(paidOut(tx), `${side} ${dollar}`).toEqual({ paid: [{ to: POT, type: swap.marketDollar(m).type, amount: 4_137n }], handed: [ME] });
      }
    }
  });

  it("raises what the pool must pay by as much, and still checks that the wallet gets its least", () => {
    const db = swap.createSwapClient({} as DeepBookCompatibleClient, sell, ME);
    const { commands, inputs } = swap.buildSwapTx(db, sell, ME, sui("1.4"), 815_127n, 4_137n).getData();
    const u64 = (arg: unknown) => {
      const a = arg as { $kind: string; Input?: number };
      const pure = a.$kind === "Input" ? inputs[a.Input!] : null;
      return pure?.$kind === "Pure" ? Buffer.from(pure.Pure.bytes, "base64").readBigUInt64LE() : null;
    };
    const trade = commands.find((c) => c.$kind === "MoveCall" && c.MoveCall.function === "swap_exact_base_for_quote");
    if (trade?.$kind !== "MoveCall") throw new Error("no trade");
    expect(trade.MoveCall.arguments.map(u64)).toContain(815_127n + 4_137n);
    // the last three: the least is taken out of what is left after it, put back, and all of it goes to the wallet
    const [floor, back, home] = commands.slice(-3);
    if (floor?.$kind !== "SplitCoins" || back?.$kind !== "MergeCoins" || home?.$kind !== "TransferObjects") throw new Error("unexpected command shapes");
    expect(floor.SplitCoins.amounts.map(u64)).toEqual([815_127n]);
    expect(home.TransferObjects.objects).toEqual([floor.SplitCoins.coin]);
    expect(commands.findIndex(sendsFunds)).toBeLessThan(commands.length - 3);
  });

  it("adds nothing at all to the swap of somebody nobody invited", () => {
    for (const side of ["sell", "buy"] as const) {
      const m = swap.swapMarket(mainnet, side)!;
      const db = swap.createSwapClient({} as DeepBookCompatibleClient, m, ME);
      expect(swap.buildSwapTx(db, m, ME, sui("1.4"), 1_000n).getData().commands.some(sendsFunds)).toBe(false);
      expect(() => swap.buildSwapTx(db, m, ME, sui("1.4"), 1_000n, 5n)).toThrow(/somewhere to go/);
    }
    expect(swap.planSwap(swap.swapMarket(mainnet, "buy")!, rules, usdc("2.5"), LOTS, LOTS).offer).toBe(usdc("2.5"));
  });

  it("stays with a market that is turned round", () => {
    expect(buy.inviters).toBe(POT);
    expect(swap.flipMarket(buy)).toEqual(sell);
  });
});
