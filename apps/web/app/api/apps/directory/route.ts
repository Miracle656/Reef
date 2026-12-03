/**
 * GET /api/apps/directory: the apps on Sui, biggest first.
 *   { "apps": [{ id, name, description, iconUrl, url, category, tvlUsd, twitter }] }
 * Public information, read from DefiLlama on the server so a phone doesn't
 * download their whole list, and kept by the CDN for an hour.
 */
import { readDirectory } from "@/lib/server/apps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET() {
  try {
    const list = await readDirectory();
    return Response.json({ apps: list }, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
  } catch (e) {
    console.error("[apps] couldn't read the directory:", e instanceof Error ? e.message : e);
    return Response.json({ error: "The app list can't be read right now." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
