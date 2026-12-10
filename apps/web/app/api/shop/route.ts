/**
 * Shops.
 *
 *   GET  /api/shop?handle=<name>   { shop }   the shop at intodreef.xyz/shop/<name>, or null
 *   GET  /api/shop?owner=0x…       { shop }   the shop a wallet has, or null
 *   POST /api/shop                 { message, signature } -> { shop }
 *
 * A shop is public: its name, its price list, its address. Saving one needs
 * the owner's signature over the whole document (`shop.canonicalShopBytes`),
 * so there is no session and nothing to steal. The rules are `createShopService`.
 */
import { shop, wallet } from "@umbra/core";
import { answer, readJson } from "@/lib/server/shop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const handle = q.get("handle");
  if (handle !== null) {
    if (!shop.HandleSchema.safeParse(handle.toLowerCase()).success) return Response.json({ shop: null }, { headers: { "Cache-Control": "no-store" } });
    return answer("read", async (s) => {
      const found = await s.shopAt(handle);
      return { shop: found ? shop.shopToWire(found) : null };
    });
  }
  let owner: string;
  try {
    owner = wallet.parseRecipient(q.get("owner") ?? "");
  } catch {
    return Response.json({ error: "Give a shop's handle or its owner's address." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  return answer("read", async (s) => {
    const found = await s.shopOf(owner);
    return { shop: found ? shop.shopToWire(found) : null };
  });
}

export async function POST(request: Request) {
  const body = await readJson(request);
  return answer("save", async (s) => ({ shop: shop.shopToWire(await s.saveShop(body)) }));
}
