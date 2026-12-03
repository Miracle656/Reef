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
  type ReactionMessage,
  type SignedReaction,
} from "@umbra/core";
import { INDEXER_URL, NETWORK, SPONSOR_API_URL, SPONSOR_MODE, WALLET_ONLY, umbraConfig } from "./config";
import { enokiFlow } from "./enoki";
import { useAuth } from "./auth";
import { passkeyMessage, walletPasskeyProvider } from "./passkey";
import { readReactionSession, writeReactionSession } from "./reaction-session";
import { socialClient } from "./social-client";

/**
 * Signing for the feed (repo CLAUDE.md D-18), the same as the web's
 * `lib/gasless.ts`.
 *
 * The feed's actions cost the person nothing: a sponsor pays the gas and the
 * passkey signs. Each signature is a prompt, so posting, following and editing
 * a profile are one prompt each, and likes, reposts and bookmarks are signed
 * by a key kept on this phone that the passkey allowed once, for 30 days.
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

/** Run a feed transaction with its gas paid: build, sponsor, sign exactly the sponsored bytes, execute. On testnet. */
export function useGasless() {
  const { address, passkeyWallet } = useAuth();

  return useCallback(
    async (tx: Transaction): Promise<{ digest: string }> => {
      if (!address) throw new Error(NOT_SIGNED_IN);
      if (WALLET_ONLY) {
        if (!passkeyWallet) throw new Error(NOT_SIGNED_IN);
        // Whichever sponsor the server really runs: it is set up after this app was built.
        const live = await liveSponsorMode(INDEXER_URL);
        if (live === null) throw new Error("Posting isn't switched on yet: the feed has no gas sponsor.");
        return executeGasless(live ?? SPONSOR_MODE, {
          sponsorUrl: SPONSOR_API_URL,
          client: socialClient,
          tx,
          sender: passkeyWallet.address,
          network: umbraConfig.network,
          sign: async (sponsoredBytes) => {
            try {
              return { signature: await passkey.signTransactionWithPasskey(passkeyWallet, walletPasskeyProvider(), fromBase64(sponsoredBytes)) };
            } catch (e) {
              throw new Error(passkeyMessage(e, "confirm"));
            }
          },
        });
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
    [address, passkeyWallet],
  );
}

// ---- reactions: one prompt, then none for 30 days ------------------------------------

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
        const device = new Ed25519Keypair();
        const key = device.toSuiAddress();
        const expiresAt = Date.now() + REACTION_SESSION_MAX_MS;
        let grant: string;
        try {
          grant = await passkey.signMessageWithPasskey(wallet, walletPasskeyProvider(), canonicalReactionSessionBytes(wallet.address, key, expiresAt));
        } catch (e) {
          throw new Error(passkeyMessage(e, "confirm"));
        }
        session = { key, expiresAt, grant, secret: device.getSecretKey() };
        await writeReactionSession(wallet.address, session);
      }
      const { signature } = await Ed25519Keypair.fromSecretKey(session.secret).signPersonalMessage(canonicalReactionBytes(message));
      return { message, signature, session: { key: session.key, expiresAt: session.expiresAt, grant: session.grant } };
    },
    [address, passkeyWallet],
  );
}
