/**
 * Invites (client-safe): a short link that brings somebody new to ReeF, and a
 * way to count them for whoever sent it, without saying whose wallet that is.
 *
 * Nobody is handed a code, and nothing is kept until somebody joins. A wallet's
 * invite is worked out, and comes out the same wherever its passkey is:
 *
 *   key    a fingerprint of the wallet's address and its passkey's id together
 *   code   a fingerprint of the key: `intodreef.xyz/i/<code>`
 *
 * The passkey's id is there for a reason. Addresses are public, so a code made
 * from the address alone could be tried against every address on Sui until one
 * matched, and an invite in somebody's bio would show what they own. The id
 * isn't on the chain, and isn't given to mini apps. ReeF gets it only when an
 * inviter collects what they earned, to see that the wallet to be paid is the
 * one the invite was made from, and doesn't keep it. It would be too little to
 * guard money with, and it guards none: whoever had it could only have somebody
 * paid what is theirs.
 *
 * The code can be posted anywhere: all it does is add to a number, and to what
 * the inviter earns (`earnings.ts`). The key reads both, and stays with them.
 */
import { z } from "zod";
import { fromHex, normalizeSuiAddress, toBase58, toHex } from "@mysten/sui/utils";

export const INVITE_PATH = "/i";

/** An invite opened in a browser counts for this long, and a join that couldn't be sent is taken this long after. */
export const INVITE_LASTS_MS = 30 * 24 * 3600_000;

/** An inviter earns on somebody's swaps for six months after they joined: the longest six months there are. After that their swaps pay nothing. */
export const EARNS_FOR_MS = 184 * 24 * 3600_000;

/** 8 bytes of fingerprint, always written with this many characters. */
const CODE_LENGTH = 11;
const CODE = new RegExp(`^[1-9A-HJ-NP-Za-km-z]{${CODE_LENGTH}}$`);
const KEY = /^[0-9a-f]{64}$/;

export const isInviteCode = (text: string): boolean => CODE.test(text);

const fingerprint = async (text: string): Promise<Uint8Array> => new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

/** The inviter's own half: it reads how many people joined. Never put it in a link. */
export async function inviteKey(wallet: { address: string; credentialId: string }): Promise<string> {
  if (!wallet.credentialId) throw new Error("inviteKey: this wallet has no passkey id");
  return toHex(await fingerprint(`reef invite key 1:${normalizeSuiAddress(wallet.address)}:${wallet.credentialId}`));
}

/** The half that goes in the link. Never change how it is made: links already sent carry it. */
export async function inviteCode(key: string): Promise<string> {
  if (!KEY.test(key)) throw new Error("inviteCode: not an invite key");
  return toBase58((await fingerprint(`reef invite code 1:${toHex(fromHex(key))}`)).slice(0, 8)).padStart(CODE_LENGTH, "1");
}

export function inviteUrl(origin: string, code: string): string {
  if (!isInviteCode(code)) throw new Error("inviteUrl: not an invite code");
  return `${origin.replace(/\/+$/, "")}${INVITE_PATH}/${code}`;
}

/** What a new wallet says when it was made through an invite. */
export const InviteJoinSchema = z.object({
  code: z.string().regex(CODE),
  /** the new wallet */
  owner: z
    .string()
    .regex(/^0x[0-9a-fA-F]{1,64}$/)
    .transform((a) => normalizeSuiAddress(a)),
  /** when it was made, by its own clock */
  timestamp: z.number().int().positive(),
});
export type InviteJoin = z.infer<typeof InviteJoinSchema>;

export const SignedJoinSchema = z.object({
  message: InviteJoinSchema,
  /** base64 personal-message signature by `message.owner` over {@link canonicalInviteBytes} */
  signature: z.string().min(1).max(4096),
});
export type SignedJoin = z.infer<typeof SignedJoinSchema>;

export const InviteKeySchema = z.object({ key: z.string().regex(KEY) });

/**
 * What a swap takes for the answer to "did an invite bring this wallet?".
 * Undefined means wait. It waits for our server's word, but not once a try
 * failed or it has waited long enough: then it goes on, and pays no inviter,
 * until the server does say something.
 */
export const broughtSoFar = ({ answer, failed, late }: { answer: boolean | undefined; failed: boolean; late: boolean }): boolean | undefined => answer ?? (failed || late ? false : undefined);

/** Which wallet is about to swap. */
export const InviteWalletSchema = z.object({
  address: z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/)
    .transform((a) => normalizeSuiAddress(a)),
});

/** What an inviter sends to be paid what they earned: the two things their invite is made of. */
export const InviteCollectSchema = InviteWalletSchema.extend({ credentialId: z.string().min(1).max(2048) });

/** What an invite earned, as the server tells it: base units of a dollar, both kinds together. */
export const InviteMoneySchema = z.object({
  /** all of it, ever */
  earned: z.string().regex(/^\d+$/).transform(BigInt),
  /** can be collected now */
  ready: z.string().regex(/^\d+$/).transform(BigInt),
  /** collected, and not there yet */
  coming: z.string().regex(/^\d+$/).transform(BigInt),
});
export type InviteMoney = z.output<typeof InviteMoneySchema>;

/**
 * The exact bytes a new wallet signs. It signs them in place of the usual check
 * that its passkey works (`passkey.signPasskeyCheck`), so being counted costs
 * no extra prompt, and nobody can put a wallet under an invite but its owner.
 */
export const canonicalInviteBytes = (j: InviteJoin): Uint8Array => new TextEncoder().encode(`reef:invite:1\n${JSON.stringify(["join", j.code, j.owner, j.timestamp])}`);

/** A wallet's address as the count keeps it: enough to know it again, and not an address in a list. */
export const joinedWallet = async (address: string): Promise<string> => toHex(await fingerprint(`reef invited wallet 1:${normalizeSuiAddress(address)}`));
