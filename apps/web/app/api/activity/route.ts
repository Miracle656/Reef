/**
 * GET /api/activity?owner=0x…: the wallet's recent history (money in, money
 * out, swaps), newest first.
 *
 *   { "items": [{ digest, at, kind, counterparty, changes: [{ symbol, decimals, amount }] }] }
 *
 * Read from Sui's public GraphQL service. Everything here is already public on
 * the chain for any address, so it needs no proof of who is asking. It is
 * served from here so every device gets the same short-lived answer from the
 * CDN and the browser needs no second network to trust. Display only.
 */
import { activity, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const KEEP = { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=60" };
const NO_STORE = { "Cache-Control": "no-store" };
const READ_TIMEOUT_MS = 9_000;

export async function GET(request: Request) {
  if (!walletConfig) return Response.json({ items: [] }, { headers: KEEP });
  let owner: string;
  try {
    owner = wallet.parseRecipient(new URL(request.url).searchParams.get("owner") ?? "");
  } catch {
    return Response.json({ error: "owner must be a Sui address" }, { status: 400, headers: NO_STORE });
  }
  try {
    const items = await activity.readActivity(walletConfig, owner, { signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
    const body = items.map((i) => ({ ...i, changes: i.changes.map((c) => ({ ...c, amount: c.amount.toString() })) }));
    return Response.json({ items: body }, { headers: KEEP });
  } catch (e) {
    console.error("[activity] couldn't read history:", e instanceof Error ? e.message : e);
    return Response.json({ error: "History can't be read right now." }, { status: 502, headers: NO_STORE });
  }
}
