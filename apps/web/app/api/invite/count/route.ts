/**
 * POST /api/invite/count   { key } -> { joined }
 *
 * How many wallets were made through an invite, for the one it belongs to: the
 * key is theirs, and isn't in the link (CLAUDE.md D-32). It is a POST so the
 * key stays out of addresses and logs.
 */
import { answerInvite } from "@/lib/server/invite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export const POST = (request: Request) => answerInvite(request, "count", (invites, body) => invites.joined(body));
