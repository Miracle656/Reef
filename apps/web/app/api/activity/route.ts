/**
 * GET /api/activity?owner=0x…[&before=cursor]: the wallet's history, a page at a time (money in, money
 * out, swaps), newest first.
 *
 *   kind is in | out | swap | fee | cashout (a send to one of this wallet's own cash-out addresses)
 *   { "items": [{ digest, at, kind, counterparty, changes: [{ symbol, decimals, amount }] }] }
 *
 * Read from Sui's public GraphQL service. Everything here is already public on
 * the chain for any address, so it needs no proof of who is asking. It is
 * served from here so every device gets the same short-lived answer from the
 * CDN and the browser needs no second network to trust. Display only.
 */
import { activity, wallet } from "@umbra/core";
import { HISTORY_NETWORK, walletConfig } from "@/lib/config";
import { getCashout } from "@/lib/server/cashout";
import { settleReturned } from "@/lib/server/claim-link";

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
  // Where an older page starts: an opaque cursor the service handed out earlier.
  const before = new URL(request.url).searchParams.get("before");
  if (before !== null && !/^[A-Za-z0-9+/=_-]{1,400}$/.test(before)) {
    return Response.json({ error: "before isn't a cursor" }, { status: 400, headers: NO_STORE });
  }
  try {
    const [page, deposits] = await Promise.all([
      activity.readActivityPage({ ...walletConfig, network: HISTORY_NETWORK }, owner, { before, signal: AbortSignal.timeout(READ_TIMEOUT_MS) }),
      // Which sends were cash-outs. History still shows (as plain sends) if this can't be read.
      getCashout()
        .then((c) => (c.ok ? c.service.depositAddresses(owner) : []))
        .catch(() => [] as string[]),
    ]);
    const items = await settleReturned(activity.markCashouts(page.items, deposits), owner);
    const body = items.map((i) => ({ ...i, changes: i.changes.map((c) => ({ ...c, amount: c.amount.toString() })) }));
    return Response.json({ items: body, older: page.older }, { headers: KEEP });
  } catch (e) {
    console.error("[activity] couldn't read history:", e instanceof Error ? e.message : e);
    return Response.json({ error: "History can't be read right now." }, { status: 502, headers: NO_STORE });
  }
}
