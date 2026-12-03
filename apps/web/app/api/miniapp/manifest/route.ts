/**
 * GET /api/miniapp/manifest?origin=https://app.example.com
 *
 * Reads a mini app's manifest from its own web address and returns it checked
 * (lib/miniapp.ts). The browser can't do this itself: most sites don't let
 * other sites fetch their files.
 *
 * This fetches a web address a stranger typed, so it is kept narrow: https on
 * the standard port, a public host name (never an IP address or an internal
 * name), no redirects followed, five seconds, 64 KB.
 */
import { ManifestError, MANIFEST_PATH, isLocalOrigin, miniAppOrigin, parseManifest } from "@/lib/miniapp";

export const runtime = "nodejs";

const MAX_BYTES = 64 * 1024;

function publicHost(origin: string): boolean {
  const { hostname, port } = new URL(origin);
  if (port) return false;
  if (/^[\d.]+$/.test(hostname) || hostname.includes(":")) return false;
  if (!hostname.includes(".")) return false;
  return !/(^|\.)(localhost|local|internal|lan|home|corp|test|invalid|example)$/i.test(hostname);
}

const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function GET(req: Request) {
  let origin: string;
  try {
    origin = miniAppOrigin(new URL(req.url).searchParams.get("origin") ?? "");
  } catch (e) {
    return fail(e instanceof ManifestError ? e.message : "That isn't a web address.", 400);
  }
  // A developer's own computer is reachable only from a ReeF running on that computer.
  const local = isLocalOrigin(origin) && process.env.NODE_ENV !== "production";
  if (!local && !publicHost(origin)) return fail("ReeF can only open apps on a public web address.", 400);

  let res: Response;
  try {
    res = await fetch(origin + MANIFEST_PATH, {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: { accept: "application/json", "user-agent": "ReeF-MiniApps/1" },
      cache: "no-store",
    });
  } catch {
    return fail(`Couldn't reach ${new URL(origin).host}.`, 502);
  }
  if (!res.ok) return fail(`${new URL(origin).host} has no mini app manifest (${MANIFEST_PATH}).`, 404);

  try {
    const raw = await res.text();
    if (raw.length > MAX_BYTES) return fail("That manifest is too large.", 502);
    const app = parseManifest(JSON.parse(raw), origin);
    return Response.json({ app }, { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=3600" } });
  } catch (e) {
    return fail(e instanceof ManifestError ? e.message : "That manifest isn't valid JSON.", 422);
  }
}
