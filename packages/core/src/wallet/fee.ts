/**
 * ReeF's fee, the only one it has: 0.5% of the dollars in a swap (CLAUDE.md
 * D-33). Sending, money links, shops, cash-outs and Earn have none.
 *
 * It is taken inside the swap, out of its dollars, and shown before anything is
 * signed. A quarter of it goes to a wallet kept for inviters, which pays whoever
 * brought the person swapping, for their first six months (`invite/earnings.ts`).
 *
 * The swap is the same for everybody, invited or not. So nothing is looked up
 * while somebody swaps, and nothing on the chain says who was invited, or by whom.
 */

export interface FeeWallets {
  /** ReeF's own wallet */
  reef: string;
  /** the wallet inviters are paid from. ReeF's server holds its key */
  inviters: string;
}

/** Where the fee goes. Null switches it off: swaps then carry none. */
export const FEE_WALLETS: FeeWallets | null = {
  reef: "0x0732135dcce723c5f48d03a527068f1d1f6b7fd318c3afcbf2927e1ee26222cb",
  inviters: "0x4c69f8dcfccb5113f8d8a0c12407d2f7caa15dcd1bba6468fb3f84d5bcfc8870",
};

/** The fee, in hundredths of a percent of the dollars swapped. */
export const SWAP_FEE_BPS = 50n;
/** The same, as every page says it. */
export const SWAP_FEE_SAID = "0.5%";
const ALL_BPS = 10_000n;

/** One part in this many of the fee is the inviter's. */
export const INVITER_PART = 4n;

/** ReeF's fee on `dollars` swapped, in the same base units, rounded down. */
export const swapFee = (dollars: bigint): bigint => (dollars > 0n ? (dollars * SWAP_FEE_BPS) / ALL_BPS : 0n);

/** The most of `dollars` that can be swapped when the fee has to come out of them as well. */
export const roomForFee = (dollars: bigint): bigint => (dollars > 0n ? (dollars * ALL_BPS) / (ALL_BPS + SWAP_FEE_BPS) : 0n);

/** Who gets how much of a fee. Parts of nothing are left out. */
export function feeParts(fee: bigint, to: FeeWallets): { to: string; amount: bigint }[] {
  const inviters = fee / INVITER_PART;
  return [
    { to: to.reef, amount: fee - inviters },
    { to: to.inviters, amount: inviters },
  ].filter((part) => part.amount > 0n);
}
