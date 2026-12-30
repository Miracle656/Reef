/**
 * What a swap pays to whoever brought the person swapping to ReeF (CLAUDE.md
 * D-33): 0.5% of its dollars, for that person's first six months. ReeF keeps
 * nothing of it and takes no fee of its own, on a swap or on anything else.
 * Somebody who came without an invite pays nothing.
 *
 * It is taken inside the swap, out of its dollars, and shown before anything is
 * signed. It goes to a wallet kept for inviters, and from there to the one it
 * belongs to (`invite/earnings.ts`). A swap that paid them directly would give
 * their address to anybody who makes a wallet through a link they posted.
 */

/** The wallet inviters are paid from. ReeF's server holds its key. Null switches it off: then no swap pays an inviter, and an invite earns nothing. */
export const INVITERS_WALLET: string | null = "0x4c69f8dcfccb5113f8d8a0c12407d2f7caa15dcd1bba6468fb3f84d5bcfc8870";

/** Where the inviter's part of a swap goes: nowhere, unless an invite brought whoever swaps. */
export const invitersFor = (brought: boolean | undefined): string | null => (brought === true ? INVITERS_WALLET : null);

/** The inviter's part, in hundredths of a percent of the dollars swapped. */
export const INVITER_BPS = 50n;
/** The same, as every page says it. */
export const INVITER_SAID = "0.5%";
const ALL_BPS = 10_000n;

/** The inviter's part of `dollars` swapped, in the same base units, rounded down. */
export const inviterPart = (dollars: bigint): bigint => (dollars > 0n ? (dollars * INVITER_BPS) / ALL_BPS : 0n);

/** The most of `dollars` that can be swapped when the inviter's part has to come out of them as well. */
export const roomForInviter = (dollars: bigint): bigint => (dollars > 0n ? (dollars * ALL_BPS) / (ALL_BPS + INVITER_BPS) : 0n);
