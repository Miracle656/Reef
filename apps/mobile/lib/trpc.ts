import { createTRPCClient, httpBatchLink, type TRPCClient } from "@trpc/client";
import type { AppRouter } from "@reef/indexer/router";
import { INDEXER_URL } from "./config";

export const trpc: TRPCClient<AppRouter> = createTRPCClient<AppRouter>({
  links: [httpBatchLink({ url: `${INDEXER_URL}/trpc` })],
});
