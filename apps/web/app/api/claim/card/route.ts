/**
 * GET /api/claim/card?id=<public half of a claim link>: the picture chat apps
 * show for it, 1200 by 630.
 *
 * The amount on it is what the chain says waits at the link's address, read
 * here and now. Nothing in the web address can put a number on it, and an empty
 * link gets a picture that promises nothing. `v` in the address only makes an
 * app fetch a new picture when the money has changed.
 */
import sharp from "sharp";
import { claimLink } from "@umbra/core";
import { DESIGNS, NEUTRAL, cardSvg, faded } from "@/lib/claim-art/poster";
import { readLinkFacts, type LinkFacts } from "@/lib/server/claim-link";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/** Pictures already drawn, by what is on them. Two links for $10 share one. */
const drawn = new Map<string, Promise<Buffer>>();
const KEEP = 60;

function draw(key: string, svg: () => string): Promise<Buffer> {
  const hit = drawn.get(key);
  if (hit) return hit;
  const work = sharp(Buffer.from(svg())).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  drawn.set(key, work);
  work.catch(() => drawn.delete(key));
  if (drawn.size > KEEP) drawn.delete(drawn.keys().next().value!);
  return work;
}

const picture = async (body: Promise<Buffer>, cache: string) => new Response(new Uint8Array(await body), { headers: { "Content-Type": "image/jpeg", "Cache-Control": cache } });

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  let look: claimLink.LinkLook;
  try {
    look = claimLink.decodeLinkId(id).look;
  } catch {
    return Response.json({ error: "That isn't a ReeF link." }, { status: 404, headers: { "Cache-Control": "public, s-maxage=3600" } });
  }
  const facts: LinkFacts | null = await readLinkFacts(id).catch(() => null);
  const design = DESIGNS[look.card];
  if (facts?.state === "waiting" && facts.amount) {
    const cache = "public, max-age=60, s-maxage=60, stale-while-revalidate=300";
    if (look.surprise) return picture(draw(`${look.card}:surprise`, () => cardSvg(design, { line: "Open it to see how much" })), cache);
    const amount = facts.amount;
    return picture(draw(`${look.card}:${amount}`, () => cardSvg(design, { amount })), cache);
  }
  if (facts?.state === "claimed" || facts?.state === "returned") return picture(draw(`${look.card}:${facts.state}`, () => cardSvg(faded(design), { line: facts.state === "returned" ? "Taken back" : "Already collected" })), "public, max-age=3600, s-maxage=86400");
  // Empty, or nobody can say: once only, so the right picture can replace it.
  return picture(draw(facts?.state === "unknown" ? "nothing" : "unread", () => cardSvg(NEUTRAL, facts?.state === "unknown" ? { line: "Nothing in here" } : null)), "no-store");
}
