/**
 * SERVER-ONLY (imported by route handlers under app/api). Builds the "Add
 * money" service from environment variables. The rules live in
 * `@umbra/core/server`; this file supplies the real pieces: Linq (or its
 * stand-in), Postgres, and wallet-signature verification.
 *
 * It is OFF until ONRAMP_MODE is set: deploying this code changes nothing and
 * creates no tables.
 *
 * Environment (all server-side, never NEXT_PUBLIC):
 *   ONRAMP_MODE=live|mock      live: Linq's onramp (real bank transfers, mainnet only). mock: a rehearsal, no money moves.
 *   LINQ_API_KEY               live mode: the same key cash-out uses
 *   LINQ_BASE_URL              optional override of Linq's base URL
 *   DATABASE_URL               Postgres (Neon) for the two tables
 *   ONRAMP_ALLOWED_OWNERS      optional: only these wallets may use it (comma-separated full addresses).
 *                              Required for a rehearsal on mainnet, whose bank details are made up.
 *   ONRAMP_MIN_USD / ONRAMP_MAX_USD   per-order limits (default 1 / 500; Linq's own cap is 1000)
 *   ONRAMP_ADOPT_OWNERS        these wallets (comma-separated full addresses) may use the identity their email already has at
 *                              Linq without showing anything: for somebody whose email Google can't speak for, once you know it is them
 *   ONRAMP_ADOPT_EXISTING=1    so may every wallet. Leave it off: anyone who knows an email gets the identity behind it.
 */
import { neon } from "@neondatabase/serverless";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { cashout, createSuiClient, wallet } from "@umbra/core";
import { WALLET_NETWORK } from "@/lib/config";
import { REHEARSAL } from "@/lib/google-trip";
import { createGoogleEmailCheck, createLinqOnrampClient, createMemoryOnrampStore, createMockEmailCheck, createMockLinqOnrampClient, createOnrampService, createSqlOnrampStore, type OnrampService, type OnrampStore } from "@umbra/core/server";

export interface OnrampInfo {
  mode: "live" | "mock";
  network: wallet.WalletNetwork;
  minCents: string;
  maxCents: string;
  google: string | null;
}

/**
 * The client at Google that asks "Is this email yours?" (D-26): `….apps.googleusercontent.com`, which is public. Null
 * until it is made, and an email Linq already has is refused as it always was.
 *
 * It must be a client for this question alone, with https://intodreef.xyz/auth/native as its only address ("Authorized
 * redirect URIs") and no JavaScript origins. The server believes answers given to this client and no other, so one can't
 * be fetched through any other page. The phone app's client has more addresses, and its page there passes answers on.
 */
const GOOGLE_CLIENT: string | null = null;

export type OnrampRuntime = { ok: true; service: OnrampService; info: OnrampInfo } | { ok: false; reason: string };

function centsFromEnv(value: string | undefined, fallback: bigint): bigint {
  if (!value) return fallback;
  try {
    return cashout.toHundredths(value.trim());
  } catch {
    return fallback;
  }
}

async function build(): Promise<OnrampRuntime> {
  const network = WALLET_NETWORK;
  if (!network) return { ok: false, reason: "The wallet isn't switched on." };
  const mode = process.env.ONRAMP_MODE?.trim().toLowerCase();
  if (mode !== "live" && mode !== "mock") return { ok: false, reason: "Adding money isn't set up yet." };
  const mock = mode === "mock";
  const apiKey = process.env.LINQ_API_KEY?.trim();
  if (!mock && !apiKey) return { ok: false, reason: "Adding money isn't set up yet." };
  // Linq takes real naira and delivers on mainnet only.
  if (!mock && network !== "mainnet") return { ok: false, reason: "Adding money needs the wallet on mainnet." };
  // The wallet must list USDC: that is what arrives.
  const walletCfg = wallet.walletConfig(network);
  if (!walletCfg.coins.some((c) => c.symbol === "USDC")) return { ok: false, reason: "This wallet doesn't hold USDC." };

  let allowedOwners: Set<string> | undefined;
  const listed = (process.env.ONRAMP_ALLOWED_OWNERS ?? "").split(",").filter((s) => s.trim());
  if (listed.length) {
    allowedOwners = new Set();
    for (const raw of listed) {
      try {
        allowedOwners.add(wallet.parseRecipient(raw));
      } catch {
        return { ok: false, reason: "ONRAMP_ALLOWED_OWNERS has an entry that isn't a full Sui address." };
      }
    }
  }
  let adoptOwners: Set<string> | undefined;
  for (const raw of (process.env.ONRAMP_ADOPT_OWNERS ?? "").split(",").filter((s) => s.trim())) {
    try {
      (adoptOwners ??= new Set()).add(wallet.parseRecipient(raw));
    } catch {
      return { ok: false, reason: "ONRAMP_ADOPT_OWNERS has an entry that isn't a full Sui address." };
    }
  }
  // A rehearsal shows bank details that don't exist. On mainnet nobody but named wallets may ever see them.
  if (mock && network === "mainnet" && !allowedOwners) return { ok: false, reason: "A rehearsal on mainnet needs ONRAMP_ALLOWED_OWNERS." };

  let store: OnrampStore;
  const databaseUrl = process.env.DATABASE_URL?.trim();
  // ONRAMP_STORE=memory: a rehearsal on somebody's own computer, whatever address its settings name.
  const inMemory = mock && process.env.NODE_ENV !== "production" && (!databaseUrl || process.env.ONRAMP_STORE === "memory");
  if (databaseUrl && !inMemory) {
    const sql = neon(databaseUrl);
    store = createSqlOnrampStore((text, params) => sql.query(text, params) as Promise<Record<string, unknown>[]>);
  } else if (inMemory) {
    // Local rehearsal only: kept in this process (on globalThis, which Next's per-route bundles share).
    const g = globalThis as { __reefOnrampMemoryStore?: OnrampStore };
    store = g.__reefOnrampMemoryStore ??= createMemoryOnrampStore();
  } else {
    return { ok: false, reason: "Adding money has nowhere to keep its records (DATABASE_URL)." };
  }
  await store.init();

  const g = globalThis as { __reefOnrampMockLinq?: ReturnType<typeof createMockLinqOnrampClient> };
  const linq = mock ? (g.__reefOnrampMockLinq ??= createMockLinqOnrampClient()) : createLinqOnrampClient({ apiKey: apiKey!, baseUrl: process.env.LINQ_BASE_URL?.trim() || undefined });

  const client = createSuiClient(walletCfg);
  const minCents = centsFromEnv(process.env.ONRAMP_MIN_USD, 100n);
  const maxCents = centsFromEnv(process.env.ONRAMP_MAX_USD, 50_000n);

  const service = createOnrampService({
    store,
    linq,
    config: { network, minCents, maxCents, allowedOwners, adoptOwners, adoptExistingCustomer: process.env.ONRAMP_ADOPT_EXISTING?.trim() === "1" },
    log: (message) => console.log(message),
    provenEmail: mock ? createMockEmailCheck() : GOOGLE_CLIENT ? createGoogleEmailCheck({ clientId: GOOGLE_CLIENT }) : undefined,
    verifyOwner: async (owner, bytes, signature) => {
      const publicKey = await verifyPersonalMessageSignature(bytes, signature, { client, address: owner });
      return normalizeSuiAddress(publicKey.toSuiAddress()) === normalizeSuiAddress(owner);
    },
  });
  return { ok: true, service, info: { mode: mock ? "mock" : "live", network, minCents: minCents.toString(), maxCents: maxCents.toString(), google: mock ? REHEARSAL : GOOGLE_CLIENT } };
}

let runtime: Promise<OnrampRuntime> | null = null;

/** The service for this server instance, built once. A failed build is retried on the next request. */
export function getOnramp(): Promise<OnrampRuntime> {
  runtime ??= build().catch((e) => {
    runtime = null;
    console.error("[onramp] setup failed:", e instanceof Error ? e.message : e);
    return { ok: false, reason: "Adding money is unavailable right now." } as OnrampRuntime;
  });
  return runtime;
}
