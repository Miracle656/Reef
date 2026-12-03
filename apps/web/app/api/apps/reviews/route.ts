/**
 * App reviews (CLAUDE.md D-20).
 *
 *   GET  /api/apps/reviews            { ratings: [{ app, count, average, usedCount }] }  every app with reviews
 *   GET  /api/apps/reviews?app=<id>   { rating, reviews: [{ owner, rating, text, used, createdAtMs, updatedAtMs }] }
 *   POST /api/apps/reviews            { message, signature } -> the app's reviews as they now stand
 *
 * Reading needs no proof: reviews are public. Writing needs the wallet's
 * signature over the review itself (`apps.canonicalReviewBytes`), so there is
 * no session and nothing to steal. The rules are `createAppReviewService`.
 */
import { apps } from "@umbra/core";
import { AppReviewError } from "@umbra/core/server";
import { getAppReviews } from "@/lib/server/apps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const NO_STORE = { "Cache-Control": "no-store" };
const BRIEFLY = { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=120" };

export async function GET(request: Request) {
  const app = new URL(request.url).searchParams.get("app");
  if (app !== null && !apps.AppIdSchema.safeParse(app).success) {
    return Response.json({ error: "app isn't an app id" }, { status: 400, headers: NO_STORE });
  }
  const runtime = await getAppReviews();
  // No reviews to show is an answer, not an error: the directory still works without them.
  if (!runtime.ok) return Response.json(app ? { rating: { app, count: 0, average: 0, usedCount: 0 }, reviews: [], off: runtime.reason } : { ratings: [], off: runtime.reason }, { headers: NO_STORE });
  try {
    // One app's reviews change the moment someone writes one, and that person is looking at them.
    if (app) return Response.json(await runtime.service.forApp(app), { headers: NO_STORE });
    return Response.json({ ratings: await runtime.service.ratings() }, { headers: BRIEFLY });
  } catch (e) {
    console.error("[apps] couldn't read reviews:", e instanceof Error ? e.message : e);
    return Response.json({ error: "Reviews can't be read right now." }, { status: 502, headers: NO_STORE });
  }
}

export async function POST(request: Request) {
  const runtime = await getAppReviews();
  if (!runtime.ok) return Response.json({ error: runtime.reason }, { status: 503, headers: NO_STORE });
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 8192) throw new Error("too long");
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "That review couldn't be read." }, { status: 400, headers: NO_STORE });
  }
  try {
    return Response.json(await runtime.service.submit(body), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof AppReviewError) return Response.json({ error: e.message, code: e.code }, { status: e.status, headers: NO_STORE });
    console.error("[apps] couldn't save a review:", e instanceof Error ? e.message : e);
    return Response.json({ error: "The review couldn't be saved. Try again." }, { status: 502, headers: NO_STORE });
  }
}
