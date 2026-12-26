/**
 * Claim links: money packed into a web address, for someone who may not have a
 * wallet yet.
 *
 * Making a link moves the money to an address nobody has used before. That
 * address belongs to two keys and EITHER can move the money:
 *   - the link's own key, made for this link alone and carried inside it, so
 *     whoever holds the link can claim; and
 *   - the sender's passkey, so unclaimed money can be taken back from any
 *     device, with nothing secret stored anywhere.
 * On chain that is a 1-of-2 multisig address. No contract, no server that
 * holds money, and a dollar-only link costs nothing to make or to claim (Sui's
 * free stablecoin transfers; see ../wallet).
 *
 * The web address has two halves:
 *
 *   https://intodreef.xyz/c/<the card and both public keys>#<the secret>
 *
 * The first half says which address the money waits at. Because the address is
 * worked out from the two keys, nobody can point a link at a stranger's rich
 * account to get a picture of someone else's money. The part after `#` is the
 * key itself (and the sender's name and note); browsers never send it to a
 * server, so ReeF can't claim a link and can't read the note.
 *
 * A link also has a short form, `https://intodreef.xyz/c/<code>#<the secret>`:
 * the code is a fingerprint of the first half, which ReeF keeps for it, and the
 * name and note are kept beside it, locked with the secret. See {@link shortCode}.
 *
 * Both halves are letters and digits only, with one `#` and no `?`: chat apps
 * mangle links that have more in them. And the whole is kept under
 * {@link URL_MAX} characters, past which some of them stop seeing a link.
 *
 * THE LINK IS THE MONEY. Whoever has the whole of it can take what is inside.
 */
import type { ClientWithCoreApi } from "@mysten/sui/client";
import { Ed25519Keypair, Ed25519PublicKey } from "@mysten/sui/keypairs/ed25519";
import { PasskeyPublicKey, type PasskeyProvider } from "@mysten/sui/keypairs/passkey";
import { MultiSigPublicKey } from "@mysten/sui/multisig";
import { Transaction, type TransactionObjectArgument } from "@mysten/sui/transactions";
import { fromBase58, fromBase64, normalizeSuiAddress, toBase58 } from "@mysten/sui/utils";
import { signTransactionWithPasskey, type PasskeyWallet } from "../passkey/index";
import { SUI_COIN_TYPE, WalletInputError, crumbsLeft, formatAmount, formatUnits, minSendAmount, parseRecipient, type WalletBalance, type WalletCoin } from "../wallet/index";
import { tidyLine } from "../wallet/request";

/** The page a link opens on. Short, and without the word "claim": that is what the scams call theirs. */
export const CLAIM_PATH = "/c";
/** iMessage and Signal stop recognising a link somewhere past this many characters. */
export const URL_MAX = 300;

export type ClaimLinkProblem =
  /** the part after `#` is missing: the link was cut short, or only its first half was copied */
  | "no-key"
  /** the link doesn't read as one of ours */
  | "damaged"
  /** the key in the link isn't the key of the address in the link */
  | "mismatch"
  /** made by a newer version of ReeF than this page */
  | "newer";

const PROBLEM: Record<ClaimLinkProblem, string> = {
  "no-key": "This link is incomplete: its last part, which opens it, is missing. Ask whoever sent it for the whole link. Never pay anyone for the rest.",
  damaged: "This link is damaged. Ask for it again, and copy all of it.",
  mismatch: "This link doesn't fit together, so it can't be opened. Ask for it again, and copy all of it.",
  newer: "This link was made with a newer version of ReeF. Reload the page and open it again.",
};

export class ClaimLinkError extends Error {
  constructor(readonly problem: ClaimLinkProblem) {
    super(PROBLEM[problem]);
    this.name = "ClaimLinkError";
  }
}

// ---- keys and the address ----------------------------------------------------

const VERSION = 1;
const LINK_KEY_LENGTH = 32;
const SENDER_KEY_LENGTH = 33;
/** 128 bits, the strength of the key it makes. */
export const LINK_SECRET_LENGTH = 16;

/** The public half of a link: which address the money waits at, and whose it is until it is claimed. */
export interface LinkKeys {
  /** the link's own public key (Ed25519, 32 bytes), new for every link */
  linkKey: Uint8Array;
  /** the public key of the sender's passkey (33 bytes), who can take the money back */
  senderKey: Uint8Array;
}

/** A fresh secret for a new link. */
export function newLinkSecret(): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(LINK_SECRET_LENGTH));
}

/**
 * The key a link's secret makes: SLIP-0010 from the 16 bytes, on Sui's usual
 * path. Never change this: a link already sent would stop opening.
 */
export function linkKeypair(secret: Uint8Array): Ed25519Keypair {
  if (secret.length !== LINK_SECRET_LENGTH) throw new ClaimLinkError("damaged");
  return Ed25519Keypair.deriveKeypairFromSeed(secret);
}

/** The raw public key of a passkey wallet, as a link wants it. */
export const senderKeyOf = (wallet: Pick<PasskeyWallet, "publicKey">): Uint8Array => fromBase64(wallet.publicKey);

/**
 * Both keys as one Sui public key: 1 of 2, the link's key first. Never change
 * the order, the weights or the threshold: they are part of the address.
 */
export function linkMultisig(keys: LinkKeys): MultiSigPublicKey {
  if (keys.linkKey.length !== LINK_KEY_LENGTH || keys.senderKey.length !== SENDER_KEY_LENGTH) throw new ClaimLinkError("damaged");
  return MultiSigPublicKey.fromPublicKeys({
    threshold: 1,
    publicKeys: [
      { publicKey: new Ed25519PublicKey(keys.linkKey), weight: 1 },
      { publicKey: new PasskeyPublicKey(keys.senderKey), weight: 1 },
    ],
  });
}

/** Where a link's money waits. */
export const linkAddress = (keys: LinkKeys): string => linkMultisig(keys).toSuiAddress();

/**
 * The wallet of the passkey that can take the money back. Not proof of who sent
 * it: anyone can make a link that names someone else's passkey, whose public
 * key is no secret. Only the chain says who put the money in.
 */
export const senderAddress = (keys: Pick<LinkKeys, "senderKey">): string => new PasskeyPublicKey(keys.senderKey).toSuiAddress();

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

// ---- the web address -----------------------------------------------------------

/**
 * The cards a link can be sent with, in the order they are offered. `code` is
 * what a link carries (0 to 63): never change one or give it to another card.
 */
export const CARDS = [
  { slug: "cash", code: 0, title: "Money for you", name: "Money" },
  { slug: "birthday", code: 1, title: "Happy birthday", name: "Birthday" },
  { slug: "thanks", code: 2, title: "Thank you", name: "Thanks" },
  { slug: "congrats", code: 3, title: "Well done", name: "Well done" },
  { slug: "love", code: 4, title: "With love", name: "Love" },
  { slug: "party", code: 5, title: "We are spraying", name: "Party" },
  { slug: "food", code: 6, title: "Lunch is on me", name: "Lunch" },
  { slug: "newyear", code: 7, title: "Happy New Year", name: "New Year" },
] as const;

export type CardSlug = (typeof CARDS)[number]["slug"];
export type Card = (typeof CARDS)[number];

/** A card by its slug; the plain one for a slug this version doesn't know. */
export const cardFor = (slug: string | null | undefined): Card => CARDS.find((c) => c.slug === slug) ?? CARDS[0];

/** How a link looks when it is shared. */
export interface LinkLook {
  card: CardSlug;
  /** don't show the amount in the preview picture */
  surprise: boolean;
}

export const PLAIN_LOOK: LinkLook = { card: "cash", surprise: false };
const SURPRISE = 0x80;
const lookByte = (look: LinkLook): number => cardFor(look.card).code | (look.surprise ? SURPRISE : 0);
const lookOf = (byte: number): LinkLook => ({ card: (CARDS.find((c) => c.code === (byte & 0x3f)) ?? CARDS[0]).slug, surprise: (byte & SURPRISE) !== 0 });

/** Chosen so that plain letters at both limits still fit {@link URL_MAX}; marks and emoji take more room, see {@link wordsRoom}. */
export const FROM_MAX = 24;
export const NOTE_MAX = 90;

/** Text that reads like a web address, a handle, a wallet or a number to call: what a scam needs and a note doesn't. */
const LOOKS_LIKE_CONTACT =
  /(https?:|www\.|\b(?:t|wa)\.me\b|\/\/|(?:^|\s)@[a-z0-9_.]{3,}|\b0x[0-9a-f]{6,}|\b[\p{L}\p{N}-]+\.(?:com|net|org|xyz|io|app|co|me|ng|gg|ly|info|link|site|online|top|vip|club|shop|store|live|finance|exchange|cash|money|claims?|gift|dev|page|web|click|fun|pro|biz|cc|tk|ru|cn)\b|(?:\d[\s().-]{0,2}){10,})/iu;

/** Whether a name or note holds something that looks like an address, a link or a phone number. */
export const looksLikeContact = (text: string): boolean => LOOKS_LIKE_CONTACT.test(text.normalize("NFKC"));

/** Letters of other alphabets, and digits, that pass for a Latin letter at a glance. */
const LOOKALIKES: Record<string, string> = Object.fromEntries(
  ["aаα@4", "bвβ8", "cсϲ", "dԁ", "eеεє3", "fғƒϝ", "gԍ9", "hнһ", "iіιї1!|", "kкκ", "lӏ", "mмμ", "nпηո", "oоοօ0", "pрρ", "rгя", "sѕ5$", "tтτ7", "uυսц", "vνѵ", "wԝш", "xхχ", "yуүγ", "zз2"].flatMap((g) => [...g].slice(1).map((c) => [c, g[0]!])),
);
/** What a name reads as at a glance: plain small letters, without marks, tricks or gaps. */
const atAGlance = (text: string): string =>
  [...text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()].map((c) => LOOKALIKES[c] ?? c).join("");

/**
 * Names only a scammer would sign a gift with: ReeF itself, banks and payment
 * apps, networks, exchanges, government. The name on a link is whatever its
 * sender typed, and the page shows it on ReeF's own address.
 */
const POSES =
  /\b(?:the\s?)?re+f\b|\b(?:support|admin|official|security|help\s?desk|customer\s?(?:care|service)|give\s?away|air\s?drop|lottery|palliative|empowerment|relief\s?fund|bank|gtb|gtbank|fcmb|opay|palm\s?pay|moniepoint|paystack|flutterwave|mtn|airtel|9mobile|dstv|whats\s?app|facebook|instagram|telegram|binance|bybit|okx|coinbase|luno|quidax|slush|mysten|usdc|cbn|efcc|firs|inec|nimc|federal|government|govt|ministry|presidency|foundation)\b/iu;
/** The same, for a name spelled out with gaps: "R e e F", "O.P.a.y". */
const POSES_SPACED = /^(?:the)?(?:re+f|opay|palmpay|moniepoint|gtbank|firstbank|accessbank|zenithbank|uba|cbn|efcc|mtn|binance|whatsapp|telegram)(?:team|wallet|app|pay|xyz|ng|nigeria|support|official|help|care)?$/;
const poses = (name: string): boolean => {
  const plain = atAGlance(name);
  // A one-word name is judged as a word; only a name with gaps in it is squeezed together.
  return POSES.test(plain) || POSES.test(name) || (/[^\p{L}\p{N}]/u.test(name.trim()) && POSES_SPACED.test(plain.replace(/[^a-z0-9]/g, "")));
};

/** What a note must never ask for, or promise. No gift needs any of it. */
const TRICKS =
  /\b(?:bvn|nin|otp|cvv|(?:your|the|atm)\s+pin|pin\s+(?:code|number)|password|passcode|seed\s?phrase|recovery\s?phrase|private\s?key|card\s?(?:number|details)|account\s?(?:number|details)|forward\s+(?:this|it)\s+to|share\s+(?:this\s+|it\s+)?(?:with|to)\s+(?:[5-9]|\d{2,})\s+(?:people|friends|groups?|contacts?)|(?:send|pay)\s+\S*\d.*\b(?:get|receive|unlock)\b)/iu;

/** What the sender may add for the person who opens the link. Neither reaches a server. */
export interface LinkWords {
  /** what the sender calls themselves */
  from: string | null;
  note: string | null;
}

/** Check what was typed. Throws a sentence for the form. */
export function checkWords(words: LinkWords): LinkWords {
  const from = tidyLine(words.from, FROM_MAX);
  const note = tidyLine(words.note, NOTE_MAX);
  if (from && looksLikeContact(from)) throw new WalletInputError("Put your name there, without a web address or a phone number.");
  if (from && poses(from)) throw new WalletInputError("Use your own name, so the person knows it's from you.");
  if (note && looksLikeContact(note)) throw new WalletInputError("A note can't hold a web address or a phone number. It keeps scammers out.");
  if (note && TRICKS.test(note)) throw new WalletInputError("A note can't ask for money, a PIN or an account number, or to be passed on. It keeps scammers out.");
  const spare = wordsRoom({ from, note });
  if (spare < 0) throw new WalletInputError("That's a little too long for some chat apps. Shorten the note.");
  return { from, note };
}

const BASE58 = "[1-9A-HJ-NP-Za-km-z]";
/** The secret, then the words. `0` keeps them apart: it is the one digit base58 never uses. */
const FRAGMENT = new RegExp(`^(${BASE58}+)(?:0(${BASE58}+))?`);

/** The part of a link's path after `/c/`: its look and both public keys. Safe to show to anyone. */
export function encodeLinkId(keys: LinkKeys, look: LinkLook = PLAIN_LOOK): string {
  if (keys.linkKey.length !== LINK_KEY_LENGTH || keys.senderKey.length !== SENDER_KEY_LENGTH) throw new ClaimLinkError("damaged");
  return toBase58(Uint8Array.from([VERSION, lookByte(look), ...keys.linkKey, ...keys.senderKey]));
}

/** The public half of a link, read back. */
export interface LinkId extends LinkKeys {
  look: LinkLook;
}

/** Read the path half back. Throws {@link ClaimLinkError}. */
export function decodeLinkId(id: string): LinkId {
  // 67 bytes are 90 to 92 characters; anything far off isn't worth decoding.
  if (id.length < 80 || id.length > 100) throw new ClaimLinkError("damaged");
  let bytes: Uint8Array;
  try {
    bytes = fromBase58(id);
  } catch {
    throw new ClaimLinkError("damaged");
  }
  if (bytes.length !== 2 + LINK_KEY_LENGTH + SENDER_KEY_LENGTH) throw new ClaimLinkError("damaged");
  if (bytes[0] !== VERSION) throw new ClaimLinkError("newer");
  return { look: lookOf(bytes[1]!), linkKey: bytes.slice(2, 2 + LINK_KEY_LENGTH), senderKey: bytes.slice(2 + LINK_KEY_LENGTH) };
}

/** The words as bytes: one length byte, the name, the note. Empty when there are none. */
function wordBytes(words: LinkWords): Uint8Array<ArrayBuffer> {
  if (!words.from && !words.note) return new Uint8Array();
  const from = new TextEncoder().encode(words.from ?? "");
  const note = new TextEncoder().encode(words.note ?? "");
  return Uint8Array.from([from.length, ...from, ...note]);
}

function encodeWords(words: LinkWords): string {
  const bytes = wordBytes(words);
  return bytes.length ? `0${toBase58(bytes)}` : "";
}

/** Everything in a link but the words, at its longest: `https://intodreef.xyz` with the path, both halves and the `#`. */
const WITHOUT_WORDS = "https://intodreef.xyz".length + CLAIM_PATH.length + 1 + 92 + 1 + 24;

/** How many more characters of link the name and note may take before some chat apps stop seeing a link; negative when they are past it. */
export const wordsRoom = (words: LinkWords): number => URL_MAX - WITHOUT_WORDS - encodeWords(words).length;

/** The part after `#`: the secret, then the words if there are any. */
const encodeFragment = (secret: Uint8Array, words: LinkWords): string => `${toBase58(Uint8Array.from([VERSION, ...secret]))}${encodeWords(words)}`;

const NO_WORDS: LinkWords = { from: null, note: null };

/** The words are for reading only: if they don't decode, or hold what a note mustn't, they are left out and the money still opens. */
function decodeWords(text: string | undefined): LinkWords {
  if (!text || text.length > 800) return NO_WORDS;
  try {
    return readWords(fromBase58(text));
  } catch {
    return NO_WORDS;
  }
}

function readWords(bytes: Uint8Array): LinkWords {
  try {
    const length = bytes[0] ?? 0;
    const utf8 = new TextDecoder("utf-8", { fatal: true });
    const clean = (part: Uint8Array, max: number) => {
      const line = tidyLine(utf8.decode(part), max);
      return line && !looksLikeContact(line) ? line : null;
    };
    const from = clean(bytes.slice(1, 1 + length), FROM_MAX);
    const note = clean(bytes.slice(1 + length), NOTE_MAX);
    return { from: from && !poses(from) ? from : null, note: note && !TRICKS.test(note) ? note : null };
  } catch {
    return NO_WORDS;
  }
}

/** The whole link, secret included. `origin` is the site, e.g. `https://intodreef.xyz`. */
export function claimUrl(origin: string, link: { secret: Uint8Array; senderKey: Uint8Array; look: LinkLook; words?: LinkWords }): string {
  const linkKey = linkKeypair(link.secret).getPublicKey().toRawBytes();
  const id = encodeLinkId({ linkKey, senderKey: link.senderKey }, link.look);
  return `${origin.replace(/\/+$/, "")}${CLAIM_PATH}/${id}#${encodeFragment(link.secret, checkWords(link.words ?? NO_WORDS))}`;
}

/** A link read back, ready to be claimed. */
export interface OpenedLink extends LinkId, LinkWords {
  secret: Uint8Array;
  /** where the money waits */
  address: string;
  /** the wallet whose passkey can take it back; see {@link senderAddress} before showing it to anyone */
  sender: string;
}

/**
 * Read a link: `id` is the path half, `fragment` the part after `#` (with or
 * without it). The secret must make the very key the path names, so a link cut
 * short, mistyped or stitched together from two is refused here, before any
 * money is looked at. Throws {@link ClaimLinkError}.
 */
export function openLink(id: string, fragment: string): OpenedLink {
  const keys = decodeLinkId(id);
  const text = fragment.trim().replace(/^#/, "");
  if (!text) throw new ClaimLinkError("no-key");
  // Chat apps sometimes swallow the full stop after a link, or add their own tail: take what is ours.
  const parts = FRAGMENT.exec(text);
  if (!parts) throw new ClaimLinkError("damaged");
  let bytes: Uint8Array;
  try {
    bytes = parts[1]!.length > 40 ? new Uint8Array() : fromBase58(parts[1]!);
  } catch {
    throw new ClaimLinkError("damaged");
  }
  if (bytes.length !== 1 + LINK_SECRET_LENGTH) throw new ClaimLinkError("damaged");
  if (bytes[0] !== VERSION) throw new ClaimLinkError("newer");
  const secret = bytes.slice(1);
  if (!sameBytes(linkKeypair(secret).getPublicKey().toRawBytes(), keys.linkKey)) throw new ClaimLinkError("mismatch");
  return { ...keys, ...decodeWords(parts[2]), secret, address: linkAddress(keys), sender: senderAddress(keys) };
}

/**
 * A link typed, pasted, scanned or opened: its two halves, or null when it
 * isn't one of ours. The site it names doesn't matter. Mail scanners turn the
 * `#` into `%23` and others hang their own `?query` in front of it; both are
 * put right here. `id` is the short code when the link is a short one.
 */
export function linkFromText(text: string): { id: string; fragment: string } | null {
  const v = text.trim();
  if (v.length > 4000) return null;
  let url: URL;
  try {
    url = new URL(v.replace(/%23/g, "#"));
  } catch {
    return null;
  }
  const m = new RegExp(`^${CLAIM_PATH}/(${BASE58}{80,100}|${BASE58}{${SHORT_LENGTH}})/?$`).exec(url.pathname);
  return m ? { id: m[1]!, fragment: url.hash } : null;
}

// ---- the short form ----------------------------------------------------------------

/** 8 bytes of fingerprint, always written with this many characters. */
const SHORT_LENGTH = 11;
const SHORT = new RegExp(`^${BASE58}{${SHORT_LENGTH}}$`);

/** Whether the path half of a link is a short code, not the public half itself. */
export const isShortCode = (text: string): boolean => SHORT.test(text);

/**
 * The code that stands for a link's public half: the first 8 bytes of its
 * SHA-256. It is worked out, not handed out, so whoever looks a code up can
 * check the answer, and a wrong row in ReeF's table can't send anyone to
 * another link. Never change it: links already sent carry it.
 */
export async function shortCode(id: string): Promise<string> {
  decodeLinkId(id);
  const hash = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(`reef claim link 1:${id}`));
  return toBase58(new Uint8Array(hash).slice(0, 8)).padStart(SHORT_LENGTH, "1");
}

/** The short link, secret included. It opens only while ReeF can look the code up. */
export function shortUrl(origin: string, code: string, secret: Uint8Array): string {
  if (!isShortCode(code) || secret.length !== LINK_SECRET_LENGTH) throw new ClaimLinkError("damaged");
  return `${origin.replace(/\/+$/, "")}${CLAIM_PATH}/${code}#${encodeFragment(secret, NO_WORDS)}`;
}

const IV_LENGTH = 12;

/** The key that locks a link's words. Made from the secret for this one use, so it says nothing about the key to the money. */
async function wordsKey(secret: Uint8Array) {
  if (secret.length !== LINK_SECRET_LENGTH) throw new ClaimLinkError("damaged");
  const { subtle } = globalThis.crypto;
  const base = await subtle.importKey("raw", Uint8Array.from(secret), "HKDF", false, ["deriveKey"]);
  const info = new TextEncoder().encode("reef claim link words 1");
  return subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** What ReeF may keep of the words: locked with the link's secret, which it never has. Null when there are none. */
export async function sealWords(secret: Uint8Array, id: string, words: LinkWords): Promise<string | null> {
  const bytes = wordBytes(words);
  if (!bytes.length) return null;
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const locked = await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(id) }, await wordsKey(secret), bytes);
  return toBase58(Uint8Array.from([...iv, ...new Uint8Array(locked)]));
}

/** The most a locked name and note can take. */
export const SEALED_MAX = 800;

/** Unlock the words. Like the ones in a long link: if anything is off they are left out, and the money still opens. */
export async function unsealWords(secret: Uint8Array, id: string, sealed: string | null): Promise<LinkWords> {
  if (!sealed || sealed.length > SEALED_MAX) return NO_WORDS;
  try {
    const bytes = Uint8Array.from(fromBase58(sealed));
    const opened = await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, IV_LENGTH), additionalData: new TextEncoder().encode(id) }, await wordsKey(secret), bytes.slice(IV_LENGTH));
    return readWords(new Uint8Array(opened));
  } catch {
    return NO_WORDS;
  }
}

// ---- what is inside ----------------------------------------------------------------

export interface LinkPart {
  coin: WalletCoin;
  /** base units */
  amount: bigint;
}

/** The least SUI a link may hold: enough that the claim's own fee is a small part of it. */
export const MIN_LINK_SUI = 10_000_000n; // 0.01 SUI
/** SUI worth less than this is left alone: it could cost more to move than it is, and it would make a dollar link pay a fee. */
const SUI_WORTH_MOVING = 5_000_000n; // 0.005 SUI
/**
 * The most a link may hold. A link is cash in a chat: whoever sees it can take
 * it, and it can't be undone. Raise these as links prove themselves.
 */
export const MAX_LINK_DOLLARS = 500_000_000n; // millionths of a dollar: $500
export const MAX_LINK_SUI = 100_000_000_000n; // 100 SUI
/** SUI kept back in the sender's wallet so making the link can pay its own network fee. */
export const LINK_FEE_RESERVE = 20_000_000n; // 0.02 SUI

const isSui = (coin: WalletCoin) => coin.type === SUI_COIN_TYPE;

/** The least of `coin` a claim will move; anything under it is crumbs. */
export const worthMoving = (coin: WalletCoin): bigint => (isSui(coin) ? SUI_WORTH_MOVING : minSendAmount(coin));

/** The smallest amount of `coin` a link may hold. */
export const minLinkAmount = (coin: WalletCoin): bigint => (isSui(coin) ? MIN_LINK_SUI : minSendAmount(coin));

/** The dollar coins added together, in millionths of a dollar. */
const dollarsIn = (parts: readonly LinkPart[]): bigint =>
  parts.reduce((sum, { coin, amount }) => (coin.stable && amount > 0n ? sum + (coin.decimals >= 6 ? amount / 10n ** BigInt(coin.decimals - 6) : amount * 10n ** BigInt(6 - coin.decimals)) : sum), 0n);

/** What money in a link reads as: dollars added together, then other coins. `$10.00 + 2 SUI`. Rounded down, like every amount shown. */
export function moneyText(parts: readonly LinkPart[]): string {
  const dollars = dollarsIn(parts);
  const rest = parts.filter((p) => !p.coin.stable && p.amount > 0n).map(({ coin, amount }) => `${formatAmount(amount, coin.decimals, 4, 0)} ${coin.symbol}`);
  return [...(dollars > 0n ? [`$${formatAmount(dollars, 6)}`] : []), ...rest].join(" + ");
}

/**
 * Check what someone wants to put in a link against what they have. Throws
 * {@link WalletInputError} with a sentence for the form.
 */
export function checkParts(parts: readonly LinkPart[], balances: readonly WalletBalance[]): void {
  if (parts.length === 0) throw new WalletInputError("Enter an amount");
  const seen = new Set<string>();
  for (const { coin, amount } of parts) {
    if (seen.has(coin.type)) throw new WalletInputError(`${coin.symbol} is in there twice`);
    seen.add(coin.type);
    if (amount <= 0n) throw new WalletInputError("Enter an amount");
    const min = minLinkAmount(coin);
    if (amount < min) throw new WalletInputError(`The smallest amount a link can hold is ${formatUnits(min, coin.decimals)} ${coin.symbol}`);
    const have = balances.find((b) => b.coin.type === coin.type)?.total ?? 0n;
    if (amount > have) throw new WalletInputError(`You only have ${formatAmount(have, coin.decimals, coin.stable ? 2 : 4)} ${coin.symbol}`);
    if (isSui(coin) && amount > MAX_LINK_SUI) throw new WalletInputError(`A link can hold up to ${formatAmount(MAX_LINK_SUI, coin.decimals, 0, 0)} SUI for now.`);
    if (isSui(coin) && have - amount < LINK_FEE_RESERVE) {
      const most = have > LINK_FEE_RESERVE ? have - LINK_FEE_RESERVE : 0n;
      throw new WalletInputError(`Leave a little SUI for the network fee: ${formatAmount(most, coin.decimals, 4, 0)} SUI is the most you can put in.`);
    }
  }
  if (dollarsIn(parts) > MAX_LINK_DOLLARS) throw new WalletInputError(`A link can hold up to $${formatAmount(MAX_LINK_DOLLARS, 6, 0, 0)} for now.`);
}

/**
 * The same parts, each with the fraction of a cent added that the network would
 * otherwise refuse to leave behind (see `crumbsLeft`). Never as much as a cent.
 */
export function withCrumbs(parts: readonly LinkPart[], balances: readonly WalletBalance[]): LinkPart[] {
  return parts.map(({ coin, amount }) => {
    const held = balances.find((b) => b.coin.type === coin.type);
    return { coin, amount: held ? amount + crumbsLeft(held, amount) : amount };
  });
}

/**
 * The transaction that makes a link: the money goes to the link's address, and
 * the link's public key rides along as an input nothing uses.
 *
 * Sui allows a free stablecoin transfer exactly one such spare input of at most
 * 32 bytes, which is what an Ed25519 public key is. It gives nothing away (a
 * public key can't claim) and it is how the sender's own wallet can find the
 * link again on another device: see {@link ownLinkIn}.
 */
export function buildLinkTx(p: { sender: string; linkKey: Uint8Array; senderKey: Uint8Array; parts: readonly LinkPart[] }): Transaction {
  const sender = normalizeSuiAddress(p.sender);
  // The money must come back to the wallet it left: refuse to make a link only someone else could take back.
  if (senderAddress(p) !== sender) throw new Error("claim-link: the sender's key isn't this wallet's key");
  if (p.parts.length === 0) throw new WalletInputError("Enter an amount");
  const to = linkAddress(p);
  const tx = new Transaction();
  tx.setSender(sender);
  for (const { coin, amount } of p.parts) {
    if (amount < minLinkAmount(coin)) throw new WalletInputError(`The smallest amount a link can hold is ${formatUnits(minLinkAmount(coin), coin.decimals)} ${coin.symbol}`);
    if (isSui(coin)) {
      // As a coin object, so it can pay for its own claim and be handed over whole.
      tx.transferObjects([tx.coin({ type: coin.type, balance: amount })], tx.pure.address(to));
    } else {
      tx.moveCall({
        target: "0x2::balance::send_funds",
        typeArguments: [coin.type],
        arguments: [tx.balance({ type: coin.type, balance: amount }), tx.pure.address(to)],
      });
    }
  }
  // Never left out, whatever it costs: without it on the chain, a link whose only copy is lost could never be found or taken back.
  tx.pure(p.linkKey);
  return tx;
}

interface CoinRef {
  objectId: string;
  version: string;
  digest: string;
}

/** What waits at a link's address, and how it is held. */
export interface LinkMoney {
  /** what a claim would move, coin by coin; empty when there is nothing to claim */
  parts: LinkPart[];
  /** dollars in the address balance and in coin objects, by coin type */
  dollars: { coin: WalletCoin; inBalance: bigint; objects: CoinRef[] }[];
  /** the SUI coin objects to hand over, richest first */
  sui: CoinRef[];
}

/** A claim takes along at most this many loose coin objects of a kind. Ours use none or one; the rest is other people's dust. */
const MAX_OBJECTS = 16;

/**
 * Read what a link's address holds. Anyone can send things to any address, so
 * dust and strangers' coins must not be able to spoil a claim: only the
 * wallet's own coins count, only the richest few objects are taken, and SUI
 * too small to pay for its own move is ignored.
 */
export async function readLinkMoney(client: ClientWithCoreApi, address: string, coins: readonly WalletCoin[]): Promise<LinkMoney> {
  const money: LinkMoney = { parts: [], dollars: [], sui: [] };
  const read = await Promise.all(
    coins.map(async (coin) => {
      const { balance } = await client.core.getBalance({ owner: address, coinType: coin.type });
      // The node lists the richest coin objects first.
      const objects = BigInt(balance.coinBalance) > 0n ? (await client.core.listCoins({ owner: address, coinType: coin.type, limit: 50 })).objects : [];
      const richest = [...objects].sort((a, b) => (BigInt(a.balance) < BigInt(b.balance) ? 1 : -1)).slice(0, MAX_OBJECTS);
      return { coin, inBalance: BigInt(balance.addressBalance), richest };
    }),
  );
  for (const { coin, inBalance, richest } of read) {
    const refs = richest.map(({ objectId, version, digest }) => ({ objectId, version, digest }));
    const loose = richest.reduce((sum, c) => sum + BigInt(c.balance), 0n);
    if (isSui(coin)) {
      // SUI that isn't in a coin object can't be handed over whole, and no link of ours holds any.
      if (loose < worthMoving(coin)) continue;
      money.sui = refs;
      money.parts.push({ coin, amount: loose });
      continue;
    }
    const total = inBalance + loose;
    // Under the network's minimum it can't move for free, so it isn't offered.
    if (total < worthMoving(coin)) continue;
    money.dollars.push({ coin, inBalance, objects: refs });
    money.parts.push({ coin, amount: total });
  }
  return money;
}

/** The dollars of a link without its SUI, for when moving the SUI is what won't work. */
export const dollarsOnly = (money: LinkMoney): LinkMoney => ({ parts: money.parts.filter((p) => !isSui(p.coin)), dollars: money.dollars, sui: [] });

/**
 * The transaction that empties a link into `recipient`. Used for claiming and
 * for taking back alike; only the signature differs.
 *
 * Dollars alone move for free. When there is SUI, the whole SUI coin pays the
 * fee and what is left of it is handed over, so nothing stays behind.
 *
 * `leaveACent` gives up one cent of each dollar coin on purpose. The network
 * refuses a free transfer that leaves crumbs, so someone who keeps dropping
 * crumbs on the address could hold a claim up; with a cent left, it can't.
 */
export function buildClaimTx(p: { address: string; recipient: string; money: LinkMoney; leaveACent?: boolean }): Transaction {
  const from = normalizeSuiAddress(p.address);
  const recipient = parseRecipient(p.recipient);
  if (recipient === from) throw new WalletInputError("That is the link's own address. Choose a wallet.");
  if (p.money.parts.length === 0) throw new WalletInputError("There is nothing left in this link.");
  const tx = new Transaction();
  tx.setSender(from);
  for (const { coin, inBalance, objects } of p.money.dollars) {
    const typeArguments = [coin.type];
    const cent = minSendAmount(coin);
    const taken = p.leaveACent && inBalance >= cent * 2n ? inBalance - cent : inBalance;
    const withdrawal = () => tx.withdrawal({ amount: taken, type: coin.type });
    if (objects.length === 0) {
      const [balance] = tx.moveCall({ target: "0x2::balance::redeem_funds", typeArguments, arguments: [withdrawal()] });
      tx.moveCall({ target: "0x2::balance::send_funds", typeArguments, arguments: [balance!, tx.pure.address(recipient)] });
      continue;
    }
    // One coin of everything, so it arrives as one payment.
    const loose = objects.map((ref) => tx.objectRef(ref));
    const all: TransactionObjectArgument[] =
      inBalance > 0n ? [tx.moveCall({ target: "0x2::coin::redeem_funds", typeArguments, arguments: [withdrawal()] }), ...loose] : loose;
    if (all.length > 1) tx.mergeCoins(all[0]!, all.slice(1));
    tx.moveCall({ target: "0x2::coin::send_funds", typeArguments, arguments: [all[0]!, tx.pure.address(recipient)] });
  }
  if (p.money.sui.length > 0) {
    tx.setGasPayment(p.money.sui);
    tx.transferObjects([tx.gas], tx.pure.address(recipient));
  }
  return tx;
}

/** What a claim will really deliver, read from a dry run's balance changes: the amounts after any fee. */
export function delivered(changes: readonly { coinType: string; address: string; amount: string }[], recipient: string, coins: readonly WalletCoin[]): LinkPart[] {
  const to = normalizeSuiAddress(recipient);
  const short = (type: string) => type.replace(/^0x0*/, "0x");
  return coins.flatMap((coin) => {
    const amount = changes.filter((c) => normalizeSuiAddress(c.address) === to && short(c.coinType) === short(coin.type)).reduce((sum, c) => sum + BigInt(c.amount), 0n);
    return amount > 0n ? [{ coin, amount }] : [];
  });
}

// ---- signing for the link's address -------------------------------------------------

const BAD_SIGNATURE = "The signature didn't check out, so nothing was moved.";

async function asLink(keys: LinkKeys, bytes: Uint8Array, signature: string): Promise<string> {
  const multisig = linkMultisig(keys);
  const combined = multisig.combinePartialSignatures([signature]);
  if (!(await multisig.verifyTransaction(bytes, combined).catch(() => false))) throw new Error(BAD_SIGNATURE);
  return combined;
}

/** Sign for the link's address with the key the link carries. No prompt: holding the link is the permission. */
export async function signWithLink(link: LinkKeys & { secret: Uint8Array }, bytes: Uint8Array): Promise<string> {
  return asLink(link, bytes, (await linkKeypair(link.secret).signTransaction(bytes)).signature);
}

/** Sign for the link's address with the sender's passkey (one prompt), to take the money back without the link. */
export async function signWithSenderPasskey(wallet: PasskeyWallet, provider: PasskeyProvider, keys: LinkKeys, bytes: Uint8Array): Promise<string> {
  if (!sameBytes(senderKeyOf(wallet), keys.senderKey)) throw new Error("claim-link: this wallet didn't make this link");
  return asLink(keys, bytes, await signTransactionWithPasskey(wallet, provider, bytes));
}

// ---- finding your own links again ------------------------------------------------------

/**
 * Whether a transaction the wallet sent made a claim link, and which. `spare`
 * are the 32-byte inputs it carried, `paid` the addresses it paid. The answer
 * needs no tag and can't be fooled: a spare input is the key of a link only if
 * it makes, together with this wallet's passkey, an address that was paid.
 */
export function ownLinkIn(tx: { spare: readonly Uint8Array[]; paid: readonly string[] }, senderKey: Uint8Array): (LinkKeys & { address: string }) | null {
  const paid = new Set(tx.paid.map((a) => normalizeSuiAddress(a)));
  for (const linkKey of tx.spare) {
    if (linkKey.length !== LINK_KEY_LENGTH) continue;
    const address = linkAddress({ linkKey, senderKey });
    if (paid.has(address)) return { linkKey, senderKey, address };
  }
  return null;
}

export * from "./history";
