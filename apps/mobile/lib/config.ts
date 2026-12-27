import Constants from "expo-constants";
import { parseSponsorMode, testnetConfig, wallet, type SuiNetwork, type UmbraConfig } from "@umbra/core";

const PACKAGE_ID = process.env.EXPO_PUBLIC_UMBRA_PACKAGE_ID ?? "0x0";
const REGISTRY_ID = process.env.EXPO_PUBLIC_UMBRA_REGISTRY_ID ?? "0x0";

export const NETWORK: SuiNetwork = (process.env.EXPO_PUBLIC_SUI_NETWORK as SuiNetwork) ?? "testnet";
/**
 * On mainnet the app is the wallet alone, as on the web (repo CLAUDE.md D-13):
 * no feed, no indexer, and people sign in with a passkey instead of Google.
 * EXPO_PUBLIC_WALLET_ONLY=1 shows the same thing on testnet, with test money.
 */
export const WALLET_ONLY = NETWORK === "mainnet" || process.env.EXPO_PUBLIC_WALLET_ONLY === "1";
/** The wallet's coins and node, when this build is the wallet. */
export const walletConfig = WALLET_ONLY ? devWallet(wallet.walletConfig(NETWORK === "mainnet" ? "mainnet" : "testnet")) : null;

/**
 * Development only, as on the web (apps/web/lib/config.ts): run the wallet
 * against another node (EXPO_PUBLIC_DEV_WALLET_NODE) and count another coin as
 * its dollar (EXPO_PUBLIC_DEV_DOLLAR), so the money screens can be tried with
 * real signatures and pretend money. Never on mainnet, never in a build people install.
 */
function devWallet(config: wallet.WalletConfig): wallet.WalletConfig {
  if (!__DEV__ || config.network === "mainnet") return config;
  const node = process.env.EXPO_PUBLIC_DEV_WALLET_NODE;
  const dollar = process.env.EXPO_PUBLIC_DEV_DOLLAR;
  return { ...config, fullnodeUrl: node || config.fullnodeUrl, coins: dollar ? config.coins.map((c) => (c.symbol === "USDC" ? { ...c, type: dollar } : c)) : config.coins };
}

/** The web address ReeF passkeys belong to. Must match the web wallet's, or they are different wallets. */
export const PASSKEY_RP_ID = process.env.EXPO_PUBLIC_PASSKEY_RP_ID ?? "intodreef.xyz";
/** The web wallet: prices and history are read from its API, and what the phone can't do yet opens there. */
export const WALLET_API_URL = process.env.EXPO_PUBLIC_WALLET_API_URL ?? "https://intodreef.xyz";

/** Development only: an address to show the wallet screens for without signing in (see lib/auth.tsx). */
export const WALLET_PREVIEW = /^0x[0-9a-fA-F]{64}$/.test(process.env.EXPO_PUBLIC_WALLET_PREVIEW ?? "") ? process.env.EXPO_PUBLIC_WALLET_PREVIEW!.toLowerCase() : null;

/** Address that owns uploaded Walrus blobs so the indexer can renew them (#7). */
const WALRUS_BLOB_OWNER = process.env.EXPO_PUBLIC_WALRUS_BLOB_OWNER || undefined;
export const umbraConfig: UmbraConfig = devFeed(testnetConfig(PACKAGE_ID, REGISTRY_ID, { walrusBlobOwner: WALRUS_BLOB_OWNER }));

/** Development only: one local server in place of the feed's node and picture store (EXPO_PUBLIC_DEV_FEED), so posting can be tried without posting. */
function devFeed(config: UmbraConfig): UmbraConfig {
  const at = __DEV__ ? process.env.EXPO_PUBLIC_DEV_FEED : undefined;
  return at ? { ...config, fullnodeUrl: at, walrus: { ...config.walrus, publishers: [`${at}/walrus/v1/blobs`], aggregators: [`${at}/walrus/v1/blobs`] } } : config;
}

/**
 * The indexer runs on the same machine as the Expo dev server, so derive its
 * host from Metro's host (e.g. "192.168.1.66:8081" → "192.168.1.66") instead of
 * hardcoding a LAN IP that changes with the network. EXPO_PUBLIC_INDEXER_URL
 * still wins if explicitly set (e.g. a tunnel or deployed indexer).
 */
function devIndexerUrl(): string {
  const hostUri = Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost ?? "";
  const host = hostUri.split(":")[0];
  return host ? `http://${host}:3001` : "http://localhost:3001";
}

/**
 * The feed (repo CLAUDE.md D-18): profiles, posts, follows and likes on Sui
 * TESTNET, beside the wallet and signed by the same passkey. In the wallet
 * build its server is the web app's own (`/api/social`), so there is no other
 * host to run. It holds no money: nothing on that side shows a balance or
 * moves a coin. EXPO_PUBLIC_FEED=0 leaves the wallet alone.
 */
export const FEED = WALLET_ONLY && process.env.EXPO_PUBLIC_FEED !== "0" && PACKAGE_ID !== "0x0" && REGISTRY_ID !== "0x0";
/** Trade, predict, messages, creator coins: only in the old Google build. They don't sign with a passkey yet. */
export const SOCIAL_EXTRAS = !WALLET_ONLY;

export const INDEXER_URL = (
  WALLET_ONLY ? process.env.EXPO_PUBLIC_SOCIAL_API_URL ?? `${WALLET_API_URL}/api/social` : process.env.EXPO_PUBLIC_INDEXER_URL ?? devIndexerUrl()
).replace(/\/+$/, "");
export const SPONSOR_API_URL = process.env.EXPO_PUBLIC_SPONSOR_API_URL ?? `${INDEXER_URL}/sponsor`;
/** "enoki" (default) or "self" (our own sponsor key, address-balance gas; see #11). */
export const SPONSOR_MODE = parseSponsorMode(process.env.EXPO_PUBLIC_SPONSOR_MODE);
export const SUINS_MINT_URL = `${INDEXER_URL}/suins/mint`;

/** Walrus image served through the indexer proxy (reachable + correct Content-Type). */
export const imgUrl = (blobId: string) => `${INDEXER_URL}/img/${blobId}`;

export const ENOKI_PUBLIC_API_KEY = process.env.EXPO_PUBLIC_ENOKI_PUBLIC_API_KEY;
export const GOOGLE_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;

// Google Web OAuth clients reject custom schemes, so zkLogin redirects to an
// HTTPS bounce page (apps/web /auth/native) that forwards the token to
// umbra://auth. Set this to the deployed bounce URL, e.g.
// https://<your-web-domain>/auth/native. Must be registered in the Google Web
// client AND the Enoki portal as an authorized redirect.
export const OAUTH_REDIRECT_URL = process.env.EXPO_PUBLIC_OAUTH_REDIRECT_URL;

export const isConfigured = PACKAGE_ID !== "0x0" && REGISTRY_ID !== "0x0";
export const isAuthConfigured = Boolean(ENOKI_PUBLIC_API_KEY && GOOGLE_CLIENT_ID);
