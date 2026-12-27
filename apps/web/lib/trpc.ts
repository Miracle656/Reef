import { createTRPCClient, httpBatchLink, type TRPCClient } from "@trpc/client";
import type { AppRouter } from "@umbra/indexer/router";
import { INDEXER_URL } from "./config";

/**
 * Typed tRPC client to the indexer feed/profile/graph API. What is asked at the
 * same moment goes in one request, all of it in the address: a page of posts
 * would make that longer than servers take, so it is split.
 */
export const trpc: TRPCClient<AppRouter> = createTRPCClient<AppRouter>({
  links: [httpBatchLink({ url: `${INDEXER_URL}/trpc`, maxURLLength: 6000 })],
});
