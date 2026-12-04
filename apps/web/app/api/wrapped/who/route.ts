/**
 * GET /api/wrapped/who?q=alice.sui | 0x…: whose year Sui Wrapped should read.
 *
 *   { address, name }   name is the SuiNS name typed, or the address's default one, or null
 *
 * 404 when a name belongs to nobody, 400 when it is neither a name nor an address.
 */
import { wrapped } from "@umbra/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

const KEEP = { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" };
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 120);
  if (!wrapped.parseWrappedInput(q)) return Response.json({ error: "Type a Sui address (0x…) or a .sui name." }, { status: 400, headers: NO_STORE });
  try {
    const who = await wrapped.resolveWrappedOwner(q, { signal: AbortSignal.timeout(7_000) });
    if (!who) return Response.json({ error: "Nobody holds that name on Sui mainnet." }, { status: 404, headers: KEEP });
    return Response.json(who, { headers: KEEP });
  } catch (e) {
    console.error("[wrapped] couldn't look up a name:", e instanceof Error ? e.message : e);
    return Response.json({ error: "That name can't be looked up right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}
