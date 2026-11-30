/**
 * What this build of the web app is. No imports, so middleware can read it too.
 *
 * ReeF is a wallet with a feed beside it:
 *
 *   the wallet  runs on NEXT_PUBLIC_SUI_NETWORK (`mainnet` in production: real
 *               money; `testnet`, the default, for trying it with test money).
 *   the feed    profiles, posts, follows and likes. Always on Sui TESTNET, as a
 *               preview, whatever network the wallet is on. It holds no money:
 *               nothing on that side shows a balance or moves a coin.
 *
 * One account does both: a passkey gives the same address on every network.
 *
 *   NEXT_PUBLIC_FEED=0           the wallet alone, no feed
 *   NEXT_PUBLIC_SOCIAL_EXTRAS=1  also show trade, predict and messages. They
 *                                still sign with Google, which is gone, so they
 *                                are hidden until they are moved to the passkey.
 */
export const NETWORK: "mainnet" | "testnet" = process.env.NEXT_PUBLIC_SUI_NETWORK === "mainnet" ? "mainnet" : "testnet";

/** True when the feed is switched off and only the wallet is shown. */
export const WALLET_ONLY = process.env.NEXT_PUBLIC_FEED === "0" || process.env.NEXT_PUBLIC_WALLET_ONLY === "1";

/** The feed: on unless switched off. */
export const FEED = !WALLET_ONLY;

/** Trade, predict and messages: off until they sign with the passkey. */
export const SOCIAL_EXTRAS = FEED && process.env.NEXT_PUBLIC_SOCIAL_EXTRAS === "1";
