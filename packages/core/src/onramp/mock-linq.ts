/**
 * SERVER-ONLY. A stand-in for Linq's onramp, for rehearsing "Add money" end to
 * end. Linq has no sandbox, so without this the first run would be a real bank
 * transfer.
 *
 * It behaves like the real API as far as the app can tell: any details are
 * accepted, any 11-digit NIN passes, an order comes back with made-up bank
 * details, and its status walks from pending to completed by the clock. What can
 * go wrong can be seen too: an NIN of all zeros is refused, one of all ones is
 * already used, an email that starts with "known" belongs to somebody who was
 * checked in another wallet, and one that starts with "started" to somebody who
 * began there and never gave a NIN. Like the real one, a reference it has seen
 * gives the same customer back whatever email comes with it. Its ₦100 fee is inside
 * the naira and left out of the `fee` field, where the real one was found not to
 * say so either. NO MONEY MOVES: nothing is collected and no dollars are delivered.
 */
import type { ProvenEmail } from "./google";
import { emailProofNonce, isGooglesMailbox, readUnproven, type EmailProof } from "./index";
import { LinqOnrampError, type LinqOnrampClient } from "./linq";

export const MOCK_ONRAMP_PREFIX = "mock-onramp-";

export function createMockLinqOnrampClient(opts: { rate?: number; now?: () => number; processingAfterMs?: number; deliveredAfterMs?: number } = {}): LinqOnrampClient {
  const now = opts.now ?? Date.now;
  const rate = opts.rate ?? 1550;
  const verified = new Set<string>();
  const known = new Set<string>();
  let n = 0;
  return {
    async provisionCustomer(d) {
      const created = !known.has(d.customerRef);
      const before = /^(known|started)/i.exec(d.email)?.[1]?.toLowerCase();
      if (created && before) {
        const theirs = `another-wallet-${d.email.toLowerCase()}`;
        known.add(theirs);
        if (before === "known") verified.add(theirs);
        throw new LinqOnrampError(409, `This email is already registered under customerRef "${theirs}"`, "email_already_in_use", theirs);
      }
      known.add(d.customerRef);
      return { customerRef: d.customerRef, verified: verified.has(d.customerRef), created };
    },
    async customerStatus(customerRef) {
      return { customerRef, verified: verified.has(customerRef) };
    },
    async submitKyc(customerRef, nin) {
      if (/^0+$/.test(nin)) throw new LinqOnrampError(422, "NIN verification failed", "nin_verification_failed");
      if (/^1+$/.test(nin)) throw new LinqOnrampError(409, "This NIN has already been used", "nin_already_used");
      verified.add(customerRef);
      return { customerRef, verified: true };
    },
    async rate() {
      return rate;
    },
    async createOrder({ customerRef, amountStableCoin, rate: asked }) {
      const fee = 100;
      return {
        // the time it was made is in the id, so the status needs no memory
        orderId: `${MOCK_ONRAMP_PREFIX}${now()}-${++n}`,
        customerRef,
        accountNumber: `90${String(now()).slice(-8)}`,
        bankName: "Rehearsal Bank (no real account)",
        accountName: "ReeF Rehearsal",
        amountNgn: Math.round((amountStableCoin * asked + fee) * 100) / 100,
        amountStableCoin,
        expiresAt: new Date(now() + 30 * 60_000).toISOString(),
        status: "pending",
      };
    },
    async orderStatus(_customerRef, orderId) {
      const made = Number(/^mock-onramp-(\d+)-/.exec(orderId)?.[1]);
      if (!Number.isFinite(made)) throw new LinqOnrampError(404, "No such order");
      const age = now() - made;
      return { status: age >= (opts.deliveredAfterMs ?? 45_000) ? "completed" : age >= (opts.processingAfterMs ?? 20_000) ? "processing" : "pending" };
    },
  };
}

/** Google's part in a rehearsal: it takes the page's word, which nobody signed. NEVER where money moves. */
export function createMockEmailCheck(): (owner: string, proof: EmailProof) => Promise<ProvenEmail> {
  return async (owner, { token, salt }) => {
    const { email, nonce, hd } = readUnproven(token);
    if (!email || nonce !== (await emailProofNonce(owner, salt))) return { ok: false, why: "again" };
    return isGooglesMailbox(email, hd) ? { ok: true, email } : { ok: false, why: "not-google" };
  };
}
