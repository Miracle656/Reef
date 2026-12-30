/**
 * SERVER-ONLY. The rules for invites, with storage and signature checking
 * injected so the whole flow is unit-tested.
 *
 *  - Only a new wallet's own signature puts it under an invite. It is made
 *    while the wallet is (see `invite.canonicalInviteBytes`).
 *  - A wallet counts once, for the invite it came with first.
 *  - The number is read with the inviter's key, not with the code in the link.
 *  - A swap asks here first whether anybody earns on it. If not, it pays nothing.
 *  - What was earned is paid to the wallet the invite was made from, and to no
 *    other: the address is half of what the code is worked out from.
 *
 * What this can't tell is a person from a script, or a new wallet from an old
 * one: keys are free to make, so anyone could raise their own number, or invite
 * themselves. The number is worth nothing. What is earned was really paid by
 * whoever swapped (`earnings.ts`), so inviting oneself is paying oneself, and
 * never a way to be paid for nothing. What a friend swaps before their join is
 * counted earns nothing, though, so nobody may use up the joins of a day for
 * everybody else.
 */
import type { Earned, Earnings } from "./earnings";
import { EARNS_FOR_MS, INVITE_LASTS_MS, InviteCollectSchema, InviteKeySchema, InviteWalletSchema, SignedJoinSchema, canonicalInviteBytes, inviteCode, inviteKey, joinedWallet, type InviteMoneySchema } from "./index";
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
  /** joins taken in an hour from one caller */
  hourlyLimit?: number;
  /** null while it is switched off: then no swap pays an inviter, and there is nothing to earn */
  earnings?: Earnings | null;
}

/** As it goes over the wire: `InviteMoneySchema` reads it. */
export type InviteMoneySent = z.input<typeof InviteMoneySchema>;

export interface InviteService {
  /** Count a new wallet for the invite it signed for. Sending it again changes nothing. `caller`: the address on the network it comes from. */
  join(body: unknown, caller?: string): Promise<{ ok: true }>;
  /** Whether an invite brought this wallet, and still earns on its swaps. That it did is no secret: such a swap pays the inviters' wallet, on a public chain. */
  brought(body: unknown): Promise<{ brought: boolean }>;
  /** How many wallets joined through the invite this key belongs to, and what it earned. */
  joined(body: unknown): Promise<{ joined: number; money: InviteMoneySent | null }>;
  /** Pay an inviter what they earned, to the wallet their invite was made from. */
  collect(body: unknown): Promise<{ paid: string; money: InviteMoneySent }>;
  /** Housekeeping, after somebody was answered: reading on, and seeing payouts through that were cut off halfway. */
  seeThrough(): Promise<void>;
}

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

/** What one caller has to itself: an IPv4 address, or the first half of an IPv6 one, because whoever has that half can use any address in it. */
export function lineOf(ip: string): string {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [left = [], right] = ip.split("::").map((half) => half.split(":").filter(Boolean));
  const all = right ? [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return all.slice(0, 4).join(":").toLowerCase();
}

const sent = ({ earned, ready, coming }: Earned): InviteMoneySent => ({ earned: String(earned), ready: String(ready), coming: String(coming) });

export function createInviteService({ store, verifyOwner, now = Date.now, dailyLimit = 50_000, hourlyLimit = 100, earnings = null }: InviteDeps): InviteService {
  let hour = -1;
  let joinsFrom = new Map<string, number>();
  /** One more join from this caller; false once it has had its share of the hour. It is counted in this server's memory and written down nowhere: a brake, not a wall. */
  function mayJoin(caller: string | undefined): boolean {
    if (caller === undefined) return true;
    const h = Math.floor(now() / HOUR_MS);
    if (h !== hour) {
      hour = h;
      joinsFrom = new Map();
    }
    const line = lineOf(caller);
    const n = (joinsFrom.get(line) ?? 0) + 1;
    joinsFrom.set(line, n);
    return n <= hourlyLimit;
  }

  return {
    async join(body, caller) {
      const parsed = SignedJoinSchema.safeParse(body);
      if (!parsed.success) throw new InviteError("bad_request", "That invite couldn't be read.", 400);
      const { message: m, signature } = parsed.data;
      // The time is the phone's own word for it, and some run hours ahead: only a join that says it is old is turned away.
      if (now() - m.timestamp > INVITE_LASTS_MS) throw new InviteError("stale", "That invite is too old.", 400);

      const ok = await verifyOwner(m.owner, canonicalInviteBytes(m), signature).catch(() => false);
      if (!ok) throw new InviteError("bad_signature", "The signature doesn't match this wallet.", 401);

      const wallet = await joinedWallet(m.owner);
      // Sent again because its answer got lost, say. It is counted already, so it takes nobody's place.
      if ((await store.joinsOf([wallet])).size > 0) return { ok: true };
      if (!mayJoin(caller) || (await store.countSince(now() - DAY_MS)) >= dailyLimit) throw new InviteError("too_many", "Too many people joined just now. It will be counted later.", 429);
      await store.add({ wallet, code: m.code, createdAtMs: now() });
      return { ok: true };
    },
    async brought(body) {
      const parsed = InviteWalletSchema.safeParse(body);
      if (!parsed.success) throw new InviteError("bad_request", "That isn't a wallet.", 400);
      if (!earnings) return { brought: false };
      const wallet = await joinedWallet(parsed.data.address);
      const join = (await store.joinsOf([wallet])).get(wallet);
      return { brought: join !== undefined && now() < join.createdAtMs + EARNS_FOR_MS };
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
    seeThrough: async () => earnings?.seeThrough(),
  };
}
