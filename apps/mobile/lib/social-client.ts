import { fetch as expoFetch } from "expo/fetch";
import { createSuiClient } from "@umbra/core";
import { umbraConfig } from "./config";

/**
 * The feed's connection to Sui: always testnet, whatever network the wallet is
 * on (repo CLAUDE.md D-18). Never use the wallet's client for the feed, or the
 * other way round. Expo's `fetch`, for the reason given in wallet-client.ts.
 */
export const socialClient = createSuiClient(umbraConfig, { fetch: expoFetch as unknown as typeof globalThis.fetch });
