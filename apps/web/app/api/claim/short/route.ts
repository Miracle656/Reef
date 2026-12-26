/**
 * The short codes of claim links.
 *
 *   GET  /api/claim/short?code=<code>   { id, words }: the public half it stands for, and the locked name and note
 *   POST /api/claim/short               { id, words } -> { code, words }: keep a code for a link that holds money
 *
 * No proof of who is asking: a code is worked out from the public half, the
 * words are locked with a key that never comes here, and the first row stays.
 * 409 means the money isn't seen there yet: ask again in a moment.
 */
import { claimLink } from "@umbra/core";
import { keepShort, readShort } from "@/lib/server/claim-short";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const NO_STORE = { "Cache-Control": "no-store" };
const say = (error: string, status: number) => Response.json({ error }, { status, headers: NO_STORE });

export async function GET(request: Request) {
  try {
    const row = await readShort(new URL(request.url).searchParams.get("code") ?? "");
    return row ? Response.json({ id: row.linkId, words: row.words }, { headers: NO_STORE }) : say("No link has that code.", 404);
  } catch (e) {
    console.error("[claim] couldn't look a short link up:", e instanceof Error ? e.message : e);
    return say("This link can't be looked up right now.", 503);
  }
}

export async function POST(request: Request) {
  let id: string;
  let words: string | null;
  try {
    const text = await request.text();
    if (text.length > 2_000) throw new Error("too long");
    const body = JSON.parse(text) as { id?: unknown; words?: unknown };
    if (typeof body.id !== "string") throw new Error("no id");
    claimLink.decodeLinkId(body.id);
    id = body.id;
    if (body.words !== null && (typeof body.words !== "string" || body.words.length > claimLink.SEALED_MAX || !/^[1-9A-HJ-NP-Za-km-z]+$/.test(body.words))) throw new Error("bad words");
    words = body.words;
  } catch {
    return say("That isn't a ReeF link.", 400);
  }
  try {
    const row = await keepShort(id, words);
    return row ? Response.json({ code: row.code, words: row.words }, { headers: NO_STORE }) : say("There is no money in that link yet.", 409);
  } catch (e) {
    console.error("[claim] couldn't keep a short link:", e instanceof Error ? e.message : e);
    return say("Short links are unavailable right now.", 503);
  }
}
