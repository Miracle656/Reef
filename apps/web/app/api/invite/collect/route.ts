/**
 * POST /api/invite/collect   { address, credentialId } -> { paid, money: { earned, ready, coming } }
 *
 * Pay an inviter what they earned (CLAUDE.md D-33). It needs no signature: the
 * money goes to the address it names, and an address leads to an invite's
 * earnings only together with the id of the passkey the invite was made with.
 * That id is used for this check and isn't kept.
 */
import { answerInvite } from "@/lib/server/invite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = (request: Request) => answerInvite(request, "collect", (invites, body) => invites.collect(body));
