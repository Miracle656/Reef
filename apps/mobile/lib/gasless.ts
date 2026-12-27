import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import type { Transaction } from "@mysten/sui/transactions";
import { fromBase64 } from "@mysten/sui/utils";
import {
  canonicalReactionBytes,
  canonicalReactionSessionBytes,
  executeGasless,
  liveSponsorMode,
  passkey,
  REACTION_SESSION_MAX_MS,
  SponsorHttpError,
  type ReactionMessage,
  type SignedReaction,
} from "@umbra/core";
import { INDEXER_URL, NETWORK, SPONSOR_API_URL, SPONSOR_MODE, WALLET_ONLY, umbraConfig } from "./config";
import { enokiFlow } from "./enoki";
import { useAuth } from "./auth";
import { passkeyMessage, walletPasskeyProvider } from "./passkey";
import { useLeft } from "./here";
import { readReactionSession, writeReactionSession, type StoredReactionSession } from "./reaction-session";
import { socialClient } from "./social-client";

/**
 * Signing for the feed (repo CLAUDE.md D-18), the same as the web's
 * `lib/gasless.ts`.
 *
 * The feed's actions cost the person nothing: a sponsor pays the gas and the
 * passkey signs. Each signature is a prompt, so posting, following and editing
 * a profile are one prompt each, and likes, reposts and bookmarks are signed
 * by a key kept on this phone that the passkey allowed once, for 29 days.
 *
 * The old Google build (not the wallet build) still signs with its zkLogin key.
 */

const NOT_SIGNED_IN = "Open your wallet first";

/** Whether the feed's server is up and can pay for a post. Without a sponsor the feed is read-only. */
export function useFeedReady() {
  return useQuery({
    queryKey: ["feed-health"],
    staleTime: 60_000,
    queryFn: async () => {
      const mode = await liveSponsorMode(INDEXER_URL);
      return { up: mode !== undefined, canPost: Boolean(mode) };
    },
  });
}

/** What went wrong, written for people: the screens show it as it is (`plainly` in lib/people.ts). */
export class Said extends Error {}

/** The passkey had signed, and then no clear answer came: it may be done, or not. Trying again blindly could do it twice. */
export class MaybeDone extends Said {
  constructor() {
    super("No clear answer came back, so it may have gone through already. Look before you try again.");
  }
}
/** The screen was left before the passkey could be asked. */
class Left extends Said {
  constructor() {
    super("Not sent: you left before your passkey could be asked.");
  }
}
const noAnswer = (e: unknown) => e instanceof TypeError || (e instanceof SponsorHttpError && e.status >= 500);

/**
 * Run a feed transaction with its gas paid: build, sponsor, sign exactly the
 * sponsored bytes, execute. On testnet.
 *
 * `told` hears when the passkey is about to be asked, and when it has
 * answered. If it throws, nothing is signed.
 */
export function useGasless() {
  const { address, passkeyWallet } = useAuth();
  const left = useLeft();

  return useCallback(
    async (tx: Transaction, told?: (at: "passkey" | "sending") => void): Promise<{ digest: string }> => {
      if (!address) throw new Error(NOT_SIGNED_IN);
      if (WALLET_ONLY) {
        if (!passkeyWallet) throw new Error(NOT_SIGNED_IN);
        // Whichever sponsor the server really runs: it is set up after this app was built.
        const live = await liveSponsorMode(INDEXER_URL);
        if (live === null) throw new Error("The feed is for reading only right now.");
        let signed = false;
        try {
          return await executeGasless(live ?? SPONSOR_MODE, {
            sponsorUrl: SPONSOR_API_URL,
            client: socialClient,
            tx,
            sender: passkeyWallet.address,
            network: umbraConfig.network,
            sign: async (sponsoredBytes) => {
              told?.("passkey");
              if (left()) throw new Left();
              let signature: string;
              try {
                signature = await passkey.signTransactionWithPasskey(passkeyWallet, walletPasskeyProvider(), fromBase64(sponsoredBytes));
              } catch (e) {
                throw new Error(passkeyMessage(e, "confirm"));
              }
              signed = true;
              told?.("sending");
              return { signature };
            },
          });
        } catch (e) {
          throw signed && noAnswer(e) ? new MaybeDone() : e;
        }
      }
      const keypair = await enokiFlow.getKeypair({ network: NETWORK });
      return executeGasless(SPONSOR_MODE, {
        sponsorUrl: SPONSOR_API_URL,
        client: socialClient,
        tx,
        sender: address,
        network: NETWORK,
        sign: async (sponsoredBytes) => {
          const { signature } = await keypair.signTransaction(fromBase64(sponsoredBytes));
          return { signature };
        },
      });
    },
    [address, passkeyWallet, left],
  );
}

// ---- reactions: one prompt, then none for 29 days ------------------------------------

/** The server takes none that ends later than the longest time from now, by its own clock. This one may be up to a day behind. */
const SESSION_MS = REACTION_SESSION_MAX_MS - 24 * 60 * 60 * 1000;
/** The passkey being asked right now, by account: what is pressed meanwhile waits for the same answer. */
const asking = new Map<string, Promise<StoredReactionSession>>();

async function newSession(wallet: passkey.PasskeyWallet): Promise<StoredReactionSession> {
  const device = new Ed25519Keypair();
  const key = device.toSuiAddress();
  const expiresAt = Date.now() + SESSION_MS;
  let grant: string;
  try {
    grant = await passkey.signMessageWithPasskey(wallet, walletPasskeyProvider(), canonicalReactionSessionBytes(wallet.address, key, expiresAt));
  } catch (e) {
    throw new Error(passkeyMessage(e, "confirm"));
  }
  const session = { key, expiresAt, grant, secret: device.getSecretKey() };
  await writeReactionSession(wallet.address, session);
  return session;
}

/**
 * Sign a like, repost or bookmark. The first one on this phone shows one
 * passkey prompt (the grant); after that they are silent until it runs out.
 */
export function useSignReaction() {
  const { address, passkeyWallet } = useAuth();
  return useCallback(
    async (message: ReactionMessage): Promise<SignedReaction> => {
      if (!address) throw new Error(NOT_SIGNED_IN);
      if (!WALLET_ONLY) {
        const keypair = await enokiFlow.getKeypair({ network: NETWORK });
        const { signature } = await keypair.signPersonalMessage(canonicalReactionBytes(message));
        return { message, signature };
      }
      const wallet = passkeyWallet;
      if (!wallet) throw new Error(NOT_SIGNED_IN);
      if (message.reactor !== wallet.address) throw new Error("That isn't this wallet's reaction to sign");
      let session = await readReactionSession(wallet.address);
      if (!session) {
        const ask = asking.get(wallet.address) ?? newSession(wallet).finally(() => asking.delete(wallet.address));
        asking.set(wallet.address, ask);
        session = await ask;
      }
      const { signature } = await Ed25519Keypair.fromSecretKey(session.secret).signPersonalMessage(canonicalReactionBytes(message));
      return { message, signature, session: { key: session.key, expiresAt: session.expiresAt, grant: session.grant } };
    },
    [address, passkeyWallet],
  );
}
