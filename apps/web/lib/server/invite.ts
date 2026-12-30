/**
 * SERVER-ONLY (imported by the route handlers under app/api/invite). Builds the
 * invite service. The rules live in `@umbra/core` (`invite`, and
 * `createInviteService` in `@umbra/core/server`); this file supplies Postgres
 * and the check of a wallet's signature.
 *
 * Environment: DATABASE_URL (the same Neon database as shops and reviews). The
 * one table is made on first use if it isn't there. On a local run without a
 * database, or with INVITE_STORE=memory, joins are counted in memory; in
 * production invites aren't counted without one.
 */
import { neon } from "@neondatabase/serverless";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { createSuiClient } from "@umbra/core";
import { InviteError, createInviteService, createMemoryInviteStore, createSqlInviteStore, type InviteService, type InviteStore } from "@umbra/core/server";
import { walletConfig } from "@/lib/config";
import { readJson } from "./shop";

async function build(): Promise<InviteService | null> {
  if (!walletConfig) return null;
  let store: InviteStore;
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (process.env.NODE_ENV !== "production" && (!databaseUrl || process.env.INVITE_STORE === "memory")) {
    // Local runs only. Each API route is its own bundle, so the store is kept on globalThis for the two to share.
    const g = globalThis as { __reefInviteMemoryStore?: InviteStore };
    store = g.__reefInviteMemoryStore ??= createMemoryInviteStore();
  } else if (databaseUrl) {
    const sql = neon(databaseUrl);
    store = createSqlInviteStore((text, params) => sql.query(text, params) as Promise<Record<string, unknown>[]>);
  } else {
    return null;
  }
  await store.init();
  const client = createSuiClient(walletConfig);
  return createInviteService({
    store,
    verifyOwner: async (owner, bytes, signature) => {
      const publicKey = await verifyPersonalMessageSignature(bytes, signature, { client, address: owner });
      return normalizeSuiAddress(publicKey.toSuiAddress()) === normalizeSuiAddress(owner);
    },
  });
}

let service: Promise<InviteService | null> | null = null;

/** The invite service for this server instance, built once. A failed build is tried again on the next request. */
function getInvites(): Promise<InviteService | null> {
  service ??= build().catch((e) => {
    service = null;
    console.error("[invite] setup failed:", e instanceof Error ? e.message : e);
    return null;
  });
  return service;
}

const NO_STORE = { "Cache-Control": "no-store" };

/** Answer one request: its body goes to `run`, and what that gives back, or throws, is the answer. */
export async function answerInvite(request: Request, what: string, run: (service: InviteService, body: unknown) => Promise<unknown>): Promise<Response> {
  const body = await readJson(request, 8192);
  const invites = await getInvites();
  if (!invites) return Response.json({ error: "Invites can't be counted right now." }, { status: 503, headers: NO_STORE });
  try {
    return Response.json(await run(invites, body), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof InviteError) return Response.json({ error: e.message, code: e.code }, { status: e.status, headers: NO_STORE });
    console.error(`[invite] ${what} failed:`, e instanceof Error ? e.message : e);
    return Response.json({ error: "That didn't work. Try again." }, { status: 502, headers: NO_STORE });
  }
}
