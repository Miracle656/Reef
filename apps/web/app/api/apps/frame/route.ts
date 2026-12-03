/**
 * GET /api/apps/frame?id=llama:<slug>
 *   { "frame": "https://app.example.com/" }   the address to show in a frame
 *   { "frame": null }                          the site doesn't allow it (or didn't answer)
 *
 * Whether a listed app's site lets ReeF show it in a frame, read from the
 * headers the site answers with (`apps.canBeFramed`). The browser can't see
 * another site's headers, and without this the panel would come up blank for
 * most apps. The address comes from the directory, never from the caller, and
 * every hop of a redirect must be https on a public host name.
 */
import { apps } from "@umbra/core";
import { readDirectory } from "@/lib/server/apps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const NO_STORE = { "Cache-Control": "no-store" };
const KEEP = { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" };
const MAX_HOPS = 4;

function publicHttps(url: URL): boolean {
  const { protocol, hostname, port } = url;
  if (protocol !== "https:" || port) return false;
  if (/^[\d.]+$/.test(hostname) || hostname.includes(":") || !hostname.includes(".")) return false;
  return !/(^|\.)(localhost|local|internal|lan|home|corp|test|invalid|example)$/i.test(hostname);
}

async function frameAddress(start: string, by: string): Promise<string | null> {
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!publicHttps(url)) return null;
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(6000),
      // Sites answer a browser's request for a page; some send different headers to anything else.
      headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; ReeF-Apps/1; +https://intodreef.xyz/apps)" },
      cache: "no-store",
    });
    void res.body?.cancel();
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (next) {
      url = new URL(next, url);
      continue;
    }
    if (!res.ok) return null;
    const allowed = apps.canBeFramed({ xFrameOptions: res.headers.get("x-frame-options"), csp: res.headers.get("content-security-policy") }, by);
    return allowed ? url.toString() : null;
  }
  return null;
}

export async function GET(request: Request) {
  const here = new URL(request.url);
  const id = here.searchParams.get("id") ?? "";
  if (!id.startsWith("llama:") || !apps.AppIdSchema.safeParse(id).success) {
    return Response.json({ error: "id isn't a listed app" }, { status: 400, headers: NO_STORE });
  }
  try {
    const app = (await readDirectory()).find((a) => a.id === id);
    if (!app) return Response.json({ frame: null }, { headers: NO_STORE });
    return Response.json({ frame: await frameAddress(app.url, here.origin) }, { headers: KEEP });
  } catch {
    // Couldn't ask: say no for now, and ask again next time.
    return Response.json({ frame: null }, { headers: NO_STORE });
  }
}
