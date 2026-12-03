/**
 * SERVER-ONLY (imported by route handlers under app/api/apps). Builds the app
 * review service and reads the directory. The rules live in `@umbra/core`
 * (`apps`); this file supplies the real pieces: Postgres, wallet-signature
 * verification, Sui's GraphQL service, and DefiLlama's protocol list.
 *
 * Environment: DATABASE_URL (the same Neon database as cash-out). Without it
 * reviews are kept in memory on a local run and are off in production.
 */
import { neon } from "@neondatabase/serverless";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { apps, createSuiClient, wallet } from "@umbra/core";
import { createAppReviewService, createMemoryAppReviewStore, createSqlAppReviewStore, createUsageChecker, type AppReviewService, type AppReviewStore } from "@umbra/core/server";
import { WALLET_NETWORK } from "@/lib/config";

export type AppReviewRuntime = { ok: true; service: AppReviewService } | { ok: false; reason: string };

async function build(): Promise<AppReviewRuntime> {
  let store: AppReviewStore;
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    const sql = neon(databaseUrl);
    store = createSqlAppReviewStore((text, params) => sql.query(text, params) as Promise<Record<string, unknown>[]>);
  } else if (process.env.NODE_ENV !== "production") {
    // Local runs only: reviews live in this process. Each API route is its own
    // bundle, so the list is kept on globalThis for the routes to share.
    const g = globalThis as { __reefAppReviewMemoryStore?: AppReviewStore };
    store = g.__reefAppReviewMemoryStore ??= createMemoryAppReviewStore();
  } else {
    return { ok: false, reason: "Reviews have nowhere to be kept (DATABASE_URL)." };
  }
  await store.init();

  // Reviewers sign with the wallet, so signatures are checked on the wallet's network.
  const client = createSuiClient(wallet.walletConfig(WALLET_NETWORK ?? "mainnet"));
  const service = createAppReviewService({
    store,
    verifyOwner: async (owner, bytes, signature) => {
      const publicKey = await verifyPersonalMessageSignature(bytes, signature, { client, address: owner });
      return normalizeSuiAddress(publicKey.toSuiAddress()) === normalizeSuiAddress(owner);
    },
    // The directory lists mainnet apps, so use is looked for on mainnet whatever the wallet's network.
    hasUsed: createUsageChecker({ network: "mainnet", packages: apps.KNOWN_PACKAGES }),
  });
  return { ok: true, service };
}

let runtime: Promise<AppReviewRuntime> | null = null;

/** The review service for this server instance, built once. A failed build is retried on the next request. */
export function getAppReviews(): Promise<AppReviewRuntime> {
  runtime ??= build().catch((e) => {
    runtime = null;
    console.error("[apps] review setup failed:", e instanceof Error ? e.message : e);
    return { ok: false, reason: "Reviews are unavailable right now." } as AppReviewRuntime;
  });
  return runtime;
}

// ---------------------------------------------------------------------------
// The directory
// ---------------------------------------------------------------------------

const LLAMA_URL = "https://api.llama.fi/protocols";
const DIRECTORY_FRESH_MS = 3600_000;
type Cached = { at: number; list: apps.DirectoryApp[] };
const cache = globalThis as { __reefAppDirectory?: Cached; __reefAppDirectoryPending?: Promise<Cached> };

/**
 * The apps on Sui, from DefiLlama's public list (about 10 MB, so it is read at
 * most once an hour per server instance and the CDN keeps the answer). If
 * DefiLlama can't be read, the last list is served for as long as there is one.
 */
export async function readDirectory(): Promise<apps.DirectoryApp[]> {
  const hit = cache.__reefAppDirectory;
  if (hit && Date.now() - hit.at < DIRECTORY_FRESH_MS) return hit.list;
  cache.__reefAppDirectoryPending ??= (async () => {
    try {
      const res = await fetch(LLAMA_URL, { cache: "no-store", signal: AbortSignal.timeout(20_000), headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(`DefiLlama answered ${res.status}`);
      const list = apps.directoryFromLlama(await res.json());
      if (!list.length) throw new Error("DefiLlama listed no apps on Sui");
      return (cache.__reefAppDirectory = { at: Date.now(), list });
    } finally {
      cache.__reefAppDirectoryPending = undefined;
    }
  })();
  try {
    return (await cache.__reefAppDirectoryPending).list;
  } catch (e) {
    if (hit) return hit.list;
    throw e;
  }
}
