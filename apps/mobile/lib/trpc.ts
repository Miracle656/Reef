import { createTRPCClient, httpBatchLink, type TRPCClient } from "@trpc/client";
import { ANSWER_MS, fetchWithin } from "@umbra/core";
import type { AppRouter } from "@umbra/indexer/router";
import { INDEXER_URL } from "./config";

export const trpc: TRPCClient<AppRouter> = createTRPCClient<AppRouter>({
  links: [httpBatchLink({ url: `${INDEXER_URL}/trpc`, fetch: (url, init) => fetchWithin(ANSWER_MS, url, init as RequestInit) })],
});
