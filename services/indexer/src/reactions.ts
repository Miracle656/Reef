/**
 * Off-chain reactions: verify the Sui personal-message signature, then upsert.
 * No on-chain write in Phase 1 — the `post_id` is stable so these could be
 * settled on-chain later (see CLAUDE.md D-2).
 */
import { canonicalReactionBytes, canonicalReactionSessionBytes, REACTION_SESSION_MAX_MS, type SignedReaction } from "@umbra/core";
import type { PrismaClient } from "@prisma/client";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { verifySignedBy } from "./signer";

/** Clocks differ a little between a phone and a server. */
const CLOCK_SLACK_MS = 5 * 60 * 1000;

type OwnerCheck = (owner: string, bytes: Uint8Array, signature: string) => Promise<boolean>;
type Checks = { now?: number; verifyOwner?: OwnerCheck };

/**
 * True iff the reaction is really the reactor's. Either the signature is by a
 * key that may act as `message.reactor` (its own, or one in its address_alias
 * set, see signer.ts), or it comes with a session: the reactor signed a grant
 * naming a device key, the grant hasn't run out, and that key signed this.
 */
export async function verifyReaction(signed: SignedReaction, opts: Checks = {}): Promise<boolean> {
  const verifyOwner = opts.verifyOwner ?? verifySignedBy;
  const bytes = canonicalReactionBytes(signed.message);
  const session = signed.session;
  if (!session) return verifyOwner(signed.message.reactor, bytes, signed.signature);

  const now = opts.now ?? Date.now();
  if (session.expiresAt <= now || session.expiresAt > now + REACTION_SESSION_MAX_MS + CLOCK_SLACK_MS) return false;
  const grantBytes = canonicalReactionSessionBytes(signed.message.reactor, session.key, session.expiresAt);
  if (!(await verifyOwner(signed.message.reactor, grantBytes, session.grant))) return false;
  try {
    const signer = (await verifyPersonalMessageSignature(bytes, signed.signature)).toSuiAddress();
    return normalizeSuiAddress(signer) === normalizeSuiAddress(session.key);
  } catch {
    return false;
  }
}

/** Verify then record a reaction (latest intent wins). Returns false if invalid. */
export async function applyReaction(prisma: PrismaClient, signed: SignedReaction, opts: Checks = {}): Promise<boolean> {
  if (!(await verifyReaction(signed, opts))) return false;
  const m = signed.message;
  // Never later than now: a device whose clock is ahead would have put it in the future, where whoever looks at it marks everything up to then as seen.
  const timestamp = BigInt(Math.min(m.timestamp, opts.now ?? Date.now()));
  await prisma.reaction.upsert({
    where: { postId_reactor_kind: { postId: m.postId, reactor: m.reactor, kind: m.kind } },
    create: { postId: m.postId, reactor: m.reactor, kind: m.kind, value: m.value, timestamp },
    update: { value: m.value, timestamp },
  });
  return true;
}
