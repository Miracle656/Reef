/**
 * GET /api/balances?owner=0x…: what an address holds in the wallet's coins.
 *
 *   { "balances": [{ "symbol": "USDC", "total": "1540000", "inCoins": "0", "inAddressBalance": "1540000" }] }
 *
 * Amounts are base units, as strings. Public chain data, so no proof of who is
 * asking. The web wallet reads balances from the network itself; this is for
 * the phone app, where one plain HTTPS request is more dependable than the
 * network's own protocol. Display only: a transfer is still checked by the
 * network when it is built.
 */
import { createSuiClient, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const NO_STORE = { "Cache-Control": "no-store" };
const client = walletConfig ? createSuiClient(walletConfig) : null;

export async function GET(request: Request) {
  if (!client || !walletConfig) return Response.json({ balances: [] }, { headers: NO_STORE });
  let owner: string;
  try {
    owner = wallet.parseRecipient(new URL(request.url).searchParams.get("owner") ?? "");
  } catch {
    return Response.json({ error: "owner must be a Sui address" }, { status: 400, headers: NO_STORE });
  }
  try {
    const read = await Promise.race([
      wallet.getWalletBalances(client, owner, walletConfig.coins),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("the network took too long")), 9_000)),
    ]);
    const balances = read.map((b) => ({ symbol: b.coin.symbol, total: b.total.toString(), inCoins: b.inCoins.toString(), inAddressBalance: b.inAddressBalance.toString() }));
    // A few seconds on the CDN: a balance should be fresh, but a screen that polls shouldn't hammer the node.
    return Response.json({ balances }, { headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=20" } });
  } catch (e) {
    console.error("[balances] couldn't read balances:", e instanceof Error ? e.message : e);
    return Response.json({ error: "Balances can't be read right now." }, { status: 502, headers: NO_STORE });
  }
}
