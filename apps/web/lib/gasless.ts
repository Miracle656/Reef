"use client";

import { useCallback } from "react";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import type { Transaction } from "@mysten/sui/transactions";
import { fromBase64 } from "@mysten/sui/utils";
import { canonicalReactionBytes, canonicalReactionSessionBytes, executeGasless, liveSponsorMode, passkey, REACTION_SESSION_MAX_MS, type ReactionMessage, type ReactionSession, type SignedReaction } from "@umbra/core";
import { SOCIAL_API_URL, SPONSOR_API_URL, SPONSOR_MODE, umbraConfig } from "./config";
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
 *     the account for 30 days (`useSignReaction`).
 * Browsers only allow a passkey prompt soon after a tap: call these from a
 * click handler.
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

/**
 * Run a feed transaction with its gas paid: build -> sponsor -> the passkey
 * signs exactly the sponsored bytes -> execute. On the feed's testnet.
 */
export function useGasless() {
  const wallet = usePasskeyWallet();
  return useCallback(
    async (tx: Transaction): Promise<{ digest: string }> => {
      if (!wallet) throw new Error(NOT_SIGNED_IN);
      // Whichever sponsor the server really runs; the build's own setting is the fallback.
      const live = await liveSponsorMode(SOCIAL_API_URL);
      if (live === null) throw new Error("Posting isn't switched on yet: the feed has no gas sponsor.");
      return executeGasless(live ?? SPONSOR_MODE, {
        sponsorUrl: SPONSOR_API_URL,
        client: socialClient,
        tx,
        sender: wallet.address,
        network: umbraConfig.network,
        sign: async (sponsoredBytes) => {
          try {
            return { signature: await passkey.signTransactionWithPasskey(wallet, walletPasskeyProvider(), fromBase64(sponsoredBytes)) };
          } catch (e) {
            throw passkeyProblem(e, "confirm");
          }
        },
      });
    },
    [wallet],
  );
}

// ---- reactions: one prompt, then none for 30 days ------------------------------------

interface StoredSession extends ReactionSession {
  /** the device key (`suiprivkey…`). It can only react: see ReactionSessionSchema in core. */
  secret: string;
}

const sessionKey = (owner: string) => `reef:reaction-session:${owner}`;
/** Don't hand out a session about to run out mid-scroll. */
const NEARLY_OVER_MS = 60 * 60 * 1000;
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

/**
 * Sign a like, repost or bookmark. The first one on this browser shows one
 * passkey prompt (the grant); after that they are silent until it runs out.
 */
export function useSignReaction() {
  const wallet = usePasskeyWallet();
  return useCallback(
    async (message: ReactionMessage): Promise<SignedReaction> => {
      if (!wallet) throw new Error(NOT_SIGNED_IN);
      if (message.reactor !== wallet.address) throw new Error("That isn't this wallet's reaction to sign");
      let session = readSession(wallet.address);
      if (!session) {
        const device = new Ed25519Keypair();
        const key = device.toSuiAddress();
        const expiresAt = Date.now() + REACTION_SESSION_MAX_MS;
        let grant: string;
        try {
          grant = await passkey.signMessageWithPasskey(wallet, walletPasskeyProvider(), canonicalReactionSessionBytes(wallet.address, key, expiresAt));
        } catch (e) {
          throw passkeyProblem(e, "confirm");
        }
        session = { key, expiresAt, grant, secret: device.getSecretKey() };
        writeSession(wallet.address, session);
      }
      const { signature } = await Ed25519Keypair.fromSecretKey(session.secret).signPersonalMessage(canonicalReactionBytes(message));
      return { message, signature, session: { key: session.key, expiresAt: session.expiresAt, grant: session.grant } };
    },
    [wallet],
  );
}
