import { parseSponsorMode, testnetConfig, wallet, type UmbraConfig } from "@umbra/core";
import { FEED, NETWORK, SOCIAL_EXTRAS, WALLET_ONLY } from "./mode";

const PACKAGE_ID = process.env.NEXT_PUBLIC_UMBRA_PACKAGE_ID ?? "0x0";
const REGISTRY_ID = process.env.NEXT_PUBLIC_UMBRA_REGISTRY_ID ?? "0x0";

/**
 * The wallet's network, and what else this build shows beside the wallet.
 * All defined in lib/mode.ts.
 */
export { FEED, NETWORK, SOCIAL_EXTRAS, WALLET_ONLY };

/**
 * How people sign in: a passkey (fingerprint, face or screen lock), everywhere.
 * The account is the passkey and signs for itself, on the wallet's network and
 * on the feed's testnet alike. Google sign-in (zkLogin through Enoki) is gone:
 * its mainnet access is a paid plan, and two sign-ins meant two accounts.
 */
export const SIGN_IN = "passkey" as "passkey" | "google";

/** Shared Umbra config from public env. */
/** Address that owns uploaded Walrus blobs so the indexer can renew them (#7). */
const WALRUS_BLOB_OWNER = process.env.NEXT_PUBLIC_WALRUS_BLOB_OWNER || undefined;

export const umbraConfig: UmbraConfig = testnetConfig(PACKAGE_ID, REGISTRY_ID, { walrusBlobOwner: WALRUS_BLOB_OWNER });

/** The wallet (balances, sending, cash-out) runs on the app's own network, in every build. */
export const WALLET_NETWORK: wallet.WalletNetwork | null = NETWORK;
export const walletConfig = WALLET_NETWORK ? devWallet(wallet.walletConfig(WALLET_NETWORK)) : null;

/**
 * Development only, and gone from a production build: run the wallet against
 * another node (NEXT_PUBLIC_DEV_WALLET_NODE, e.g. devnet's) and count another
 * coin as its dollar (NEXT_PUBLIC_DEV_DOLLAR, a coin type), so the money
 * screens can be tried with real signatures and pretend money.
 */
function devWallet(config: wallet.WalletConfig): wallet.WalletConfig {
  if (process.env.NODE_ENV === "production" || config.network === "mainnet") return config;
  const node = process.env.NEXT_PUBLIC_DEV_WALLET_NODE;
  const dollar = process.env.NEXT_PUBLIC_DEV_DOLLAR;
  return { ...config, fullnodeUrl: node || config.fullnodeUrl, coins: dollar ? config.coins.map((c) => (c.symbol === "USDC" ? { ...c, type: dollar } : c)) : config.coins };
}

/** Which of Sui's public history services goes with the wallet's node: the network's own, or devnet's when development points there. */
export const HISTORY_NETWORK: string = process.env.NODE_ENV !== "production" && NETWORK !== "mainnet" && process.env.NEXT_PUBLIC_DEV_WALLET_NODE?.includes("devnet") ? "devnet" : NETWORK;

/**
 * The feed's server: the feed and profiles, likes, the sponsor that pays gas for
 * posts. It runs inside this app (app/api/social), so by default it is this
 * same address. NEXT_PUBLIC_SOCIAL_API_URL points it at an indexer running
 * somewhere else. (The older NEXT_PUBLIC_INDEXER_URL / NEXT_PUBLIC_SPONSOR_API_URL
 * named a separate host that no longer runs, and are not read any more.)
 */
export const SOCIAL_API_URL = (process.env.NEXT_PUBLIC_SOCIAL_API_URL ?? "/api/social").replace(/\/+$/, "");
export const SPONSOR_API_URL = `${SOCIAL_API_URL}/sponsor`;
/** "enoki" (default) or "self" (our own sponsor key, address-balance gas; see #11). */
export const SPONSOR_MODE = parseSponsorMode(process.env.NEXT_PUBLIC_SPONSOR_MODE);
/** #10 passkey recovery UI. OFF until a real zkLogin account has been checked with
 *  address_alias on the production URL (docs/passkey-recovery.md). Set to "1" to enable. */
export const PASSKEY_RECOVERY = process.env.NEXT_PUBLIC_PASSKEY_RECOVERY === "1";
/**
 * The web address passkeys belong to (the WebAuthn RP ID), e.g. `reef.app`. A
 * passkey only works on that address and its subdomains, for good, so on
 * mainnet it has to be set on purpose: a wallet made on a throwaway preview
 * address would be stranded there with real money in it. Unset on testnet means
 * the page's own host. A pasted URL is cut down to its host.
 */
export const PASSKEY_RP_ID =
  (process.env.NEXT_PUBLIC_PASSKEY_RP_ID ?? "")
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/:?#].*$/, "") || undefined;
export const INDEXER_URL = SOCIAL_API_URL;
export const SUINS_MINT_URL = `${INDEXER_URL}/suins/mint`;

/** Whether onboarding/posting can actually execute (package published + sponsor set). */
export const isConfigured = PACKAGE_ID !== "0x0" && REGISTRY_ID !== "0x0";
