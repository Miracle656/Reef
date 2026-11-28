import { SuiGrpcClient } from "@mysten/sui/grpc";
import type { UmbraConfig } from "../config";

/**
 * Create a Sui gRPC client for the configured fullnode. Sui JSON-RPC was shut
 * off on public fullnodes in 2026, so everything goes through the transport-
 * agnostic core API (`client.core` / `ClientWithCoreApi`) over gRPC-web.
 */
export function createSuiClient(
  cfg: Pick<UmbraConfig, "network" | "fullnodeUrl">,
  options: {
    /**
     * The `fetch` to make requests with. A browser's and Node's own are fine and
     * are the default. React Native's is not: gRPC-web sends and reads raw bytes,
     * which it mishandles, so the phone app passes Expo's (`expo/fetch`).
     */
    fetch?: typeof globalThis.fetch;
  } = {},
): SuiGrpcClient {
  return new SuiGrpcClient({ baseUrl: cfg.fullnodeUrl, network: cfg.network, ...(options.fetch ? { fetch: options.fetch } : {}) });
}
