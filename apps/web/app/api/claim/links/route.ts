/**
 * GET /api/claim/links?owner=0x…[&pages=4]: the claim links a wallet made in its
 * last `pages` pages of 50 transactions, newest first, and where each stands. Worked out from the wallet's public history on the
 * chain, so it needs no proof of who is asking and nothing is kept here.
 */
import { wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { listOwnLinks } from "@/lib/server/claim-link";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MOST_PAGES = 20;
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  if (!walletConfig) return Response.json({ links: [], more: false }, { headers: NO_STORE });
  const asked = new URL(request.url).searchParams;
  const pages = Math.min(Math.max(Number.parseInt(asked.get("pages") ?? "4", 10) || 4, 1), MOST_PAGES);
  let owner: string;
  try {
    owner = wallet.parseRecipient(asked.get("owner") ?? "");
  } catch {
    return Response.json({ error: "owner must be a Sui address" }, { status: 400, headers: NO_STORE });
  }
  try {
    return Response.json(await listOwnLinks(owner, walletConfig, pages), { headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=30" } });
  } catch (e) {
    console.error("[claim] couldn't list a wallet's links:", e instanceof Error ? e.message : e);
    return Response.json({ error: "Your links can't be read right now." }, { status: 502, headers: NO_STORE });
  }
}
