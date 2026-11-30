import { createSuiClient } from "@umbra/core";
import { umbraConfig } from "./config";

/**
 * The feed's chain: Sui testnet, whatever network the wallet is on. Everything
 * social that reads or writes the chain (finding a profile, posting,
 * following) uses this client, never the wallet's.
 */
export const socialClient = createSuiClient(umbraConfig);
