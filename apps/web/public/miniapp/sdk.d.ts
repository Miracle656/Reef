/** Types for the ReeF Mini App SDK (protocol 1). Copy this file beside your code, or reference it by URL. */

export interface ReefUser {
  /** the user's Sui address (the same on mainnet and testnet) */
  address: string;
  /** base64 of the account's compressed secp256r1 public key (a passkey) */
  publicKey: string;
}

export interface ReefContext {
  host: { name: string; version: string };
  /** the network the user's wallet is on */
  network: "mainnet" | "testnet";
  /** the networks your manifest lists; the default chain is the wallet's network if listed, else the first */
  networks: ("mainnet" | "testnet")[];
  theme: "light" | "dark";
  /** null until the user has agreed to connect() */
  user: ReefUser | null;
}

export type ReefErrorCode =
  /** the page isn't open inside ReeF */
  | "not_in_reef"
  /** the user said no, or closed the request */
  | "rejected"
  /** nobody is signed in to ReeF */
  | "no_account"
  /** connect() hasn't been approved yet */
  | "not_connected"
  /** the request was malformed, or names a network ReeF doesn't know */
  | "invalid_request"
  /** the network refused the transaction when it was tried out */
  | "simulation_failed"
  /** the transaction ran and failed */
  | "execution_failed"
  /** it was signed and sent, and the network's answer got lost: it may have worked. Look `digest` up before you ask again */
  | "unknown_outcome"
  /** another request is already waiting for the user */
  | "busy"
  | "unsupported_method"
  | "internal";

export interface ReefError extends Error {
  code: ReefErrorCode;
  /** with "unknown_outcome": the transaction to look for */
  digest?: string;
}

/** A transaction: a `Transaction` from @mysten/sui (anything with toJSON()), or its JSON string. */
export type ReefTransaction = string | { toJSON(): string | Promise<string> };

export interface Reef {
  version: string;
  protocol: 1;
  isInReef: boolean;
  init(options: { hosts?: string[] }): Reef;
  ready(): Promise<ReefContext>;
  getContext(): Promise<ReefContext>;
  connect(): Promise<ReefUser>;
  signPersonalMessage(input: { message: Uint8Array | string } | Uint8Array | string): Promise<{ bytes: string; signature: string }>;
  signTransaction(input: { transaction: ReefTransaction; chain?: "sui:mainnet" | "sui:testnet" }): Promise<{ bytes: string; signature: string }>;
  signAndExecuteTransaction(input: {
    transaction: ReefTransaction;
    chain?: "sui:mainnet" | "sui:testnet";
  }): Promise<{ digest: string; bytes: string; signature: string; effects: string }>;
  openUrl(url: string): Promise<void>;
  close(): Promise<void>;
  on(event: "accountChanged", fn: (user: ReefUser | null) => void): () => void;
  on(event: "themeChanged", fn: (theme: "light" | "dark") => void): () => void;
}

export declare const reef: Reef;
export default reef;

declare global {
  interface Window {
    reef: Reef;
  }
}
