/**
 * POST /api/invite/brought   { address } -> { brought: boolean }
 *
 * Whether an invite brought this wallet to ReeF less than six months ago
 * (CLAUDE.md D-33). The swap screen asks before it shows a price: if so, 0.5%
 * of the swap goes to the inviter, and if not, nothing does. Nothing about the
 * question is kept. It is a POST so addresses stay out of logs.
 */
import { answerInvite } from "@/lib/server/invite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export const POST = (request: Request) => answerInvite(request, "brought", (invites, body) => invites.brought(body), false);
