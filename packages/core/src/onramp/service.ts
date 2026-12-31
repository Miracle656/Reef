/**
 * SERVER-ONLY. The "Add money" rules, independent of any web framework,
 * database driver or network: everything it touches is passed in.
 *
 * What it guarantees:
 * - every request is proven to come from the wallet it names, by a session that
 *   wallet signed in the last half hour
 * - the dollars can only ever be delivered to the wallet that asked: there is
 *   no field for another address
 * - an order needs an identity check that has passed, and an order can be read
 *   only by the wallet that made it
 * - the person's name, email, phone and NIN are passed to the provider and
 *   kept nowhere here: not stored, not logged, not returned
 * - identity checks and orders are throttled per wallet and for everyone,
 *   because the provider rate-limits our whole key and a NIN attempt is scarce
 * - the provider's order is checked (the amount asked for, naira that adds up,
 *   a real account number, a deadline in the future) before bank details are shown,
 *   and the fee shown is what the naira holds on top of the dollars at the rate, so
 *   the screen adds up (a rate that moved the person's way leaves no fee to show)
 * - a status never moves backwards and a finished order never changes
 */
import { toBaseUnits } from "../wallet/index";
import { formatNgn, fromHundredths, toHundredths } from "../cashout/index";
import {
  isOnrampTerminal,
  normalizeOnrampStatus,
  ONRAMP_SESSION_MS,
  canonicalOnrampSessionBytes,
  SignedOnrampSchema,
  type OnrampCustomerState,
  type OnrampMessage,
  type OnrampOrderView,
  type OnrampResponse,
  type OnrampStatus,
} from "./index";
import { LinqOnrampError, loggable, type LinqOnrampClient, type LinqOnrampOrder } from "./linq";
import type { OnrampCustomerRow, OnrampOrderRow, OnrampStore } from "./store";

export type OnrampErrorCode = "bad_request" | "unauthorized" | "not_found" | "limit" | "throttled" | "provider" | "unavailable" | "needs_details" | "needs_check" | "email_taken" | "nin_used" | "nin_failed";

/** An error whose message is safe and useful to show the person. */
export class OnrampError extends Error {
  constructor(
    readonly code: OnrampErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "OnrampError";
  }
}

export interface OnrampServiceConfig {
  /** the wallet network the dollars arrive on */
  network: string;
  /** smallest order, in cents (default $1.00) */
  minCents?: bigint;
  /** largest order, in cents (default $500.00; the provider's own cap is $1000) */
  maxCents?: bigint;
  maxOrdersPer10Min?: number;
  maxOrdersPerDay?: number;
  maxSkewMs?: number;
  sessionMs?: number;
  /**
   * When the provider says an email already belongs to another of our
   * customers, use that customer for this wallet. Off by default: it would let
   * anyone who knows a checked person's email add money under that person's
   * identity. On, it lets one person use the same identity from two wallets.
   */
  adoptExistingCustomer?: boolean;
  /** Wallets that may take over the customer their email already belongs to, when `adoptExistingCustomer` is off. Set by the operator, for people who passed the check through another product on the same key. */
  adoptOwners?: ReadonlySet<string>;
  /** If set, only these wallets (full lower-case addresses) may use this. */
  allowedOwners?: ReadonlySet<string>;
}

export interface OnrampServiceDeps {
  store: OnrampStore;
  linq: LinqOnrampClient;
  /** True iff `signature` is `owner`'s valid personal-message signature over `bytes`. */
  verifyOwner: (owner: string, bytes: Uint8Array, signature: string) => Promise<boolean>;
  config: OnrampServiceConfig;
  now?: () => number;
  log?: (message: string) => void;
}

export interface OnrampService {
  /** Naira per dollar right now, cached for a few seconds. An estimate: the order locks its own. */
  rate(): Promise<{ rate: number; atMs: number }>;
  handle(body: unknown): Promise<OnrampResponse>;
  allows(owner: string): boolean;
}

const TEN_MINUTES = 10 * 60_000;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const RATE_TTL_MS = 20_000;
const REFRESH_EVERY_MS = 5_000;
const LIST_LIMIT = 10;
/** identity checks: per wallet an hour, and for everyone an hour */
const KYC_PER_OWNER = 3;
const KYC_PER_HOUR_ALL = 40;
/** details given: per wallet an hour */
const PROFILE_PER_OWNER = 5;
/** orders asked of the provider: per wallet in ten minutes. The counts in the store miss the ones that came to nothing. */
const TRIES_PER_OWNER = 6;
/** an order still unpaid this long after its deadline is called expired, whatever the provider says */
const EXPIRY_GRACE_MS = 15 * 60_000;
const MAX_KNOWN_SESSIONS = 500;
const USDC_DECIMALS = 6;
/** The provider puts a flat fee inside the naira (about ₦100 in December 2026) and its answer doesn't always name it. Up to this much on top is taken for that fee. */
const UNNAMED_FEE_NGN = 500;

const RANK: Record<OnrampStatus, number> = { awaiting_payment: 0, processing: 1, delivered: 2, failed: 2, expired: 2 };
/** Forward only. "delivered" is final; anything else may still become "delivered", because money arriving is the strongest fact. */
function canMove(from: OnrampStatus, to: OnrampStatus): boolean {
  if (from === to || from === "delivered") return false;
  return to === "delivered" || RANK[to] > RANK[from];
}

function view(r: OnrampOrderRow): OnrampOrderView {
  return {
    id: r.id,
    status: r.status,
    amountStable: r.amountStable.toString(),
    amountNgn: r.amountNgn,
    feeNgn: r.feeNgn,
    rate: r.rate,
    bankName: r.bankName,
    accountNumber: r.accountNumber,
    accountName: r.accountName,
    createdAtMs: r.createdAtMs,
    expiresAtMs: r.expiresAtMs,
    updatedAtMs: r.updatedAtMs,
  };
}

/**
 * The provider's error, if that is what this is. Told by its name, not by
 * `instanceof`: a server can hold two copies of this module (one per route
 * bundle), and an error made by one is not an instance of the other's class.
 */
const asLinq = (e: unknown): LinqOnrampError | null => (e instanceof Error && e.name === "LinqOnrampError" ? (e as LinqOnrampError) : null);
/** The provider answered, and said no to what was sent (not: our key, its rate limit, or a fault). */
const refusedByProvider = (e: unknown): boolean => {
  const err = asLinq(e);
  return err !== null && err.status >= 400 && err.status < 500 && ![401, 403, 408, 429].includes(err.status);
};

const stateOf = (row: OnrampCustomerRow | null): OnrampCustomerState => (!row ? "none" : row.verified ? "verified" : "unverified");
const dollars = (cents: bigint) => `$${fromHundredths(cents)}`;

export function createOnrampService(deps: OnrampServiceDeps): OnrampService {
  const { store, linq, verifyOwner, config } = deps;
  const now = deps.now ?? Date.now;
  const log = deps.log ?? (() => {});
  const minCents = config.minCents ?? 100n;
  const maxCents = config.maxCents ?? 50_000n;
  const maxPer10 = config.maxOrdersPer10Min ?? 3;
  const maxPerDay = config.maxOrdersPerDay ?? 10;
  const maxSkew = config.maxSkewMs ?? 5 * 60_000;
  const sessionMs = config.sessionMs ?? ONRAMP_SESSION_MS;

  const said = (e: unknown) => loggable(e instanceof Error ? e.message : String(e));

  let cachedRate: { rate: number; atMs: number } | null = null;
  async function rate(): Promise<{ rate: number; atMs: number }> {
    const t = now();
    if (cachedRate && t - cachedRate.atMs < RATE_TTL_MS) return cachedRate;
    try {
      cachedRate = { rate: await linq.rate(), atMs: t };
      return cachedRate;
    } catch (e) {
      log(`[onramp] rate failed: ${said(e)}`);
      throw new OnrampError("provider", "We couldn't get today's rate. Try again in a minute.", 502);
    }
  }

  /** Count one use against `key`; false once it has had `limit` in the window. Kept in memory: a brake, not a wall. */
  const uses = new Map<string, number[]>();
  function allowed(key: string, limit: number, windowMs: number): boolean {
    const t = now();
    const recent = (uses.get(key) ?? []).filter((x) => t - x < windowMs);
    const ok = recent.length < limit;
    if (ok) recent.push(t);
    uses.set(key, recent);
    return ok;
  }

  async function saveCustomer(owner: string, had: OnrampCustomerRow | null, customerRef: string, verified: boolean): Promise<OnrampCustomerRow> {
    const t = now();
    const row: OnrampCustomerRow = { owner, network: config.network, customerRef, verified, createdAtMs: had?.createdAtMs ?? t, updatedAtMs: t };
    await store.putCustomer(row);
    return row;
  }

  /** The wallet's row, brought up to date with the provider when it isn't verified yet (the check may have landed without us hearing). */
  const askedAt = new Map<string, number>();
  async function customer(owner: string): Promise<OnrampCustomerRow | null> {
    const row = await store.getCustomer(owner);
    if (!row || row.verified) return row;
    const t = now();
    if (t - (askedAt.get(owner) ?? 0) < 15_000) return row;
    askedAt.set(owner, t);
    try {
      const s = await linq.customerStatus(row.customerRef);
      return s.verified ? await saveCustomer(owner, row, row.customerRef, true) : row;
    } catch (e) {
      log(`[onramp] customer status failed: ${said(e)}`);
      return row;
    }
  }

  async function profile(m: Extract<OnrampMessage, { action: "profile" }>): Promise<OnrampResponse> {
    const had = await store.getCustomer(m.owner);
    if (had?.verified) return { action: "profile", customer: "verified" };
    if (!allowed(`profile:${m.owner}`, PROFILE_PER_OWNER, HOUR)) throw new OnrampError("throttled", "Too many tries. Wait an hour and try again.", 429);
    // The same reference every time: the provider binds an identity to it, and one that drifts locks the person out.
    const customerRef = had?.customerRef ?? m.owner;
    try {
      const c = await linq.provisionCustomer({ customerRef, firstName: m.firstName, lastName: m.lastName, email: m.email, phone: m.phone });
      return { action: "profile", customer: stateOf(await saveCustomer(m.owner, had, c.customerRef, c.verified)) };
    } catch (e) {
      const existing = asLinq(e)?.existingCustomerRef;
      if (existing && existing === customerRef) return { action: "profile", customer: stateOf(await saveCustomer(m.owner, had, customerRef, false)) };
      if (existing || asLinq(e)?.code === "email_already_in_use") {
        if (existing && (config.adoptExistingCustomer || config.adoptOwners?.has(m.owner))) {
          const s = await linq.customerStatus(existing).catch(() => null);
          log(`[onramp] ${m.owner} adopted an existing customer`);
          return { action: "profile", customer: stateOf(await saveCustomer(m.owner, had, existing, s?.verified ?? false)) };
        }
        throw new OnrampError("email_taken", "That email is already used by another account with our payment partner. Use a different email.", 409);
      }
      log(`[onramp] details refused for ${m.owner}: ${said(e)}`);
      if (refusedByProvider(e)) {
        throw new OnrampError("bad_request", "Our payment partner didn't accept those details. Check your name, email and phone number.", 400);
      }
      throw new OnrampError("provider", "We couldn't save your details right now. Try again in a minute.", 502);
    }
  }

  async function kyc(m: Extract<OnrampMessage, { action: "kyc" }>): Promise<OnrampResponse> {
    const had = await customer(m.owner);
    if (!had) throw new OnrampError("needs_details", "Add your details first.", 409);
    if (had.verified) return { action: "kyc", customer: "verified" };
    if (!allowed(`kyc:${m.owner}`, KYC_PER_OWNER, HOUR) || !allowed("kyc:everyone", KYC_PER_HOUR_ALL, HOUR)) {
      throw new OnrampError("throttled", "Too many checks. Wait an hour and try again.", 429);
    }
    try {
      const c = await linq.submitKyc(had.customerRef, m.nin);
      if (!c.verified) throw new OnrampError("nin_failed", "That NIN couldn't be confirmed. Check the number and try again.", 422);
      await saveCustomer(m.owner, had, had.customerRef, true);
      log(`[onramp] ${m.owner} passed the identity check`);
      return { action: "kyc", customer: "verified" };
    } catch (e) {
      if (e instanceof OnrampError) throw e;
      const err = asLinq(e);
      // The check may have gone through with only the answer lost. Ask by reference; the NIN is never sent again.
      if (err && (err.transport || err.status >= 500)) {
        const s = await linq.customerStatus(had.customerRef).catch(() => null);
        if (s?.verified) {
          await saveCustomer(m.owner, had, had.customerRef, true);
          return { action: "kyc", customer: "verified" };
        }
      }
      // Only the code and status are logged: the message could echo the number.
      log(`[onramp] identity check failed for ${m.owner}: HTTP ${err?.status ?? "?"} ${err?.code ?? err?.transport ?? "unknown"}`);
      if (err?.code === "nin_already_used") throw new OnrampError("nin_used", "That NIN has already been used for another account. If it is yours, contact support.", 409);
      if (err?.code === "invalid_nin_format") throw new OnrampError("bad_request", "A NIN is 11 digits. Check the number.", 400);
      if (err?.code === "nin_verification_failed" || err?.status === 422) throw new OnrampError("nin_failed", "That NIN couldn't be confirmed. Check the number and try again.", 422);
      if (err?.status === 429) throw new OnrampError("throttled", "Identity checks are busy right now. Try again in a few minutes.", 429);
      throw new OnrampError("provider", "The identity check didn't finish. Wait a minute, then try again.", 502);
    }
  }

  /** What the provider asked for, for the log. Written as money, because `loggable` takes out long runs of digits. */
  const asked = (order: LinqOnrampOrder, askedRate: number) => `${formatNgn(order.amountNgn.toFixed(2))} for ${order.amountStableCoin} at ${askedRate}, fee ${order.fee ?? "not named"}`;

  /** Refuse to show bank details unless the provider's order is what was asked for. */
  function checkOrder(order: LinqOnrampOrder, askedCents: bigint, askedRate: number, id: string): { amountStable: bigint; expiresAtMs: number; fee: number } {
    const fail = (why: string): never => {
      log(`[onramp] REJECTED Linq order for ${id}: ${loggable(why)}`);
      throw new OnrampError("provider", "Our payment partner sent back an order we couldn't verify, so nothing was started. Try again.", 502);
    };
    const amountStable = toBaseUnits(order.amountStableCoin.toFixed(USDC_DECIMALS), USDC_DECIMALS);
    if (amountStable !== askedCents * 10_000n) fail(`dollars are ${order.amountStableCoin}, asked ${fromHundredths(askedCents)}`);
    if (!/^\d{10}$/.test(order.accountNumber)) fail("account number isn't 10 digits");
    // Naira = dollars x rate + fee. The provider may lock a slightly newer rate than the one we read; a
    // wrong scale (x100, seen once from this provider) or a silly fee must not reach the screen.
    const named = order.fee ?? 0;
    const worth = order.amountStableCoin * askedRate;
    const drift = worth * 0.05;
    if (named > Math.max(2_000, drift)) fail(`fee is ${named}`);
    // The flat fee is let in whether or not it is named. Nearly nothing on $5, it is more than 5% of anything
    // under $1.30, and every one of those was refused until 2026-12-31.
    if (order.amountNgn < worth - drift || order.amountNgn > worth + drift + Math.max(named, UNNAMED_FEE_NGN) + 1) {
      fail(`naira doesn't add up: ${asked(order, askedRate)}`);
    }
    const expiresAtMs = Date.parse(order.expiresAt);
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= now() + 60_000) fail("deadline is missing or already here");
    return { amountStable, expiresAtMs, fee: Math.max(0, order.amountNgn - worth) };
  }

  async function create(m: Extract<OnrampMessage, { action: "create" }>): Promise<OnrampResponse> {
    // A retry of the same request gets the same order back.
    const existing = await store.getOrder(m.orderId);
    if (existing) {
      if (existing.owner !== m.owner) throw new OnrampError("not_found", "We couldn't find that order.", 404);
      return { action: "create", order: view(existing) };
    }
    const who = await customer(m.owner);
    if (!who) throw new OnrampError("needs_details", "Add your details first.", 409);
    if (!who.verified) throw new OnrampError("needs_check", "Confirm your identity first.", 409);

    const cents = toHundredths(m.amount);
    if (cents < minCents) throw new OnrampError("limit", `The smallest amount is ${dollars(minCents)}.`, 400);
    if (cents > maxCents) throw new OnrampError("limit", `The most you can add at once is ${dollars(maxCents)}.`, 400);

    const t = now();
    if ((await store.countOrdersSince(m.owner, t - TEN_MINUTES)) >= maxPer10) {
      throw new OnrampError("throttled", "You've started a few of these in a row. Pay one, or wait 10 minutes.", 429);
    }
    if ((await store.countOrdersSince(m.owner, t - DAY)) >= maxPerDay) throw new OnrampError("throttled", "You've reached today's limit. Try again tomorrow.", 429);
    if (!allowed(`create:${m.owner}`, TRIES_PER_OWNER, TEN_MINUTES)) throw new OnrampError("throttled", "That's a few tries in a row. Wait 10 minutes, then try again.", 429);

    // The rate goes into the order, so it is read now, not from the cache.
    let askedRate: number;
    let order: LinqOnrampOrder;
    try {
      askedRate = await linq.rate();
      // The wallet's own address, in full: a short or foreign form is an address nobody holds the key to.
      order = await linq.createOrder({ customerRef: who.customerRef, amountStableCoin: Number(fromHundredths(cents)), walletAddress: m.owner, rate: askedRate });
    } catch (e) {
      log(`[onramp] create failed for ${m.orderId}: ${said(e)}`);
      if (asLinq(e)?.status === 429) throw new OnrampError("unavailable", "Adding money is busy right now. Try again in a minute.", 503);
      throw new OnrampError("provider", "Our payment partner couldn't start this. Nothing was charged. Try again in a minute.", 502);
    }

    const checked = checkOrder(order, cents, askedRate, m.orderId);
    const row: OnrampOrderRow = {
      id: m.orderId,
      owner: m.owner,
      network: config.network,
      customerRef: who.customerRef,
      linqOrderId: order.orderId,
      amountStable: checked.amountStable,
      amountNgn: order.amountNgn.toFixed(2),
      feeNgn: checked.fee.toFixed(2),
      rate: String(askedRate),
      bankName: order.bankName,
      accountNumber: order.accountNumber,
      accountName: order.accountName,
      status: normalizeOnrampStatus(order.status) ?? "awaiting_payment",
      linqStatus: order.status,
      createdAtMs: t,
      expiresAtMs: checked.expiresAtMs,
      updatedAtMs: t,
      refreshedAtMs: t,
    };
    const inserted = await store.insertOrder(row);
    const saved = inserted ? row : await store.getOrder(m.orderId);
    if (!saved || saved.owner !== m.owner) throw new OnrampError("provider", "We couldn't save this order. Don't pay it. Try again.", 500);
    log(`[onramp] created ${saved.id} linq=${saved.linqOrderId} owner=${saved.owner} ${asked(order, askedRate)}`);
    return { action: "create", order: view(saved) };
  }

  /** Ask the provider where the order is, unless it's finished or we asked a moment ago. */
  async function refresh(row: OnrampOrderRow): Promise<OnrampOrderRow> {
    const t = now();
    if (isOnrampTerminal(row.status) || t - row.refreshedAtMs < REFRESH_EVERY_MS) return row;
    let linqStatus = row.linqStatus;
    let next: OnrampStatus | null = null;
    try {
      const s = await linq.orderStatus(row.customerRef, row.linqOrderId);
      linqStatus = s.status;
      next = normalizeOnrampStatus(s.status);
    } catch (e) {
      // The provider being unreachable must not break reading an order: show what we have.
      log(`[onramp] status refresh failed for ${row.id}: ${said(e)}`);
    }
    // Nothing seen long after the deadline: the bank account no longer takes the payment.
    if ((next ?? row.status) === "awaiting_payment" && t > row.expiresAtMs + EXPIRY_GRACE_MS) next = "expired";
    const status = next && canMove(row.status, next) ? next : row.status;
    const patch = { linqStatus, refreshedAtMs: t, ...(status !== row.status ? { status, updatedAtMs: t } : {}) };
    await store.updateOrder(row.id, patch);
    return { ...row, ...patch };
  }

  async function get(m: Extract<OnrampMessage, { action: "get" }>): Promise<OnrampResponse> {
    const row = await store.getOrder(m.orderId);
    // Same answer for "doesn't exist" and "isn't yours".
    if (!row || row.owner !== m.owner) throw new OnrampError("not_found", "We couldn't find that order.", 404);
    return { action: "get", order: view(await refresh(row)) };
  }

  async function me(m: Extract<OnrampMessage, { action: "me" }>): Promise<OnrampResponse> {
    const [who, rows] = await Promise.all([customer(m.owner), store.listOrders(m.owner, LIST_LIMIT)]);
    let budget = 2;
    const fresh = await Promise.all(rows.map((r) => (!isOnrampTerminal(r.status) && budget-- > 0 ? refresh(r) : r)));
    return { action: "me", customer: stateOf(who), orders: fresh.map(view) };
  }

  function allows(owner: string): boolean {
    return !config.allowedOwners || config.allowedOwners.has(owner.toLowerCase());
  }

  /** Sessions already verified here (see the cash-out service: the same idea). */
  const knownSessions = new Set<string>();
  async function sessionIsValid(owner: string, issuedAt: number, signature: string): Promise<boolean> {
    const key = `${owner}:${issuedAt}:${signature}`;
    if (knownSessions.has(key)) return true;
    let ok = false;
    try {
      ok = await verifyOwner(owner, canonicalOnrampSessionBytes(config.network, owner, issuedAt), signature);
    } catch (e) {
      log(`[onramp] signature check errored: ${said(e)}`);
    }
    if (!ok) return false;
    if (knownSessions.size >= MAX_KNOWN_SESSIONS) {
      for (const oldest of knownSessions) {
        knownSessions.delete(oldest);
        break;
      }
    }
    knownSessions.add(key);
    return true;
  }

  async function handle(body: unknown): Promise<OnrampResponse> {
    const parsed = SignedOnrampSchema.safeParse(body);
    if (!parsed.success) throw new OnrampError("bad_request", "That request isn't valid.", 400);
    const { message: m, session } = parsed.data;
    if (Math.abs(now() - m.timestamp) > maxSkew) throw new OnrampError("unauthorized", "That request is too old. Check your device's clock and try again.", 401);
    if (now() - session.issuedAt > sessionMs || session.issuedAt - now() > maxSkew) throw new OnrampError("unauthorized", "Your passkey is needed once more. Try again.", 401);
    if (!(await sessionIsValid(m.owner, session.issuedAt, session.signature))) {
      throw new OnrampError("unauthorized", "We couldn't confirm this request came from your wallet. Sign in again and retry.", 401);
    }
    if (!allows(m.owner)) throw new OnrampError("unavailable", "Adding money isn't available for this wallet yet.", 503);
    switch (m.action) {
      case "me":
        return me(m);
      case "profile":
        return profile(m);
      case "kyc":
        return kyc(m);
      case "create":
        return create(m);
      case "get":
        return get(m);
    }
  }

  return { rate, handle, allows };
}
