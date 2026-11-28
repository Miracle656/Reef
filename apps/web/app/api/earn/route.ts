/**
 * Earn (lending the wallet's dollars on NAVI).
 *
 *   GET  /api/earn[?owner=0x…]   today's rates, and what the owner has deposited
 *   POST /api/earn               { owner, symbol, amount, action } -> { bytes }
 *
 * POST builds a deposit or withdrawal for the owner's address and hands it back
 * UNSIGNED (base64). It needs no proof of who is asking, because it gives
 * nobody anything: only the owner's passkey can sign it, and before it does the
 * app dry-runs the bytes on the network itself and refuses them unless they do
 * exactly what the screen says (`earn.checkEarnOutcome` in @umbra/core).
 *
 * NAVI's SDK runs here, not in the browser or the phone: it calls NAVI's own
 * API and a price service, and is heavy. Mainnet only.
 */
import { toBase64 } from "@mysten/sui/utils";
import { createSuiClient, earn, wallet } from "@umbra/core";
import { buildEarnTx, readEarnPositions, readEarnRates } from "@umbra/core/server";
import { walletConfig } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const NO_STORE = { "Cache-Control": "no-store" };
const coins = walletConfig ? earn.earnCoins(walletConfig) : [];
const client = walletConfig && coins.length > 0 ? createSuiClient(walletConfig) : null;

const within = <T>(work: Promise<T>, ms: number): Promise<T> =>
  Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("took too long")), ms))]);

export async function GET(request: Request) {
  if (!client) return Response.json({ available: false }, { headers: NO_STORE });
  const raw = new URL(request.url).searchParams.get("owner");
  let owner: string | null = null;
  if (raw) {
    try {
      owner = wallet.parseRecipient(raw);
    } catch {
      return Response.json({ error: "owner must be a Sui address" }, { status: 400, headers: NO_STORE });
    }
  }
  try {
    const [rates, positions] = await within(Promise.all([readEarnRates(coins), owner ? readEarnPositions(owner, coins) : Promise.resolve([])]), 12_000);
    return Response.json({ available: rates.length > 0, rates, positions: positions.map((p) => ({ symbol: p.symbol, supplied: p.supplied.toString() })) }, { headers: NO_STORE });
  } catch (e) {
    console.error("[earn] couldn't read NAVI:", e instanceof Error ? e.message : e);
    return Response.json({ error: "Earn can't be read right now." }, { status: 502, headers: NO_STORE });
  }
}

export async function POST(request: Request) {
  if (!client) return Response.json({ error: "Earn isn't available here." }, { status: 503, headers: NO_STORE });
  let body: { owner?: unknown; symbol?: unknown; amount?: unknown; action?: unknown };
  try {
    const text = await request.text();
    if (text.length > 2_000) throw new Error("too big");
    body = JSON.parse(text) as typeof body;
  } catch {
    return Response.json({ error: "That request isn't valid." }, { status: 400, headers: NO_STORE });
  }
  const coin = coins.find((c) => c.symbol === body.symbol);
  const action = body.action === "deposit" || body.action === "withdraw" ? body.action : null;
  let owner: string;
  let amount: bigint;
  try {
    owner = wallet.parseRecipient(String(body.owner ?? ""));
    if (!coin || !action || typeof body.amount !== "string" || !/^\d{1,15}$/.test(body.amount)) throw new Error("bad");
    amount = BigInt(body.amount);
    if (amount < earn.EARN_MIN) throw new Error("bad");
  } catch {
    return Response.json({ error: "That request isn't valid." }, { status: 400, headers: NO_STORE });
  }
  try {
    const bytes = await within(buildEarnTx(client, { owner, coin: coin!, amount, action: action! }), 20_000);
    return Response.json({ bytes: toBase64(bytes) }, { headers: NO_STORE });
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    console.error(`[earn] couldn't build a ${action} of ${coin!.symbol}:`, raw.slice(0, 300));
    // Say the two things a person can act on; everything else is "try again".
    const message = /gas selection|insufficient\s*gas|gas\s*balance|no valid gas/i.test(raw)
      ? "This needs a little SUI in your wallet for the network fee."
      : /insufficient|not enough/i.test(raw)
        ? action === "deposit"
          ? "You don't have enough for this deposit."
          : "That is more than can be withdrawn right now. Try a smaller amount."
        : "Earn couldn't prepare that right now. Nothing moved. Try again in a moment.";
    return Response.json({ error: message }, { status: 422, headers: NO_STORE });
  }
}
