/**
 * SERVER-ONLY. Client for Linq's B2B onramp (naira in a bank transfer -> USDC
 * on Sui) and the customer it needs first. It holds the API key, so it is
 * exported through `@umbra/core/server` and must never reach an app bundle.
 *
 * Linq has no sandbox: every call here is real.
 *
 * THE NIN RULE. `submitKyc` takes a National Identification Number. It goes
 * into one request body and nowhere else: no type that is stored or returned
 * has a field for it, no request body is ever logged, and anything from the
 * provider that is logged has long runs of digits removed first.
 */
import { z } from "zod";

import { DEFAULT_LINQ_BASE_URL } from "../cashout/linq";

export class LinqOnrampError extends Error {
  constructor(
    /** HTTP status from Linq; 0 when no answer came */
    readonly status: number,
    message: string,
    /** Linq's machine-readable code ("nin_already_used"), when it sent one */
    readonly code?: string,
    /** the customer Linq names in a refusal: with the code "email_already_in_use", the one that email already belongs to */
    readonly existingCustomerRef?: string,
    /** why no usable answer came: we gave up waiting, or the request never landed */
    readonly transport?: "timeout" | "unreachable",
  ) {
    super(message);
    this.name = "LinqOnrampError";
  }
}

/** Safe to log: no long runs of digits (a NIN, a phone or an account number echoed back), and short. */
export const loggable = (text: string): string => text.replace(/\d{7,}/g, "[redacted]").slice(0, 300);

const CustomerSchema = z.object({ customerRef: z.string().min(1), verified: z.boolean().optional(), created: z.boolean().optional(), status: z.string().optional() });

const OrderSchema = z.object({
  orderId: z.string().min(1),
  customerRef: z.string().optional(),
  accountNumber: z.string().min(1),
  bankName: z.string().min(1),
  accountName: z.string().min(1),
  amountNgn: z.number().positive(),
  amountStableCoin: z.number().positive(),
  // Not what the naira is checked against, so a "none" written as null is no reason to turn the order down.
  fee: z.number().nonnegative().nullish(),
  expiresAt: z.string().min(1),
  status: z.string(),
});

const StatusSchema = z.object({ orderId: z.string().optional(), status: z.string() });

export interface LinqCustomerDetails {
  customerRef: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}
export interface LinqCustomer {
  customerRef: string;
  verified: boolean;
  /** false when Linq gave back one it had already under that reference, and didn't look at the details that came with it */
  created?: boolean;
}
export type LinqOnrampOrder = z.infer<typeof OrderSchema>;

export interface LinqOnrampClient {
  /** Create the customer, or get the one already there. Safe to repeat with the same reference. */
  provisionCustomer(details: LinqCustomerDetails): Promise<LinqCustomer>;
  customerStatus(customerRef: string): Promise<LinqCustomer>;
  /** Check a NIN. One attempt: it is never sent twice by this client. */
  submitKyc(customerRef: string, nin: string): Promise<LinqCustomer>;
  /** Naira per dollar for buying, right now. */
  rate(): Promise<number>;
  /** Make an order for USDC on Sui, delivered to `walletAddress`. */
  createOrder(input: { customerRef: string; amountStableCoin: number; walletAddress: string; rate: number }): Promise<LinqOnrampOrder>;
  orderStatus(customerRef: string, orderId: string): Promise<{ status: string }>;
}

export interface LinqOnrampConfig {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}

const first = (...values: unknown[]): string | undefined => values.find((v): v is string => typeof v === "string" && v.trim() !== "")?.trim();

export function createLinqOnrampClient(config: LinqOnrampConfig): LinqOnrampClient {
  const base = (config.baseUrl ?? DEFAULT_LINQ_BASE_URL).replace(/\/+$/, "");
  const doFetch = config.fetch ?? fetch;

  async function request(path: string, init: { method?: "GET" | "POST"; body?: unknown; auth?: boolean; timeoutMs?: number }): Promise<unknown> {
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method: init.method ?? "GET",
        headers: {
          ...(init.auth === false ? {} : { "X-API-Key": config.apiKey }),
          ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
      });
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new LinqOnrampError(0, timedOut ? "Linq took too long to answer" : "Linq couldn't be reached", undefined, undefined, timedOut ? "timeout" : "unreachable");
    }
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON: handled below */
    }
    if (!res.ok) {
      const body = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
      const message = first(body.message, body.error, body.msg, body.detail, body.reason) ?? `Linq answered HTTP ${res.status}`;
      throw new LinqOnrampError(res.status, loggable(message), first(body.code, body.errorCode, body.error_code), first(body.customerRef, body.customer_ref));
    }
    return json;
  }

  function read<T>(schema: z.ZodType<T>, json: unknown, what: string): T {
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new LinqOnrampError(502, `Linq sent an answer we don't understand (${what})`);
    return parsed.data;
  }

  /** One more try for a request that never landed or that Linq failed on its side. Only for calls that are safe to repeat. */
  async function twice<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (e) {
      if (!(e instanceof LinqOnrampError) || !(e.transport === "unreachable" || e.status >= 500)) throw e;
      await new Promise((r) => setTimeout(r, 1_200));
      return run();
    }
  }

  const customer = (json: unknown, what: string): LinqCustomer => {
    const c = read(CustomerSchema, json, what);
    return { customerRef: c.customerRef, verified: c.verified ?? false, created: c.created };
  };

  return {
    provisionCustomer: (details) => twice(async () => customer(await request("/b2b/customers", { method: "POST", body: details }), "customer")),

    customerStatus: async (customerRef) => customer(await request(`/b2b/customers/status?customerRef=${encodeURIComponent(customerRef)}`, {}), "customer status"),

    // A NIN check reaches the national register and is slow; give it room, and never resend.
    submitKyc: async (customerRef, nin) => customer(await request("/b2b/customers/kyc", { method: "POST", body: { customerRef, nin }, timeoutMs: 30_000 }), "kyc"),

    rate: async () => {
      // A bare number, unlike the cash-out rate.
      const value = await request("/onramprate", { auth: false });
      const rate = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(rate) || rate <= 0) throw new LinqOnrampError(502, "Linq sent an unusable rate");
      return rate;
    },

    // Not retried: Linq documents no idempotency key here, and a second order is a second bank account on screen.
    createOrder: async ({ customerRef, amountStableCoin, walletAddress, rate }) =>
      read(
        OrderSchema,
        await request("/b2b/onramp", {
          method: "POST",
          timeoutMs: 25_000,
          // The chain is named, always: with no coin flag Linq refuses, and a wrong one sends the money to a chain this wallet isn't on.
          body: { customerRef, amountStableCoin, currency: "NGN", walletAddress, rate, coin: { sui: true } },
        }),
        "onramp order",
      ),

    orderStatus: async (customerRef, orderId) =>
      read(StatusSchema, await request(`/b2b/onramp/status?customerRef=${encodeURIComponent(customerRef)}&orderId=${encodeURIComponent(orderId)}`, {}), "onramp status"),
  };
}
