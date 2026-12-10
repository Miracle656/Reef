/**
 * Orders.
 *
 *   POST /api/shop/orders            { owner, coin, amount, note? } or { owner, items: [{ id, qty }], note? } -> { order }
 *   GET  /api/shop/orders?owner=0x…  { orders }   the shop's sales; needs one of its sales keys in `x-reef-sales-key`
 *
 * Anyone may make an order to pay a wallet: it is a request, and only a real
 * payment turns it into a sale. Prices for listed items come from the shop's
 * own list. The sales list says who bought what, so it is read only by a
 * device the owner let in (a key whose hash the owner signed into the shop).
 */
import { shop, wallet } from "@umbra/core";
import { answer, readJson } from "@/lib/server/shop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(request: Request) {
  const body = await readJson(request);
  return answer("order", async (s) => ({ order: shop.orderToWire(await s.createOrder(body)) }));
}

export async function GET(request: Request) {
  let owner: string;
  try {
    owner = wallet.parseRecipient(new URL(request.url).searchParams.get("owner") ?? "");
  } catch {
    return Response.json({ error: "owner must be a Sui address" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const key = request.headers.get("x-reef-sales-key") ?? "";
  return answer("sales", async (s) => ({ orders: (await s.sales(owner, key)).map(shop.orderToWire) }));
}
