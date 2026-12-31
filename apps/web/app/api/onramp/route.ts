/**
 * Add money API.
 *
 *   GET  /api/onramp?owner=0x…   is it available to this wallet, its limits, today's rate
 *   POST /api/onramp             one request: { message, session } (see @umbra/core `onramp`)
 *
 * Every POST is proven to come from the wallet it names, by a session that
 * wallet signed in the last half hour. The rules are in `@umbra/core/server`
 * `createOnrampService`. A request body can carry a person's details or their
 * NIN: it is never logged here.
 */
import { OnrampError } from "@umbra/core/server";
import { getOnramp } from "@/lib/server/onramp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// An identity check can take most of half a minute at the provider.
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_BODY_BYTES = 16_384;

export async function GET(req: Request) {
  const c = await getOnramp();
  if (!c.ok) return Response.json({ available: false, reason: c.reason }, { headers: NO_STORE });
  const owner = new URL(req.url).searchParams.get("owner") ?? "";
  if (!c.service.allows(owner)) return Response.json({ available: false, reason: "Adding money isn't available for this wallet yet." }, { headers: NO_STORE });
  const rate = await c.service.rate().catch(() => null);
  return Response.json({ available: true, ...c.info, rate: rate?.rate ?? null }, { headers: NO_STORE });
}

export async function POST(req: Request) {
  const c = await getOnramp();
  if (!c.ok) return Response.json({ error: c.reason, code: "unavailable" }, { status: 503, headers: NO_STORE });
  const text = await req.text();
  let body: unknown = null;
  try {
    if (text.length <= MAX_BODY_BYTES) body = JSON.parse(text);
  } catch {
    /* handled below */
  }
  if (body === null) return Response.json({ error: "That request isn't valid.", code: "bad_request" }, { status: 400, headers: NO_STORE });
  try {
    return Response.json(await c.service.handle(body), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof OnrampError) return Response.json({ error: e.message, code: e.code }, { status: e.status, headers: NO_STORE });
    // Only the kind of error: a message could carry what the person typed.
    console.error("[onramp] unexpected error:", e instanceof Error ? e.name : typeof e);
    // Only somebody following an order can have paid: to anyone else, a word about transfers is a fright.
    const following = (body as { message?: { action?: unknown } }).message?.action === "get";
    const error = following ? "Something went wrong on our side. If you already made a transfer, it is safe: check the order again in a minute." : "Something went wrong on our side, and nothing was started. Try again in a minute.";
    return Response.json({ error, code: "provider" }, { status: 500, headers: NO_STORE });
  }
}
