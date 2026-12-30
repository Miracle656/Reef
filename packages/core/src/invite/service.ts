/**
 * SERVER-ONLY. The rules for invites, with storage and signature checking
 * injected so the whole flow is unit-tested.
 *
 *  - Only a new wallet's own signature puts it under an invite. It is made
 *    while the wallet is (see `invite.canonicalInviteBytes`).
 *  - A wallet counts once, for the invite it came with first.
 *  - The number is read with the inviter's key, not with the code in the link.
 *
 * What this can't tell is a person from a script: keys are free to make, so
 * anyone could raise their own number. Today that number is worth nothing.
 * Before it is worth something, look at what the wallets counted have really
 * done on the chain, and whether they did anything before their row was written.
 */
import { INVITE_LASTS_MS, InviteKeySchema, SignedJoinSchema, canonicalInviteBytes, inviteCode, joinedWallet } from "./index";
import type { InviteStore } from "./store";

export class InviteError extends Error {
  constructor(
    readonly code: "bad_request" | "stale" | "bad_signature" | "too_many",
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface InviteDeps {
  store: InviteStore;
  verifyOwner: (owner: string, bytes: Uint8Array, signature: string) => Promise<boolean>;
  now?: () => number;
  /** joins taken in a day, everyone's together: what a flood of made-up wallets can add to the table */
  dailyLimit?: number;
}

export interface InviteService {
  /** Count a new wallet for the invite it signed for. Sending it again changes nothing. */
  join(body: unknown): Promise<{ ok: true }>;
  /** How many wallets joined through the invite this key belongs to. */
  joined(body: unknown): Promise<{ joined: number }>;
}

const DAY_MS = 24 * 3600_000;

export function createInviteService({ store, verifyOwner, now = Date.now, dailyLimit = 20_000 }: InviteDeps): InviteService {
  return {
    async join(body) {
      const parsed = SignedJoinSchema.safeParse(body);
      if (!parsed.success) throw new InviteError("bad_request", "That invite couldn't be read.", 400);
      const { message: m, signature } = parsed.data;
      // The time is the phone's own word for it, and some run hours ahead: only a join that says it is old is turned away.
      if (now() - m.timestamp > INVITE_LASTS_MS) throw new InviteError("stale", "That invite is too old.", 400);

      const ok = await verifyOwner(m.owner, canonicalInviteBytes(m), signature).catch(() => false);
      if (!ok) throw new InviteError("bad_signature", "The signature doesn't match this wallet.", 401);

      if ((await store.countSince(now() - DAY_MS)) >= dailyLimit) throw new InviteError("too_many", "Too many people joined today. It will be counted later.", 429);
      await store.add({ wallet: await joinedWallet(m.owner), code: m.code, createdAtMs: now() });
      return { ok: true };
    },
    async joined(body) {
      const parsed = InviteKeySchema.safeParse(body);
      if (!parsed.success) throw new InviteError("bad_request", "That isn't an invite's key.", 400);
      return { joined: await store.countFor(await inviteCode(parsed.data.key)) };
    },
  };
}
