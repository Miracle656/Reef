/**
 * SERVER-ONLY. A stand-in for Linq's onramp, for rehearsing "Add money" end to
 * end. Linq has no sandbox, so without this the first run would be a real bank
 * transfer.
 *
 * It behaves like the real API as far as the app can tell: any details are
 * accepted, any 11-digit NIN passes (except all zeros, which is refused, so the
 * refusal can be seen), an order comes back with made-up bank details, and its
 * status walks from pending to completed by the clock. Its ₦100 fee is inside
 * the naira and left out of the `fee` field, where the real one was found not to
 * say so either. NO MONEY MOVES: nothing is collected and no dollars are delivered.
 */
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
      known.add(d.customerRef);
      return { customerRef: d.customerRef, verified: verified.has(d.customerRef) };
    },
    async customerStatus(customerRef) {
      return { customerRef, verified: verified.has(customerRef) };
    },
    async submitKyc(customerRef, nin) {
      if (/^0+$/.test(nin)) throw new LinqOnrampError(422, "NIN verification failed", "nin_verification_failed");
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
