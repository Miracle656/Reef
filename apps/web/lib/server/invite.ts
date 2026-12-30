/**
 * SERVER-ONLY (imported by the route handlers under app/api/invite). Builds the
 * invite service. The rules live in `@umbra/core` (`invite`, and
 * `createInviteService` in `@umbra/core/server`); this file supplies Postgres
 * and the check of a wallet's signature.
 *
 * Environment: DATABASE_URL (the same Neon database as shops and reviews). The
 * tables are made on first use if they aren't there. On a local run without a
 * database, or with INVITE_STORE=memory, everything is kept in memory; in
 * production invites aren't counted without one. INVITE_POT_KEY is the key of
 * the wallet inviters are paid from (`wallet.INVITERS_WALLET`). Without it what
 * they earned is shown, and waits.
 */
import { after } from "next/server";
import { neon } from "@neondatabase/serverless";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { createSuiClient, wallet } from "@umbra/core";
import {
  InviteError,
  createEarnings,
  createFeeReader,
  createInviteService,
  createLookUp,
  createMemoryEarningsStore,
  createMemoryInviteStore,
  createPayer,
  createSqlEarningsStore,
  createSqlInviteStore,
  type EarningsStore,
  type InviteService,
  type InviteStore,
  type Payer,
  type SqlQuery,
} from "@umbra/core/server";
import { walletConfig } from "@/lib/config";
import { readJson } from "./shop";

interface Stores {
  invites: InviteStore;
  earnings: EarningsStore;
}

function stores(): Stores | null {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (process.env.NODE_ENV !== "production" && (!databaseUrl || process.env.INVITE_STORE === "memory")) {
    // Local runs only. Each API route is its own bundle, so the stores are kept on globalThis for them to share.
    const g = globalThis as { __reefInviteMemory?: Stores };
    return (g.__reefInviteMemory ??= { invites: createMemoryInviteStore(), earnings: createMemoryEarningsStore() });
  }
  if (!databaseUrl) return null;
  const sql = neon(databaseUrl);
  const query: SqlQuery = (text, params) => sql.query(text, params) as Promise<Record<string, unknown>[]>;
  return { invites: createSqlInviteStore(query), earnings: createSqlEarningsStore(query) };
}

const complain = (what: string, e: unknown) => console.error(`[invite] ${what} failed:`, e instanceof Error ? e.message : e);

/** Pays out of the inviters' wallet, or null: then nothing is paid, and what was earned waits. */
function payerFrom(client: Parameters<typeof createPayer>[0], network: string, inviters: string): Payer | null {
  const secret = process.env.INVITE_POT_KEY?.trim();
  if (!secret) return null;
  let key: Ed25519Keypair;
  try {
    key = Ed25519Keypair.fromSecretKey(secret);
  } catch {
    console.error("[invite] INVITE_POT_KEY isn't a key"); // and what it is instead is nobody's business
    return null;
  }
  if (normalizeSuiAddress(key.toSuiAddress()) === normalizeSuiAddress(inviters)) return createPayer(client, key, createLookUp({ network }));
  console.error("[invite] INVITE_POT_KEY is the key of another wallet than swaps pay into");
  return null;
}

async function build(): Promise<InviteService | null> {
  const kept = walletConfig ? stores() : null;
  if (!walletConfig || !kept) return null;
  await kept.invites.init();
  const client = createSuiClient(walletConfig);

  const inviters = wallet.INVITERS_WALLET;
  if (inviters) await kept.earnings.init();
  const coins = walletConfig.coins.filter((c) => c.stable);
  return createInviteService({
    store: kept.invites,
    verifyOwner: async (owner, bytes, signature) => {
      const publicKey = await verifyPersonalMessageSignature(bytes, signature, { client, address: owner });
      return normalizeSuiAddress(publicKey.toSuiAddress()) === normalizeSuiAddress(owner);
    },
    earnings: inviters
      ? createEarnings({
          store: kept.earnings,
          invites: kept.invites,
          readFees: createFeeReader({ network: walletConfig.network, inviters, coins }),
          payer: payerFrom(client, walletConfig.network, inviters),
          coins,
          note: complain,
        })
      : null,
  });
}

let service: Promise<InviteService | null> | null = null;

/** The invite service for this server instance, built once. A failed build is tried again on the next request. */
function getInvites(): Promise<InviteService | null> {
  service ??= build().catch((e) => {
    service = null;
    complain("setup", e);
    return null;
  });
  return service;
}

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Answer one request: its body goes to `run`, with the address it came from, and
 * what that gives back, or throws, is the answer. The service's housekeeping
 * comes after it, so nobody waits for that. (A look before a swap leaves it out:
 * it is asked far more often, and by people who invited nobody.)
 */
export async function answerInvite(request: Request, what: string, run: (service: InviteService, body: unknown, caller: string | undefined) => Promise<unknown>, tidy = true): Promise<Response> {
  const body = await readJson(request, 8192);
  const invites = await getInvites();
  if (!invites) return Response.json({ error: "Invites can't be counted right now." }, { status: 503, headers: NO_STORE });
  try {
    const caller = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || undefined;
    const answer = await run(invites, body, caller);
    if (tidy) after(() => invites.seeThrough().catch((e: unknown) => complain("housekeeping", e)));
    return Response.json(answer, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof InviteError) return Response.json({ error: e.message, code: e.code }, { status: e.status, headers: NO_STORE });
    complain(what, e);
    return Response.json({ error: "That didn't work. Try again." }, { status: 502, headers: NO_STORE });
  }
}
