/**
 * SERVER-ONLY. The rules for invites, with storage and signature checking
 * injected so the whole flow is unit-tested.
 *
 *  - Only a new wallet's own signature puts it under an invite. It is made
 *    while the wallet is (see `invite.canonicalInviteBytes`).
 *  - A wallet counts once, for the invite it came with first.
 *  - The number is read with the inviter's key, not with the code in the link.
 *  - What was earned is paid to the wallet the invite was made from, and to no
 *    other: the address is half of what the code is worked out from.
 *
 * What this can't tell is a person from a script, or a new wallet from an old
 * one: keys are free to make, so anyone could raise their own number, or invite
 * themselves. The number is worth nothing. What is earned comes out of a fee
 * that was really paid (`earnings.ts`), so inviting oneself is a quarter off
 * one's own fee, and never a way to be paid for nothing.
 */
import type { Earned, Earnings } from "./earnings";
import { INVITE_LASTS_MS, InviteCollectSchema, InviteKeySchema, SignedJoinSchema, canonicalInviteBytes, inviteCode, inviteKey, joinedWallet, type InviteMoneySchema } from "./index";
import type { InviteStore } from "./store";
import type { z } from "zod";

export class InviteError extends Error {
  constructor(
    readonly code: "bad_request" | "stale" | "bad_signature" | "too_many" | "closed",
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
  /** null while ReeF takes no fee: then there is nothing to earn */
  earnings?: Earnings | null;
}

/** As it goes over the wire: `InviteMoneySchema` reads it. */
export type InviteMoneySent = z.input<typeof InviteMoneySchema>;

export interface InviteService {
  /** Count a new wallet for the invite it signed for. Sending it again changes nothing. */
  join(body: unknown): Promise<{ ok: true }>;
  /** How many wallets joined through the invite this key belongs to, and what it earned. */
  joined(body: unknown): Promise<{ joined: number; money: InviteMoneySent | null }>;
  /** Pay an inviter what they earned, to the wallet their invite was made from. */
  collect(body: unknown): Promise<{ paid: string; money: InviteMoneySent }>;
  /** Housekeeping, after somebody was answered: what no inviter is owed goes on to ReeF. */
  passOn(): Promise<void>;
}

const DAY_MS = 24 * 3600_000;

const sent = ({ earned, ready, coming }: Earned): InviteMoneySent => ({ earned: String(earned), ready: String(ready), coming: String(coming) });

export function createInviteService({ store, verifyOwner, now = Date.now, dailyLimit = 20_000, earnings = null }: InviteDeps): InviteService {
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
      const code = await inviteCode(parsed.data.key);
      const [joined, money] = await Promise.all([store.countFor(code), earnings?.of(code)]);
      return { joined, money: money ? sent(money) : null };
    },
    async collect(body) {
      const parsed = InviteCollectSchema.safeParse(body);
      if (!parsed.success) throw new InviteError("bad_request", "That isn't a wallet that can be paid.", 400);
      // Whoever asks names the wallet to pay, and only the wallet an invite was made from leads to that invite's code.
      const { address } = parsed.data;
      const got = await earnings?.collect(await inviteCode(await inviteKey(parsed.data)), address);
      if (!got) throw new InviteError("closed", "Collecting is switched off right now. What you earned is still yours. Try again later.", 503);
      return { paid: String(got.paid), money: sent(got) };
    },
    passOn: async () => earnings?.passOn(),
  };
}
