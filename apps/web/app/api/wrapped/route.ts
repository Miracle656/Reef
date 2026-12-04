/**
 * GET /api/wrapped?address=0x…[&before=cursor]: a batch of what an address sent on Sui mainnet this
 * year, newest first, cut down to what Sui Wrapped counts (packages/core/src/wrapped).
 *
 *   { rows: [{ t, ok, gas, calls, coins, kind }], older: cursor | null, since?: ms | null }
 *
 * `since` (the address's first transaction ever) comes with the first batch only.
 * The page asks again with `older` until it is null. Everything here is public on
 * the chain for any address, so it needs no proof of who is asking, and the CDN may
 * keep an answer for a few minutes.
 */
import { isValidSuiAddress, normalizeSuiAddress } from "@mysten/sui/utils";
import { wrapped } from "@umbra/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const KEEP = { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" };
const NO_STORE = { "Cache-Control": "no-store" };
/** Pages (of 50) per batch, and how long a batch may take before it hands back what it has. */
const PAGES = 6;
const BUDGET_MS = 8_000;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const raw = url.searchParams.get("address") ?? "";
  if (!/^0x[0-9a-fA-F]{1,64}$/.test(raw) || !isValidSuiAddress(normalizeSuiAddress(raw))) {
    return Response.json({ error: "That isn't a Sui address." }, { status: 400, headers: NO_STORE });
  }
  const address = normalizeSuiAddress(raw);
  const first = url.searchParams.get("before");
  if (first !== null && !/^[A-Za-z0-9+/=_-]{1,400}$/.test(first)) {
    return Response.json({ error: "before isn't a cursor" }, { status: 400, headers: NO_STORE });
  }
  const started = Date.now();
  try {
    const rows: wrapped.WrappedRow[] = [];
    let before = first;
    const since = first === null ? wrapped.readFirstEver(address, { signal: AbortSignal.timeout(BUDGET_MS) }).catch(() => null) : null;
    for (let i = 0; i < PAGES; i++) {
      const page = await wrapped.readWrappedPage(address, { before, signal: AbortSignal.timeout(BUDGET_MS) });
      rows.push(...page.rows);
      before = page.older;
      if (!before || Date.now() - started > BUDGET_MS) break;
    }
    return Response.json({ rows, older: before, ...(since ? { since: await since } : {}) }, { headers: KEEP });
  } catch (e) {
    console.error("[wrapped] couldn't read the year:", e instanceof Error ? e.message : e);
    return Response.json({ error: "Sui's history can't be read right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}
