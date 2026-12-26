/**
 * GET /api/claim/<public half of a link>: how much waits in it, or what became
 * of it. Public facts from the chain; the half of a link that opens it never
 * comes here.
 */
import { claimLink } from "@umbra/core";
import { readLinkFacts } from "@/lib/server/claim-link";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return Response.json(await readLinkFacts(id), { headers: { "Cache-Control": "public, s-maxage=3, stale-while-revalidate=10" } });
  } catch (e) {
    if (e instanceof claimLink.ClaimLinkError) return Response.json({ error: e.message }, { status: 400, headers: NO_STORE });
    console.error("[claim] couldn't read a link:", e instanceof Error ? e.message : e);
    return Response.json({ error: "This link can't be read right now." }, { status: 502, headers: NO_STORE });
  }
}
