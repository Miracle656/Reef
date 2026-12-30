/**
 * POST /api/invite/join   { message: { code, owner, timestamp }, signature } -> { ok: true }
 *
 * A wallet that was just made through an invite asks to be counted (CLAUDE.md
 * D-32). Its own signature over exactly this is the proof, so there is no
 * session. Sending it twice counts once.
 */
import { answerInvite } from "@/lib/server/invite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export const POST = (request: Request) => answerInvite(request, "join", (invites, body, caller) => invites.join(body, caller));
