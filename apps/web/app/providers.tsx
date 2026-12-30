"use client";

import { useEffect, useState } from "react";
import { SuiClientProvider, WalletProvider, createNetworkConfig } from "@mysten/dapp-kit";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import type { SuiJsonRpcClient } from "@mysten/sui/jsonRpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MiniAppPanel } from "@/components/miniapp-panel";
import { NETWORK, umbraConfig } from "@/lib/config";
import { sendWaitingJoins } from "@/lib/invite";

const { networkConfig } = createNetworkConfig({
  testnet: { url: umbraConfig.fullnodeUrl, network: "testnet" },
  mainnet: { url: "https://fullnode.mainnet.sui.io:443", network: "mainnet" },
});

// Sui shut JSON-RPC off in 2026, so dapp-kit gets a gRPC client. dapp-kit 1.x
// is typed for JSON-RPC but only needs the core API it shares with gRPC; read
// it back through `useChainClient()` (lib/sui-client.ts).
const createClient = (_name: string, config: { url: string; network: "testnet" | "mainnet" }) =>
  new SuiGrpcClient({ baseUrl: config.url, network: config.network }) as unknown as SuiJsonRpcClient;

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  // A wallet made through an invite while there was no connection is counted now.
  useEffect(() => void sendWaitingJoins(), []);
  return (
    <QueryClientProvider client={queryClient}>
      <SuiClientProvider networks={networkConfig} createClient={createClient} defaultNetwork={NETWORK}>
        <WalletProvider autoConnect>
          {children}
          {/* The open mini app sits beside whatever page is showing (lib/miniapp-panel.ts). */}
          <MiniAppPanel />
        </WalletProvider>
      </SuiClientProvider>
    </QueryClientProvider>
  );
}
