/**
 * The feed's server, inside the web app.
 *
 * Everything the social side needs from a server (the feed and profiles, likes,
 * the sponsor that pays gas for posts, the image proxy) is the indexer's API
 * (`services/indexer`). It used to run as its own always-on service; here the
 * same code is mounted under `/api/social`, so the feed has no host of its own
 * to pay for or to find suspended (#6).
 *
 * What an always-on process did in the background, reading new posts off the
 * chain every few seconds, happens here when someone asks: a read first brings
 * the database up to date (at most once every few seconds), then answers.
 *
 * The social side runs on Sui testnet whatever network the wallet is on.
 */
import type { Hono } from "hono";
import { testnetConfig } from "@reef/core";
import type { IndexerEnv } from "@reef/indexer/config";
import { pollOnce } from "@reef/indexer/poller";
import { createServer } from "@reef/indexer/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BASE = "/api/social";

function readEnv(): IndexerEnv | null {
  const packageId = process.env.REEF_PACKAGE_ID ?? process.env.UMBRA_PACKAGE_ID ?? process.env.NEXT_PUBLIC_REEF_PACKAGE_ID ?? process.env.NEXT_PUBLIC_UMBRA_PACKAGE_ID;
  const registryId = process.env.REEF_REGISTRY_ID ?? process.env.UMBRA_REGISTRY_ID ?? process.env.NEXT_PUBLIC_REEF_REGISTRY_ID ?? process.env.NEXT_PUBLIC_UMBRA_REGISTRY_ID;
  const databaseUrl = process.env.DATABASE_URL;
  if (!packageId || !registryId || !databaseUrl) return null;
  return {
    umbra: { ...testnetConfig(packageId, registryId), ...(process.env.SUI_GRPC_URL ? { fullnodeUrl: process.env.SUI_GRPC_URL } : {}) },
    databaseUrl,
    port: 0,
    pollIntervalMs: 0,
    graphqlUrl: process.env.SUI_GRAPHQL_URL ?? "https://graphql.testnet.sui.io/graphql",
    enokiApiKey: process.env.ENOKI_PRIVATE_API_KEY || undefined,
    selfSponsorKey: process.env.SPONSOR_SECRET_KEY || undefined,
    selfSponsorMaxGasBudget: BigInt(process.env.SPONSOR_MAX_GAS_BUDGET ?? 50_000_000),
    selfSponsorDailyBudget: BigInt(process.env.SPONSOR_DAILY_BUDGET ?? 10_000_000_000),
    suinsParentName: process.env.SUINS_PARENT_NAME || undefined,
    // No test-dollar faucet and no Walrus renewal from here: neither belongs in a request.
    dusdcFaucetKey: undefined,
    dusdcDripUsd: 0,
    walrusRenewerKey: undefined,
    walrusRenewIntervalMs: 0,
  };
}

let server: { env: IndexerEnv; app: Hono } | null | undefined;
function getServer() {
  if (server === undefined) {
    const env = readEnv();
    server = env ? { env, app: createServer(env, { basePath: BASE }) } : null;
  }
  return server;
}

// ---- catching up with the chain ----------------------------------------------------

/** How fresh the database is kept while people are reading. */
const FRESH_MS = 4_000;
/** The longest a read waits for a catch-up before answering with what is there. */
const WAIT_MS = 2_500;
let lastCaughtUp = 0;
let catching: Promise<void> | null = null;

function catchUp(env: IndexerEnv): Promise<void> {
  if (catching) return catching;
  if (Date.now() - lastCaughtUp < FRESH_MS) return Promise.resolve();
  catching = pollOnce(env)
    .then(() => {
      lastCaughtUp = Date.now();
    })
    .catch((err) => {
      // A read still answers from the database; the next one tries again.
      console.error("[social] catch-up failed:", err instanceof Error ? err.message : err);
    })
    .finally(() => {
      catching = null;
    });
  return catching;
}

async function handle(req: Request): Promise<Response> {
  const s = getServer();
  if (!s) return Response.json({ error: "The feed isn't set up on this deployment." }, { status: 503 });
  const path = new URL(req.url).pathname;
  // Reads of the feed's data (tRPC queries are GETs) first bring it up to date.
  if (req.method === "GET" && path.startsWith(`${BASE}/trpc/`)) {
    await Promise.race([catchUp(s.env), new Promise((done) => setTimeout(done, WAIT_MS))]);
  }
  return s.app.fetch(req);
}

export { handle as GET, handle as POST, handle as OPTIONS };
