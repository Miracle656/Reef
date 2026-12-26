/**
 * SERVER-ONLY. The short codes of claim links, kept in Postgres (DATABASE_URL,
 * the same Neon database as cash-out). A code is a fingerprint of a link's
 * public half, so nothing here has to be trusted: the browser checks it.
 *
 * Links work without this. If it is off or out of reach, new links simply stay
 * long; a short one that was already sent waits until it is back.
 */
import { neon } from "@neondatabase/serverless";
import { claimLink, createSuiClient } from "@umbra/core";
import { createMemoryShortLinkStore, createSqlShortLinkStore, type ShortLinkRow, type ShortLinkStore } from "@umbra/core/server";
import { walletConfig } from "@/lib/config";
import { within } from "./claim-link";

const client = walletConfig ? createSuiClient(walletConfig) : null;

async function build(): Promise<ShortLinkStore> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  let store: ShortLinkStore;
  if (process.env.NODE_ENV !== "production" && (!databaseUrl || process.env.CLAIM_SHORT_STORE === "memory")) {
    // Local runs only. Each route is its own bundle, so the list is on globalThis for them to share.
    const g = globalThis as { __reefShortLinks?: ShortLinkStore };
    store = g.__reefShortLinks ??= createMemoryShortLinkStore();
  } else {
    if (!databaseUrl) throw new Error("DATABASE_URL isn't set");
    const sql = neon(databaseUrl);
    store = createSqlShortLinkStore((text, params) => sql.query(text, params) as Promise<Record<string, unknown>[]>);
  }
  await store.init();
  return store;
}

let building: Promise<ShortLinkStore> | null = null;
const getStore = () =>
  (building ??= build().catch((e) => {
    building = null;
    throw e;
  }));

/** Rows never change, so one that was read once needn't be read again. */
const known = new Map<string, ShortLinkRow>();
const KEEP = 1_000;

/** What a code stands for; null when no link has it. Throws when the table can't be read. */
export async function readShort(code: string): Promise<ShortLinkRow | null> {
  if (!claimLink.isShortCode(code)) return null;
  const hit = known.get(code);
  if (hit) return hit;
  const row = await within(getStore().then((s) => s.get(code)), 5_000);
  if (row) {
    known.set(code, row);
    if (known.size > KEEP) known.delete(known.keys().next().value!);
  }
  return row;
}

/**
 * Keep a short code for a link. Only for one that holds money: that is what
 * stops a stranger filling the table, since every row costs them a real link.
 * Returns what is kept for the code, or null when the link is (still) empty.
 */
export async function keepShort(linkId: string, words: string | null): Promise<ShortLinkRow | null> {
  const keys = claimLink.decodeLinkId(linkId);
  const code = await claimLink.shortCode(linkId);
  const already = await readShort(code);
  if (already) return already;
  if (!client || !walletConfig) throw new Error("The wallet isn't switched on");
  const money = await within(claimLink.readLinkMoney(client, claimLink.linkAddress(keys), walletConfig.coins), 5_000);
  if (money.parts.length === 0) return null;
  return within(getStore().then((s) => s.add({ code, linkId, words, createdAtMs: Date.now() })), 5_000);
}
