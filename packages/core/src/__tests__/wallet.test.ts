// (SuiNS recipient tests are at the end of this file.)
import { describe, expect, it } from "vitest";
import { Transaction } from "@mysten/sui/transactions";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { wallet } from "../index";

const ME = "0x" + "a".repeat(64);
const YOU = "0x" + "b".repeat(64);
const mainnet = wallet.walletConfig("mainnet");
const USDC = mainnet.coins.find((c) => c.symbol === "USDC")!;
const USDSUI = mainnet.coins.find((c) => c.symbol === "USDSUI")!;
const SUI = mainnet.coins.find((c) => c.symbol === "SUI")!;

describe("wallet config", () => {
  it("mainnet carries the two gasless dollars and SUI", () => {
    expect(mainnet.fullnodeUrl).toBe("https://fullnode.mainnet.sui.io:443");
    expect(mainnet.coins.map((c) => c.symbol)).toEqual(["USDC", "USDSUI", "SUI"]);
    expect(USDC).toMatchObject({ type: wallet.MAINNET_USDC_TYPE, decimals: 6, gasless: true, stable: true });
    expect(USDSUI).toMatchObject({ type: wallet.MAINNET_USDSUI_TYPE, decimals: 6, gasless: true, stable: true });
    expect(SUI).toMatchObject({ type: "0x2::sui::SUI", decimals: 9, gasless: false, stable: false });
  });

  it("testnet uses Circle's test USDC, never a mainnet coin type", () => {
    const t = wallet.walletConfig("testnet");
    expect(t.fullnodeUrl).toBe("https://fullnode.testnet.sui.io:443");
    expect(t.coins.map((c) => c.type)).toEqual([wallet.TESTNET_USDC_TYPE, "0x2::sui::SUI"]);
  });

  it("only mainnet/testnet switch the wallet on", () => {
    expect(wallet.parseWalletNetwork("mainnet")).toBe("mainnet");
    expect(wallet.parseWalletNetwork(" Testnet ")).toBe("testnet");
    for (const off of [undefined, "", "devnet", "on", "1"]) expect(wallet.parseWalletNetwork(off)).toBeNull();
  });
});

describe("amounts", () => {
  it("parses decimal strings exactly", () => {
    expect(wallet.toBaseUnits("12.5", 6)).toBe(12_500_000n);
    expect(wallet.toBaseUnits("0.01", 6)).toBe(10_000n);
    expect(wallet.toBaseUnits("1,234.56", 6)).toBe(1_234_560_000n);
    expect(wallet.toBaseUnits(".5", 6)).toBe(500_000n);
    expect(wallet.toBaseUnits("5.", 6)).toBe(5_000_000n);
    expect(wallet.toBaseUnits(" 7 ", 9)).toBe(7_000_000_000n);
    // a value floats get wrong: 0.1 + 0.2
    expect(wallet.toBaseUnits("0.3", 6)).toBe(wallet.toBaseUnits("0.1", 6) + wallet.toBaseUnits("0.2", 6));
    // far past Number.MAX_SAFE_INTEGER
    expect(wallet.toBaseUnits("123456789012345678.123456", 6)).toBe(123_456_789_012_345_678_123_456n);
  });

  it("refuses anything that isn't a plain amount, instead of guessing", () => {
    for (const bad of ["", " ", ".", "abc", "1.2.3", "-1", "+1", "1e3", "0x10", "1 000"]) {
      expect(() => wallet.toBaseUnits(bad, 6), bad).toThrow();
    }
  });

  it("refuses extra decimal places rather than rounding money", () => {
    expect(() => wallet.toBaseUnits("0.1234567", 6)).toThrow(/at most 6 decimal places/);
    expect(wallet.toBaseUnits("0.123456", 6)).toBe(123_456n);
  });

  it("formats exactly and round-trips", () => {
    expect(wallet.formatUnits(12_500_000n, 6)).toBe("12.5");
    expect(wallet.formatUnits(10_000n, 6)).toBe("0.01");
    expect(wallet.formatUnits(0n, 6)).toBe("0");
    expect(wallet.formatUnits(-1_500_000n, 6)).toBe("-1.5");
    for (const s of ["0.000001", "1", "999999.999999", "42.42"]) {
      expect(wallet.formatUnits(wallet.toBaseUnits(s, 6), 6)).toBe(s);
    }
  });

  it("displays with separators, rounding DOWN so it never overstates a balance", () => {
    expect(wallet.formatAmount(1_234_567_890n, 6)).toBe("1,234.56");
    expect(wallet.formatAmount(1_999_999n, 6)).toBe("1.99");
    expect(wallet.formatAmount(0n, 6)).toBe("0.00");
    expect(wallet.formatAmount(5_000_000n, 6)).toBe("5.00");
    expect(wallet.formatAmount(1_500_000n, 6)).toBe("1.50");
    expect(wallet.formatAmount(123_456_789n, 9, 4)).toBe("0.1234");
    expect(wallet.formatAmount(2_000_000_000n, 9, 4)).toBe("2.00");
  });

  it("totals only the dollar coins", () => {
    const bal = (coin: wallet.WalletCoin, total: bigint): wallet.WalletBalance => ({ coin, total, inCoins: total, inAddressBalance: 0n });
    expect(wallet.stableTotal([bal(USDC, 1_500_000n), bal(USDSUI, 2_250_000n), bal(SUI, 9_000_000_000n)])).toBe(3_750_000n);
    expect(wallet.stableTotal([])).toBe(0n);
  });
});

describe("recipient", () => {
  it("accepts a full address and normalizes its case", () => {
    expect(wallet.parseRecipient(`  0x${"AB".repeat(32)} `)).toBe("0x" + "ab".repeat(32));
  });

  it("refuses short or malformed addresses (a padded typo is someone else's account)", () => {
    for (const bad of ["", "0x2", "0x" + "a".repeat(63), "0x" + "a".repeat(65), "a".repeat(64), "0x" + "g".repeat(64), "alice.sui"]) {
      expect(() => wallet.parseRecipient(bad), bad).toThrow(wallet.WalletInputError);
    }
  });
});

describe("buildSendTx", () => {
  const commandsOf = (tx: Transaction) => tx.getData().commands;

  it("sends a gasless coin with balance::send_funds only", () => {
    const tx = wallet.buildSendTx({ sender: ME, coin: USDC, amount: 1_000_000n, recipient: YOU });
    const data = tx.getData();
    expect(data.sender).toBe(ME);
    const calls = commandsOf(tx).filter((c) => c.$kind === "MoveCall");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.MoveCall).toMatchObject({
      package: normalizeSuiAddress("0x2"),
      module: "balance",
      function: "send_funds",
      typeArguments: [wallet.MAINNET_USDC_TYPE],
    });
    // nothing that would make the transfer ineligible for the free path
    expect(commandsOf(tx).some((c) => c.$kind === "TransferObjects" || c.$kind === "Publish" || c.$kind === "Upgrade")).toBe(false);
    // the recipient is the only pure input, as the full 32-byte address
    const pure = data.inputs.filter((i) => i.$kind === "Pure");
    expect(pure).toHaveLength(1);
    expect(Buffer.from(pure[0]!.Pure.bytes, "base64").toString("hex")).toBe("b".repeat(64));
  });

  it("sends SUI as an ordinary coin transfer (it pays its own gas)", () => {
    const tx = wallet.buildSendTx({ sender: ME, coin: SUI, amount: 1_000_000_000n, recipient: YOU });
    expect(commandsOf(tx).some((c) => c.$kind === "TransferObjects")).toBe(true);
    expect(commandsOf(tx).some((c) => c.$kind === "MoveCall" && c.MoveCall.function === "send_funds")).toBe(false);
  });

  it("enforces the network's 0.01 minimum for gasless coins", () => {
    expect(wallet.minSendAmount(USDC)).toBe(10_000n);
    expect(wallet.minSendAmount(SUI)).toBe(1n);
    expect(() => wallet.buildSendTx({ sender: ME, coin: USDC, amount: 9_999n, recipient: YOU })).toThrow(/smallest amount you can send is 0.01 USDC/);
    expect(() => wallet.buildSendTx({ sender: ME, coin: USDC, amount: 10_000n, recipient: YOU })).not.toThrow();
  });

  it("refuses a zero amount, a bad recipient and sending to yourself", () => {
    expect(() => wallet.buildSendTx({ sender: ME, coin: USDC, amount: 0n, recipient: YOU })).toThrow(wallet.WalletInputError);
    expect(() => wallet.buildSendTx({ sender: ME, coin: USDC, amount: -5n, recipient: YOU })).toThrow(wallet.WalletInputError);
    expect(() => wallet.buildSendTx({ sender: ME, coin: USDC, amount: 1_000_000n, recipient: "0x2" })).toThrow(/full Sui address/);
    expect(() => wallet.buildSendTx({ sender: ME, coin: USDC, amount: 1_000_000n, recipient: ME })).toThrow(/your own address/);
  });
});

describe("isGaslessBuilt", () => {
  const base = () => {
    const tx = new Transaction();
    tx.setSender(ME);
    return tx;
  };

  it("is true only for gas price 0 with no gas payment", () => {
    const free = base();
    free.setGasPrice(0);
    free.setGasBudget(0);
    free.setGasPayment([]);
    expect(wallet.isGaslessBuilt(free)).toBe(true);

    const paid = base();
    paid.setGasPrice(1000);
    paid.setGasPayment([]);
    expect(wallet.isGaslessBuilt(paid)).toBe(false);

    // not built yet: no price decided, so never report it as free
    expect(wallet.isGaslessBuilt(base())).toBe(false);
  });
});

describe("explorer links", () => {
  it("point at the wallet's own network", () => {
    expect(wallet.explorerTxUrl("mainnet", "abc")).toBe("https://suiscan.xyz/mainnet/tx/abc");
    expect(wallet.explorerAddressUrl("testnet", ME)).toBe(`https://suiscan.xyz/testnet/account/${ME}`);
  });
});

describe("who a payment goes to: an address or a .sui name", () => {
  const ADDR = "0x1eb7c57e3f2bd0fc6cb9dcffd143ea957e4d98f805c358733f76dee0667fe0b1";
  const resolver = (answer: (name: string) => string | null) => {
    const asked: string[] = [];
    const client: wallet.NameResolver = {
      core: {
        resolveNameServiceAddress: async ({ name }) => {
          asked.push(name);
          return { address: answer(name) };
        },
      },
    };
    return { client, asked };
  };
  const refusal = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      return e;
    }
    throw new Error("expected a refusal");
  };

  it("tells a name from an address", () => {
    for (const v of ["alice.sui", " Alice.SUI ", "@alice", "pay@alice", "shop.alice.sui"]) expect(wallet.looksLikeName(v), v).toBe(true);
    for (const v of ["", ADDR, "0xabc", "alice", "0xalice.sui"]) expect(wallet.looksLikeName(v), v).toBe(false);
  });

  it("passes a full address through without asking the network", async () => {
    const { client, asked } = resolver(() => null);
    expect(await wallet.resolveRecipient(client, ` ${ADDR} `)).toEqual({ address: ADDR, name: null });
    expect(asked).toEqual([]);
  });

  it("looks a name up, written out in full, and keeps it beside the address", async () => {
    const { client, asked } = resolver(() => ADDR);
    expect(await wallet.resolveRecipient(client, "  Adeniyi.SUI ")).toEqual({ address: ADDR, name: "adeniyi.sui" });
    // the feed's way of writing a name: here it is a .sui name, and nobody may take it for a friend's
    expect(await wallet.resolveRecipient(client, "@Adeniyi")).toEqual({ address: ADDR, name: "adeniyi.sui" });
    expect(await wallet.resolveRecipient(client, "pay@adeniyi")).toEqual({ address: ADDR, name: "pay.adeniyi.sui" });
    expect(asked).toEqual(["adeniyi.sui", "adeniyi.sui", "pay.adeniyi.sui"]);
  });

  it("refuses a name nobody holds, a name that isn't one, and anything that is neither", async () => {
    const none = resolver(() => null);
    const a = await refusal(wallet.resolveRecipient(none.client, "nobody-here.sui"));
    expect(a).toBeInstanceOf(wallet.WalletInputError);
    expect((a as Error).message).toMatch(/No wallet is registered under nobody-here\.sui/);

    const bad: wallet.NameResolver = { core: { resolveNameServiceAddress: async () => Promise.reject(new Error("invalid domain: Name Service: Only lowercase letters, numbers, and hyphens are allowed")) } };
    const b = await refusal(wallet.resolveRecipient(bad, "bad name.sui"));
    expect(b).toBeInstanceOf(wallet.WalletInputError);
    expect((b as Error).message).toMatch(/isn't a valid \.sui name/);

    const c = await refusal(wallet.resolveRecipient(none.client, "alice"));
    expect(c).toBeInstanceOf(wallet.WalletInputError);
    expect((c as Error).message).toMatch(/Enter a \.sui name or a full Sui address/);
    const d = await refusal(wallet.resolveRecipient(none.client, "0xabc"));
    expect(d).toBeInstanceOf(wallet.WalletInputError);
  });

  it("says the lookup failed, not that the name is wrong, when the network is down", async () => {
    const down: wallet.NameResolver = { core: { resolveNameServiceAddress: async () => Promise.reject(new Error("fetch failed")) } };
    const e = await refusal(wallet.resolveRecipient(down, "alice.sui"));
    expect(e).not.toBeInstanceOf(wallet.WalletInputError);
    expect((e as Error).message).toMatch(/Couldn't look that name up/);
  });

  it("won't send to something a name points at that isn't a full address", async () => {
    const { client } = resolver(() => "0x1234");
    expect(await refusal(wallet.resolveRecipient(client, "alice.sui"))).toBeInstanceOf(wallet.WalletInputError);
  });
});

describe("what a scanned QR code puts in To", () => {
  it("takes a bare address, in either case, and tidies it", () => {
    expect(wallet.recipientFromScan(`  ${YOU}\n`)).toBe(YOU);
    expect(wallet.recipientFromScan("0x" + "AB".repeat(32))).toBe("0x" + "ab".repeat(32));
  });

  it("takes the address out of a wallet's payment link and leaves the amount behind", () => {
    expect(wallet.recipientFromScan(`sui:${YOU}`)).toBe(YOU);
    expect(wallet.recipientFromScan(`SUI:${YOU}?amount=500&coin=usdc`)).toBe(YOU);
    expect(wallet.recipientFromScan(`sui://${YOU}#x`)).toBe(YOU);
  });

  it("takes a .sui name", () => {
    expect(wallet.recipientFromScan("Alice.sui")).toBe("alice.sui");
    expect(wallet.recipientFromScan("@alice")).toBe("@alice");
  });

  it("refuses anything that isn't a Sui address or name", () => {
    for (const code of [
      "",
      "0x1234",
      "0x" + "a".repeat(40), // an Ethereum address
      "ethereum:0x" + "a".repeat(40),
      `${YOU}${YOU}`,
      "https://intodreef.xyz/wallet",
      "https://evil.example/alice.sui",
      "mailto:pay@alice",
      "alice.sui and more",
      "x".repeat(500) + ".sui",
    ]) {
      expect(wallet.recipientFromScan(code), code).toBeNull();
    }
  });
});

describe("recipientHint", () => {
  const full = "0x" + "ab".repeat(32);
  it("says nothing for an empty field or a name", () => {
    expect(wallet.recipientHint("  ")).toBeNull();
    expect(wallet.recipientHint("alice.sui")).toBeNull();
    expect(wallet.recipientHint("@alice")).toBeNull();
  });
  it("accepts a full address and normalizes it", () => {
    expect(wallet.recipientHint(` 0x${"AB".repeat(32)} `)).toEqual({ state: "ok", address: full });
  });
  it("counts along while an address is being typed", () => {
    expect(wallet.recipientHint("0x")).toEqual({ state: "typing", text: "0 of 64 characters" });
    expect(wallet.recipientHint("0xabc")).toEqual({ state: "typing", text: "3 of 64 characters" });
  });
  it("names what is wrong", () => {
    expect(wallet.recipientHint("abcdef")?.state).toBe("problem");
    expect(wallet.recipientHint("0xzz")?.state).toBe("problem");
    expect(wallet.recipientHint("0x" + "a".repeat(40))).toMatchObject({ state: "problem", text: expect.stringContaining("Ethereum") });
    expect(wallet.recipientHint(full + "ab")).toMatchObject({ state: "problem", text: expect.stringContaining("Too long by 2") });
  });
  it("never passes what parseRecipient would refuse", () => {
    for (const v of ["0x1", "0x" + "a".repeat(63), "0x" + "g".repeat(64), full + "0", "1x" + "a".repeat(64)]) {
      expect(wallet.recipientHint(v)?.state, v).not.toBe("ok");
    }
  });
});
