"use client";

import { useCallback } from "react";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import type { Transaction } from "@mysten/sui/transactions";
import { fromBase64 } from "@mysten/sui/utils";
import { canonicalReactionBytes, canonicalReactionSessionBytes, executeGasless, liveSponsorMode, passkey, REACTION_SESSION_MAX_MS, SponsorHttpError, type ReactionMessage, type ReactionSession, type SignedReaction } from "@umbra/core";
import { SOCIAL_API_URL, SPONSOR_API_URL, SPONSOR_MODE, umbraConfig } from "./config";
import { useLeft } from "./here";
import { usePasskeyWallet, walletPasskeyProvider } from "./passkey-wallet";
import { socialClient } from "./social-client";

/**
 * Signing for the feed, with the passkey.
 *
 * The feed's actions cost the person nothing: a sponsor pays the gas (the
 * server in app/api/social holds that key) and the passkey signs. Each
 * signature is a prompt on the device, so:
 *   - posting, following and editing a profile are one prompt each;
 *   - likes, reposts and bookmarks would be one each too, which nobody wants,
 *     so the passkey signs once to let a key kept in this browser react for
 *     the account for 29 days (`useSignReaction`).
 * Browsers only allow a passkey prompt soon after a tap: call these from a
 * click handler. None opens once the page it was asked for on has been left.
 */

const NOT_SIGNED_IN = "Open your wallet first";

/** Turn a failed passkey prompt into the sentence the screen shows. */
function passkeyProblem(e: unknown, step: passkey.PasskeyStep): Error {
  return new Error(passkey.describePasskeyError(e, step).message);
}

/** Sign a message as the account itself. One passkey prompt. */
export function useSignPersonalMessage() {
  const wallet = usePasskeyWallet();
  return useCallback(
    async (message: Uint8Array): Promise<{ signature: string }> => {
      if (!wallet) throw new Error(NOT_SIGNED_IN);
      try {
        return { signature: await passkey.signMessageWithPasskey(wallet, walletPasskeyProvider(), message) };
      } catch (e) {
        throw passkeyProblem(e, "confirm");
      }
    },
    [wallet],
  );
}

/** Kept for the screens not yet moved off the old name. */
export const useEnokiSignPersonalMessage = useSignPersonalMessage;

/** What went wrong, written for people: the screens show it as it is (`plainly` in lib/people.ts). */
export class Said extends Error {}

/** The passkey had signed, and then no clear answer came: it may be done, or not. Trying again blindly could do it twice. */
export class MaybeDone extends Said {
  constructor() {
    super("No clear answer came back, so it may have gone through already. Look before you try again.");
  }
}
/** The page was left before the passkey could be asked. The prompt would open over whatever is there by now, and in the wallet a prompt means money. */
class Left extends Said {
  constructor() {
    super("Not sent: the page was left before your passkey could be asked.");
  }
}
const noAnswer = (e: unknown) => e instanceof TypeError || (e instanceof SponsorHttpError && e.status >= 500);

/**
 * Run a feed transaction with its gas paid: build -> sponsor -> the passkey
 * signs exactly the sponsored bytes -> execute. On the feed's testnet.
 *
 * `told` hears when the passkey is about to be asked, and when it has
 * answered. If it throws, nothing is signed.
 */
export function useGasless() {
  const wallet = usePasskeyWallet();
  const left = useLeft();
  return useCallback(
    async (tx: Transaction, told?: (at: "passkey" | "sending") => void): Promise<{ digest: string }> => {
      if (!wallet) throw new Error(NOT_SIGNED_IN);
      // Whichever sponsor the server really runs; the build's own setting is the fallback.
      const live = await liveSponsorMode(SOCIAL_API_URL);
      if (live === null) throw new Error("The feed is for reading only right now.");
      let signed = false;
      try {
        return await executeGasless(live ?? SPONSOR_MODE, {
          sponsorUrl: SPONSOR_API_URL,
          client: socialClient,
          tx,
          sender: wallet.address,
          network: umbraConfig.network,
          sign: async (sponsoredBytes) => {
            told?.("passkey");
            if (left()) throw new Left();
            let signature: string;
            try {
              signature = await passkey.signTransactionWithPasskey(wallet, walletPasskeyProvider(), fromBase64(sponsoredBytes));
            } catch (e) {
              throw passkeyProblem(e, "confirm");
            }
            signed = true;
            told?.("sending");
            return { signature };
          },
        });
      } catch (e) {
        throw signed && noAnswer(e) ? new MaybeDone() : e;
      }
    },
    [wallet, left],
  );
}

// ---- reactions: one prompt, then none for 29 days ------------------------------------

interface StoredSession extends ReactionSession {
  /** the device key (`suiprivkey…`). It can only react: see ReactionSessionSchema in core. */
  secret: string;
}

const sessionKey = (owner: string) => `reef:reaction-session:${owner}`;
/** Don't hand out a session about to run out mid-scroll. */
const NEARLY_OVER_MS = 60 * 60 * 1000;
/** The server takes none that ends later than the longest time from now, by its own clock. This one may be up to a day behind. */
const SESSION_MS = REACTION_SESSION_MAX_MS - 24 * 60 * 60 * 1000;
/** For browsers that refuse storage: the session then lasts until the tab closes. */
const inMemory = new Map<string, StoredSession>();

function readSession(owner: string): StoredSession | null {
  let found = inMemory.get(owner) ?? null;
  if (!found) {
    try {
      const raw = window.localStorage.getItem(sessionKey(owner));
      const parsed = raw ? (JSON.parse(raw) as Partial<StoredSession>) : null;
      if (parsed && typeof parsed.secret === "string" && typeof parsed.key === "string" && typeof parsed.grant === "string" && typeof parsed.expiresAt === "number") {
        found = parsed as StoredSession;
      }
    } catch {
      /* storage blocked or junk in it: start a new session */
    }
  }
  return found && found.expiresAt - Date.now() > NEARLY_OVER_MS ? found : null;
}

function writeSession(owner: string, session: StoredSession) {
  inMemory.set(owner, session);
  try {
    window.localStorage.setItem(sessionKey(owner), JSON.stringify(session));
  } catch {
    /* kept in memory instead */
  }
}

/** Signing out forgets the device's reaction keys too. */
export function forgetReactionSessions() {
  inMemory.clear();
  try {
    for (const k of Object.keys(window.localStorage)) if (k.startsWith("reef:reaction-session:")) window.localStorage.removeItem(k);
  } catch {
    /* nothing to forget */
  }
}

/** The server didn't take what was signed with it: the next like asks the passkey for a new one. */
export function forgetReactionSession(owner: string) {
  inMemory.delete(owner);
  try {
    window.localStorage.removeItem(sessionKey(owner));
  } catch {
    /* it was only in memory, then */
  }
}

/** The passkey being asked right now, by account: what is pressed meanwhile waits for the same answer. */
const asking = new Map<string, Promise<StoredSession>>();

async function newSession(wallet: NonNullable<ReturnType<typeof usePasskeyWallet>>): Promise<StoredSession> {
  const device = new Ed25519Keypair();
  const key = device.toSuiAddress();
  const expiresAt = Date.now() + SESSION_MS;
  try {
    const grant = await passkey.signMessageWithPasskey(wallet, walletPasskeyProvider(), canonicalReactionSessionBytes(wallet.address, key, expiresAt));
    const session = { key, expiresAt, grant, secret: device.getSecretKey() };
    writeSession(wallet.address, session);
    return session;
  } catch (e) {
    throw passkeyProblem(e, "confirm");
  }
}

/**
 * Sign a like, repost or bookmark. The first one on this browser shows one
 * passkey prompt (the grant), so call it from the press itself; after that
 * they are silent until it runs out.
 */
export function useSignReaction() {
  const wallet = usePasskeyWallet();
  return useCallback(
    async (message: ReactionMessage): Promise<SignedReaction> => {
      if (!wallet) throw new Error(NOT_SIGNED_IN);
      const owner = wallet.address;
      if (message.reactor !== owner) throw new Error("That isn't this wallet's reaction to sign");
      let session = readSession(owner);
      if (!session) {
        const ask = asking.get(owner) ?? newSession(wallet).finally(() => asking.delete(owner));
        asking.set(owner, ask);
        session = await ask;
      }
      const { signature } = await Ed25519Keypair.fromSecretKey(session.secret).signPersonalMessage(canonicalReactionBytes(message));
      return { message, signature, session: { key: session.key, expiresAt: session.expiresAt, grant: session.grant } };
    },
    [wallet],
  );
}
