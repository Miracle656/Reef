/**
 * One order. Its id is long and random; knowing it is what lets someone see
 * and pay it.
 *
 *   GET  /api/shop/orders/<id>   { order }
 *   POST /api/shop/orders/<id>   { action, digest? } -> { order }
 *
 *     intend  the payer is about to send `digest` for this order (said before sending)
 *     check   look at the chain: has it been paid? (`digest` is the payer's own transaction, if it has one)
 *     refund  the shop sent the money back in `digest`
 *     cancel  nobody is going to pay this
 *
 * None of these needs a signature, because none of them is taken on trust:
 * paid and refunded are what the chain shows, and a payment settles one order.
 */
import { shop } from "@umbra/core";
import { answer, readJson } from "@/lib/server/shop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params;
  return answer("read order", async (s) => ({ order: shop.orderToWire(await s.order(id)) }));
}

export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await readJson(request, 2048)) as { action?: unknown; digest?: unknown } | null;
  const action = body?.action;
  const digest = typeof body?.digest === "string" ? body.digest : undefined;
  const bad = () => Response.json({ error: "That request couldn't be read." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  if (action === "intend") {
    if (!digest) return bad();
    return answer("intend", async (s) => {
      await s.intend(id, digest);
      return { order: shop.orderToWire(await s.order(id)) };
    });
  }
  if (action === "check") return answer("check", async (s) => ({ order: shop.orderToWire(await s.settle(id, digest)) }));
  if (action === "refund") {
    if (!digest) return bad();
    return answer("refund", async (s) => ({ order: shop.orderToWire(await s.refund(id, digest)) }));
  }
  if (action === "cancel") return answer("cancel", async (s) => ({ order: shop.orderToWire(await s.cancel(id)) }));
  return bad();
}
