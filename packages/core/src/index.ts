/**
 * @umbra/core — client-safe entrypoint (browser + mobile + indexer).
 * Server-only Enoki sponsorship lives in `@umbra/core/server`.
 */
export * from "./config";
export * from "./sui/client";
export * from "./events";
export * from "./schemas/index";

// contract bindings
export * from "./contracts/args";
export * from "./contracts/profile";
export * from "./contracts/post";
export * from "./contracts/follow";
export * from "./contracts/onboard";
export * from "./contracts/address-alias";

// storage + gasless client
export * as walrus from "./walrus/index";
export { ANSWER_MS, PAYOUT_MS, fetchWithin } from "./fetch-within";
export * from "./auth/sponsor-client";

// wallet on the value network: balances + gasless stablecoin transfers
export * as wallet from "./wallet/index";
// earn: lending the wallet's dollars on NAVI (the client-safe part: amounts and the check before signing)
export * as earn from "./earn/index";
// a wallet's recent history, read from Sui's public GraphQL service
export * as activity from "./wallet/activity";
// asking to be paid: a link and QR code with the amount in it, and knowing when it was paid
export * as payRequest from "./wallet/request";
// claim links: money packed into a web address, for someone who may not have a wallet yet
export * as claimLink from "./claim-link/index";
// invites: a short link that counts who joined through it, and doesn't show whose it is (the half that keeps the count is server-only)
export * as invite from "./invite/index";
// swap SUI for USDC on DeepBook (pulls in the DeepBook SDK: load it lazily in apps)
export * as swap from "./wallet/swap";

// passkey wallets: the account is a passkey (the wallet-only app on mainnet)
export * as passkey from "./passkey/index";

// naira cash-out: signed request shapes, banks, status + amount helpers
// (the half that talks to Linq is server-only: `@umbra/core/server`)
export * as cashout from "./cashout/index";
export * as onramp from "./onramp/index";

// apps: the directory of Sui apps and signed reviews (the half that stores them is server-only)
export * as apps from "./apps/index";
// a shop in the wallet: a signed page with a price list, kept orders and sales (the half that stores them is server-only)
export * as shop from "./shop/index";
// Sui Wrapped: one address's year on mainnet, read from the chain (display only)
export * as wrapped from "./wrapped/index";

// DeepBook v3 (creator-coin markets)
export * as deepbook from "./deepbook/index";
