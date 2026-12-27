/**
 * SERVER-ONLY (imported by the route handlers under app/api/shop, and by
 * ./asked-for, which reads what a shared link is about). Builds the shop
 * service. The rules live in `@umbra/core` (`shop`, and `createShopService` in
 * `@umbra/core/server`); this file supplies the real pieces: Postgres,
 * wallet-signature verification, and the chain.
 *
 * Environment: DATABASE_URL (the same Neon database as cash-out and reviews).
 * The two tables are made on first use if they aren't there. On a local run
 * without a database, or with SHOP_STORE=memory, shops are kept in memory; in
 * production they are off without one.
 */
import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { activity, createSuiClient, wallet } from "@umbra/core";
import { createMemoryShopStore, createShopService, createSqlShopStore, type ChainTransfer, type ShopService, type ShopStore } from "@umbra/core/server";
import { HISTORY_NETWORK, walletConfig } from "@/lib/config";

export type ShopRuntime = { ok: true; service: ShopService } | { ok: false; reason: string };

async function build(): Promise<ShopRuntime> {
  if (!walletConfig) return { ok: false, reason: "The wallet isn't switched on." };
  let store: ShopStore;
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (process.env.NODE_ENV !== "production" && (!databaseUrl || process.env.SHOP_STORE === "memory")) {
    // Local runs only: shops live in this process. Each API route is its own
    // bundle, so the store is kept on globalThis for the routes to share.
    const g = globalThis as { __reefShopMemoryStore?: ShopStore };
    store = g.__reefShopMemoryStore ??= createMemoryShopStore();
  } else if (databaseUrl) {
    const sql = neon(databaseUrl);
    store = createSqlShopStore((text, params) => sql.query(text, params) as Promise<Record<string, unknown>[]>);
  } else {
    return { ok: false, reason: "Shops have nowhere to be kept (DATABASE_URL)." };
  }
  await store.init();

  // Development only: the same other node the wallet page can be pointed at, so a paid order can be tried with test money.
  const devNode = process.env.NODE_ENV !== "production" ? process.env.NEXT_PUBLIC_DEV_WALLET_NODE : undefined;
  const client = createSuiClient(devNode ? { ...walletConfig, fullnodeUrl: devNode } : walletConfig);
  const config = walletConfig;

  const service = createShopService({
    store,
    network: config.network,
    coins: config.coins,
    verifyOwner: async (owner, bytes, signature) => {
      const publicKey = await verifyPersonalMessageSignature(bytes, signature, { client, address: owner });
      return normalizeSuiAddress(publicKey.toSuiAddress()) === normalizeSuiAddress(owner);
    },
    readTransfer: async (digest): Promise<ChainTransfer | null> => {
      let res;
      try {
        res = await client.core.getTransaction({ digest, include: { balanceChanges: true, transaction: true }, signal: AbortSignal.timeout(6_000) });
      } catch (e) {
        // The node says "not found" for a transaction it doesn't have; anything else is the node.
        if (/not.?found|could not find|unknown|no such/i.test(e instanceof Error ? e.message : String(e))) return null;
        throw e;
      }
      const t = res.Transaction ?? res.FailedTransaction;
      if (!t) return null;
      return {
        success: res.$kind === "Transaction" && t.status.success,
        sender: t.transaction.sender ?? "",
        atMs: t.timestampMs ?? null,
        changes: (t.balanceChanges ?? []).map((c) => ({ address: c.address, coinType: c.coinType, amount: BigInt(c.amount) })),
      };
    },
    recentActivity: (owner) => activity.readActivity({ ...config, network: HISTORY_NETWORK }, owner, { signal: AbortSignal.timeout(8_000) }),
    newId: () => randomBytes(16).toString("hex"),
  });
  return { ok: true, service };
}

let runtime: Promise<ShopRuntime> | null = null;

/** The shop service for this server instance, built once. A failed build is retried on the next request. */
export function getShops(): Promise<ShopRuntime> {
  runtime ??= build().catch((e) => {
    runtime = null;
    console.error("[shop] setup failed:", e instanceof Error ? e.message : e);
    return { ok: false, reason: "Shops are unavailable right now." } as ShopRuntime;
  });
  return runtime;
}

const NO_STORE = { "Cache-Control": "no-store" };

/** Read a small JSON body, or null. */
export async function readJson(request: Request, max = 32_768): Promise<unknown> {
  try {
    const text = await request.text();
    if (text.length > max) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Run one shop call and turn what it throws into an answer. */
export async function answer(what: string, run: (service: ShopService) => Promise<unknown>): Promise<Response> {
  const rt = await getShops();
  if (!rt.ok) return Response.json({ error: rt.reason, off: true }, { status: 503, headers: NO_STORE });
  try {
    return Response.json(await run(rt.service), { headers: NO_STORE });
  } catch (e) {
    const known = e as { code?: unknown; status?: unknown; message?: unknown };
    if (typeof known?.code === "string" && typeof known.status === "number" && typeof known.message === "string") {
      return Response.json({ error: known.message, code: known.code }, { status: known.status, headers: NO_STORE });
    }
    console.error(`[shop] ${what} failed:`, e instanceof Error ? e.message : e);
    return Response.json({ error: "That didn't work. Try again." }, { status: 502, headers: NO_STORE });
  }
}
