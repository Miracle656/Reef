/**
 * GET /api/chart?range=1h|1d|1w|1m: SUI's dollar price over time, for the
 * coin page's chart.
 *
 *   { "points": [[ms, price], …] }   oldest first; price in dollars
 *
 * Read from DeepBook's public indexer (the SUI/USDC pool's candles): the same
 * market the wallet swaps on and reads its price from. Mainnet's prices are
 * shown on testnet too, since test SUI has no market. Display only: nothing
 * that moves money is worked out from these numbers.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/** How each range is drawn: candle size, and how many of them. */
const RANGES: Record<string, { interval: string; limit: number; keep: number }> = {
  "1h": { interval: "1m", limit: 60, keep: 30 },
  "1d": { interval: "15m", limit: 96, keep: 120 },
  "1w": { interval: "1h", limit: 168, keep: 600 },
  "1m": { interval: "4h", limit: 180, keep: 1800 },
};
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const range = RANGES[new URL(request.url).searchParams.get("range") ?? "1d"];
  if (!range) return Response.json({ error: "range must be 1h, 1d, 1w or 1m" }, { status: 400, headers: NO_STORE });
  try {
    const res = await fetch(`https://deepbook-indexer.mainnet.mystenlabs.com/ohclv/SUI_USDC?interval=${range.interval}&limit=${range.limit}`, {
      signal: AbortSignal.timeout(9_000),
    });
    if (!res.ok) throw new Error(`the indexer answered ${res.status}`);
    const body = (await res.json()) as { candles?: unknown };
    if (!Array.isArray(body.candles)) throw new Error("no candles in the answer");
    // [time, open, high, low, close, volume], newest first
    const points = (body.candles as unknown[])
      .map((c) => (Array.isArray(c) ? [Number(c[0]), Number(c[4])] : null))
      .filter((p): p is [number, number] => p !== null && Number.isFinite(p[0]) && Number.isFinite(p[1]) && (p[1] ?? 0) > 0)
      .sort((a, b) => a[0] - b[0]);
    if (points.length < 2) throw new Error("too few candles to draw");
    return Response.json({ points }, { headers: { "Cache-Control": `public, s-maxage=${range.keep}, stale-while-revalidate=${range.keep * 4}` } });
  } catch (e) {
    console.error("[chart] couldn't read SUI's price history:", e instanceof Error ? e.message : e);
    return Response.json({ error: "The chart can't be loaded right now." }, { status: 502, headers: NO_STORE });
  }
}
