import { describe, expect, it } from "vitest";
import { Transaction } from "@mysten/sui/transactions";
import { toBase64 } from "@mysten/sui/utils";
import { checkSponsored } from "../index";

const ME = `0x${"1".repeat(64)}`;
const SPONSOR = `0x${"5".repeat(64)}`;
const PKG = `0x${"a".repeat(64)}`;
const build = (target: string) => {
  const tx = new Transaction();
  tx.moveCall({ target, arguments: [tx.pure.string("hello")] });
  return tx;
};
const kind = async (tx: Transaction) => toBase64(await tx.build({ onlyTransactionKind: true }));
async function sponsored(tx: Transaction, sender = ME, owner = SPONSOR) {
  tx.setSender(sender);
  tx.setGasOwner(owner);
  tx.setGasPayment([]);
  tx.setGasPrice(1000);
  tx.setGasBudget(1_000_000);
  tx.setExpiration({ None: true });
  return toBase64(await tx.build());
}

describe("what the feed's sponsor sends back to be signed", () => {
  const post = `${PKG}::post::create`;
  it("is signed when it is the same transaction with someone else paying", async () => {
    expect(() => checkSponsored("", "", ME)).toThrow();
    const k = await kind(build(post));
    const s = await sponsored(build(post));
    expect(() => checkSponsored(s, k, ME)).not.toThrow();
  });
  it("is refused when it does something else, is for someone else, or makes you pay", async () => {
    const k = await kind(build(post));
    const swapped = await sponsored(build("0x2::balance::send_funds"));
    expect(() => checkSponsored(swapped, k, ME)).toThrow(/different transaction/);
    const other = await sponsored(build(post), SPONSOR, `0x${"6".repeat(64)}`);
    expect(() => checkSponsored(other, k, ME)).toThrow(/different transaction/);
    const mine = await sponsored(build(post), ME, ME);
    expect(() => checkSponsored(mine, k, ME)).toThrow(/different transaction/);
  });
});
