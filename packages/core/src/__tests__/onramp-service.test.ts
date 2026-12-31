import { describe, expect, it } from "vitest";
import { canonicalOnrampSessionBytes, normalizeOnrampStatus, tidyPhone, type OnrampMessage, type OnrampResponse } from "../onramp/index";
import { createLinqOnrampClient, LinqOnrampError, loggable, type LinqOnrampClient, type LinqOnrampOrder } from "../onramp/linq";
import { createMockLinqOnrampClient } from "../onramp/mock-linq";
import { createOnrampService, OnrampError, type OnrampServiceConfig } from "../onramp/service";
import { createMemoryOnrampStore } from "../onramp/store";

const OWNER = `0x${"a".repeat(64)}`;
const OTHER = `0x${"b".repeat(64)}`;
const NIN = "12345678901";
const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

type Draft = OnrampMessage extends infer M ? (M extends unknown ? Omit<M, "owner" | "timestamp"> : never) : never;

function setup(over: { linq?: Partial<LinqOnrampClient>; config?: Partial<OnrampServiceConfig> } = {}) {
  let t = 1_800_000_000_000;
  const logs: string[] = [];
  const calls: { name: string; args: unknown[] }[] = [];
  const base = createMockLinqOnrampClient({ now: () => t });
  const linq = new Proxy({ ...base, ...over.linq } as LinqOnrampClient, {
    get(target, key: string) {
      const fn = (target as unknown as Record<string, (...a: unknown[]) => unknown>)[key];
      return (...args: unknown[]) => {
        calls.push({ name: key, args });
        return fn!(...args);
      };
    },
  });
  const store = createMemoryOnrampStore();
  const service = createOnrampService({
    store,
    linq,
    now: () => t,
    log: (m) => logs.push(m),
    config: { network: "mainnet", ...over.config },
    // a signature is "valid" when it names its signer and the exact bytes
    verifyOwner: async (owner, bytes, signature) => signature === `sig:${owner}:${new TextDecoder().decode(bytes)}`,
  });
  const send = (owner: string, draft: Draft, signer = owner): Promise<OnrampResponse> => {
    const issuedAt = t - 1000;
    return service.handle({
      message: { ...draft, owner, timestamp: t },
      session: { issuedAt, signature: `sig:${signer}:${new TextDecoder().decode(canonicalOnrampSessionBytes("mainnet", owner, issuedAt))}` },
    });
  };
  const details = { action: "profile", firstName: "Ada", lastName: "Obi", email: "ada@example.com", phone: "08031234567" } as const;
  const verified = async (owner = OWNER) => {
    await send(owner, details);
    await send(owner, { action: "kyc", nin: NIN });
  };
  return { service, store, send, logs, calls, details, verified, tick: (ms: number) => (t += ms), now: () => t };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof OnrampError ? e.code : `threw ${String(e)}`;
  }
};

describe("add money: who may ask", () => {
  it("refuses a session signed by another wallet", async () => {
    const s = setup();
    expect(await code(s.send(OWNER, { action: "me" }, OTHER))).toBe("unauthorized");
  });

  it("refuses a body with no session", async () => {
    const s = setup();
    expect(await code(s.service.handle({ message: { action: "me", owner: OWNER, timestamp: s.now() } }))).toBe("bad_request");
  });

  it("refuses a wallet that isn't on the list when there is one", async () => {
    const s = setup({ config: { allowedOwners: new Set([OTHER]) } });
    expect(await code(s.send(OWNER, { action: "me" }))).toBe("unavailable");
  });

  it("does not show one wallet another wallet's order", async () => {
    const s = setup();
    await s.verified();
    await s.send(OWNER, { action: "create", orderId: ID1, amount: "10" });
    expect(await code(s.send(OTHER, { action: "get", orderId: ID1 }))).toBe("not_found");
    expect(await code(s.send(OTHER, { action: "create", orderId: ID1, amount: "10" }))).toBe("not_found");
  });
});

describe("add money: details and the identity check", () => {
  it("walks none -> unverified -> verified", async () => {
    const s = setup();
    expect(await s.send(OWNER, { action: "me" })).toMatchObject({ customer: "none", orders: [] });
    expect(await s.send(OWNER, s.details)).toMatchObject({ customer: "unverified" });
    expect(await s.send(OWNER, { action: "kyc", nin: NIN })).toMatchObject({ customer: "verified" });
    expect(await s.send(OWNER, { action: "me" })).toMatchObject({ customer: "verified" });
  });

  it("keeps no personal details and never logs the NIN", async () => {
    const s = setup();
    await s.verified();
    const kept = JSON.stringify(await s.store.getCustomer(OWNER));
    for (const secret of [NIN, "Ada", "Obi", "ada@example.com", "08031234567"]) expect(kept).not.toContain(secret);
    expect(s.logs.join("\n")).not.toContain(NIN);
  });

  it("asks for details before a check, and a check before an order", async () => {
    const s = setup();
    expect(await code(s.send(OWNER, { action: "kyc", nin: NIN }))).toBe("needs_details");
    expect(await code(s.send(OWNER, { action: "create", orderId: ID1, amount: "10" }))).toBe("needs_details");
    await s.send(OWNER, s.details);
    expect(await code(s.send(OWNER, { action: "create", orderId: ID1, amount: "10" }))).toBe("needs_check");
  });

  it("says so when the NIN was used before, and when it can't be confirmed", async () => {
    const used = setup({ linq: { submitKyc: async () => Promise.reject(new LinqOnrampError(409, `NIN ${NIN} already used`, "nin_already_used")) } });
    await used.send(OWNER, used.details);
    expect(await code(used.send(OWNER, { action: "kyc", nin: NIN }))).toBe("nin_used");
    expect(used.logs.join("\n")).not.toContain(NIN);

    const bad = setup();
    await bad.send(OWNER, bad.details);
    expect(await code(bad.send(OWNER, { action: "kyc", nin: "00000000000" }))).toBe("nin_failed");
    expect(await bad.send(OWNER, { action: "me" })).toMatchObject({ customer: "unverified" });
  });

  it("never sends a NIN twice: after a lost answer it asks by reference", async () => {
    let checked = false;
    const s = setup({
      linq: {
        submitKyc: async () => {
          checked = true;
          throw new LinqOnrampError(0, "Linq took too long to answer", undefined, undefined, "timeout");
        },
        customerStatus: async (customerRef) => ({ customerRef, verified: checked }),
      },
    });
    await s.send(OWNER, s.details);
    expect(await s.send(OWNER, { action: "kyc", nin: NIN })).toMatchObject({ customer: "verified" });
    expect(s.calls.filter((c) => c.name === "submitKyc")).toHaveLength(1);
  });

  it("allows three checks an hour for one wallet", async () => {
    const s = setup();
    await s.send(OWNER, s.details);
    for (let i = 0; i < 3; i++) expect(await code(s.send(OWNER, { action: "kyc", nin: "00000000000" }))).toBe("nin_failed");
    expect(await code(s.send(OWNER, { action: "kyc", nin: NIN }))).toBe("throttled");
    s.tick(61 * 60_000);
    expect(await code(s.send(OWNER, { action: "kyc", nin: NIN }))).toBe("ok");
  });

  it("uses the wallet's address as the reference, and the same one every time", async () => {
    const s = setup();
    await s.send(OWNER, s.details);
    await s.send(OWNER, s.details);
    const refs = s.calls.filter((c) => c.name === "provisionCustomer").map((c) => (c.args[0] as { customerRef: string }).customerRef);
    expect(refs).toEqual([OWNER, OWNER]);
  });

  it("an email that belongs to another customer is refused unless adopting is switched on", async () => {
    const taken = { provisionCustomer: async () => Promise.reject(new LinqOnrampError(409, "email already in use", "email_already_in_use", "someone-else")), customerStatus: async (customerRef: string) => ({ customerRef, verified: true }) };
    const off = setup({ linq: taken });
    expect(await code(off.send(OWNER, off.details))).toBe("email_taken");
    expect(await off.store.getCustomer(OWNER)).toBeNull();

    const listed = setup({ linq: taken, config: { adoptOwners: new Set([OWNER]) } });
    expect(await listed.send(OWNER, listed.details)).toMatchObject({ customer: "verified" });
    expect(await code(listed.send(OTHER, listed.details))).toBe("email_taken");

    const on = setup({ linq: taken, config: { adoptExistingCustomer: true } });
    expect(await on.send(OWNER, on.details)).toMatchObject({ customer: "verified" });
    expect((await on.store.getCustomer(OWNER))?.customerRef).toBe("someone-else");
  });
});

describe("add money: orders", () => {
  it("makes an order for the wallet's own address on Sui and shows the bank details", async () => {
    const s = setup();
    await s.verified();
    const r = (await s.send(OWNER, { action: "create", orderId: ID1, amount: "25.50" })) as Extract<OnrampResponse, { action: "create" }>;
    expect(r.order).toMatchObject({ status: "awaiting_payment", amountStable: "25500000", amountNgn: "39625.00", feeNgn: "100.00", rate: "1550" });
    expect(r.order.accountNumber).toMatch(/^\d{10}$/);
    const sent = s.calls.find((c) => c.name === "createOrder")!.args[0] as { walletAddress: string; amountStableCoin: number; rate: number };
    expect(sent).toMatchObject({ walletAddress: OWNER, amountStableCoin: 25.5, rate: 1550 });
  });

  it("gives the same order back for the same id, without asking the provider again", async () => {
    const s = setup();
    await s.verified();
    const a = await s.send(OWNER, { action: "create", orderId: ID1, amount: "10" });
    const b = await s.send(OWNER, { action: "create", orderId: ID1, amount: "10" });
    expect(b).toEqual(a);
    expect(s.calls.filter((c) => c.name === "createOrder")).toHaveLength(1);
  });

  it("holds the amount to the limits", async () => {
    const s = setup();
    await s.verified();
    expect(await code(s.send(OWNER, { action: "create", orderId: ID1, amount: "0.50" }))).toBe("limit");
    expect(await code(s.send(OWNER, { action: "create", orderId: ID1, amount: "500.01" }))).toBe("limit");
    expect(s.calls.filter((c) => c.name === "createOrder")).toHaveLength(0);
  });

  it("allows three orders in ten minutes", async () => {
    const s = setup();
    await s.verified();
    for (let i = 0; i < 3; i++) await s.send(OWNER, { action: "create", orderId: `${i}0000000-0000-4000-8000-000000000000`, amount: "5" });
    expect(await code(s.send(OWNER, { action: "create", orderId: ID2, amount: "5" }))).toBe("throttled");
  });

  it("stops asking the provider after six tries in ten minutes that came to nothing", async () => {
    // Every try is an order at the provider, with a bank account of its own, and a refused one isn't in our books.
    const s = setup({ linq: { createOrder: async () => ({ ...order({}), amountNgn: 1 }) } });
    await s.verified();
    const go = () => code(s.send(OWNER, { action: "create", orderId: ID1, amount: "10" }));
    for (let i = 0; i < 6; i++) expect(await go()).toBe("provider");
    expect(await go()).toBe("throttled");
    expect(s.calls.filter((c) => c.name === "createOrder")).toHaveLength(6);
    await s.verified(OTHER);
    expect(await code(s.send(OTHER, { action: "create", orderId: ID2, amount: "10" }))).toBe("provider");
    s.tick(10 * 60_000 + 1);
    expect(await go()).toBe("provider");
  });

  it("gives a known order back however many tries there have been", async () => {
    const s = setup();
    await s.verified();
    for (let i = 0; i < 9; i++) expect(await code(s.send(OWNER, { action: "create", orderId: ID1, amount: "10" }))).toBe("ok");
    expect(s.calls.filter((c) => c.name === "createOrder")).toHaveLength(1);
  });

  const order = (over: Partial<LinqOnrampOrder>): LinqOnrampOrder => ({
    orderId: "L1",
    accountNumber: "0123456789",
    bankName: "Test Bank",
    accountName: "Collections",
    amountNgn: 15_600,
    amountStableCoin: 10,
    fee: 100,
    expiresAt: new Date(1_800_000_000_000 + 30 * 60_000).toISOString(),
    status: "pending",
    ...over,
  });

  it.each([
    ["a different amount of dollars", { amountStableCoin: 100, amountNgn: 155_100 }],
    ["naira a hundred times too large", { amountNgn: 1_560_000 }],
    ["an account number that isn't one", { accountNumber: "12345" }],
    ["a deadline already past", { expiresAt: new Date(1_700_000_000_000).toISOString() }],
    ["a fee out of all proportion", { fee: 9_000, amountNgn: 24_500 }],
  ])("refuses an order that comes back with %s", async (_what, over) => {
    const s = setup({ linq: { createOrder: async () => order(over) } });
    await s.verified();
    expect(await code(s.send(OWNER, { action: "create", orderId: ID1, amount: "10" }))).toBe("provider");
    expect(await s.store.getOrder(ID1)).toBeNull();
  });

  describe("the provider's flat fee, which its answer doesn't always name", () => {
    // Real figures, 2026-12-31: N1,930 asked for $1.20 at N1,525.80, and no word of the N100 inside it.
    const RATE = 1525.8;
    const small = (over: Partial<LinqOnrampOrder> = {}) => setup({ linq: { rate: async () => RATE, createOrder: async () => order({ amountStableCoin: 1.2, amountNgn: 1_930, fee: undefined, ...over }) } });
    const ask = (s: ReturnType<typeof setup>, amount = "1.20") => s.send(OWNER, { action: "create", orderId: ID1, amount }) as Promise<Extract<OnrampResponse, { action: "create" }>>;

    it.each([
      ["leaves it out", {}],
      ["says there is none", { fee: 0 }],
      ["names it", { fee: 100 }],
      ["names it in dollars", { fee: 0.07 }],
    ])("takes a small order when the provider %s, and says what the fee is", async (_what, over) => {
      const s = small(over);
      await s.verified();
      const r = await ask(s);
      // $1.20 x 1525.80 = 1830.96, and 99.04 on top makes the 1930 that is asked for
      expect(r.order).toMatchObject({ amountStable: "1200000", amountNgn: "1930.00", feeNgn: "99.04", rate: "1525.8" });
    });

    it("never shows a fee below nothing, when the rate has moved the person's way", async () => {
      const s = small({ amountNgn: 1_815 });
      await s.verified();
      expect((await ask(s)).order).toMatchObject({ amountNgn: "1815.00", feeNgn: "0.00" });
    });

    it("takes every amount from the smallest one up", async () => {
      const refused: string[] = [];
      for (let cents = 100; cents <= 300; cents++) {
        const dollars = cents / 100;
        const s = small({ amountStableCoin: dollars, amountNgn: Math.floor(dollars * RATE) + 100 });
        await s.verified();
        if ((await code(ask(s, dollars.toFixed(2)))) !== "ok") refused.push(dollars.toFixed(2));
      }
      expect(refused).toEqual([]);
    });

    // To the naira: 5% either way, and the flat fee (or a larger one that is named, up to N2,000) on top.
    it.each([
      ["500", 801_546, undefined, "38646.00"],
      ["500", 801_547, undefined, null],
      ["500", 724_755, undefined, "0.00"],
      ["500", 724_754, undefined, null],
      ["1", 2_103, undefined, "577.20"],
      ["1", 2_104, undefined, null],
      ["5", 9_511, 1_500, "1882.00"],
      ["5", 9_512, 1_500, null],
      ["1", 3_500, 2_000, "1974.20"],
      ["1", 3_500, 2_001, null],
    ])("holds the limits: %s dollars for N%i with a fee of %s named", async (dollars, amountNgn, fee, shown) => {
      const s = small({ amountStableCoin: Number(dollars), amountNgn, fee });
      await s.verified();
      if (shown === null) expect(await code(ask(s, dollars))).toBe("provider");
      else expect((await ask(s, dollars)).order).toMatchObject({ amountNgn: `${amountNgn}.00`, feeNgn: shown });
    });

    it.each([
      ["not named", undefined],
      ["0.07", 0.07],
    ])("writes down what the provider asked for with each order, fee %s", async (said, fee) => {
      const s = small({ fee });
      await s.verified();
      await ask(s);
      expect(s.logs.at(-1)).toMatch(/^\[onramp\] created /);
      expect(s.logs.at(-1)).toContain(`₦1,930.00 for 1.2 at 1525.8, fee ${said}`);
    });

    it.each([
      ["twice the naira", "1.2", 3_662, "₦3,662.00"],
      ["ten times the naira", "1.2", 18_310, "₦18,310.00"],
      ["a hundred times the naira", "1.2", 193_000, "₦193,000.00"],
      ["far too little naira", "1.2", 1_700, "₦1,700.00"],
      // seven digits and more are taken out of the logs, unless they are written as money
      ["a hundred times the naira", "10", 1_535_800, "₦1,535,800.00"],
    ])("still refuses %s for %s dollars, and writes down what came", async (_what, dollars, amountNgn, written) => {
      const s = small({ amountStableCoin: Number(dollars), amountNgn });
      await s.verified();
      expect(await code(ask(s, dollars))).toBe("provider");
      expect(await s.store.getOrder(ID1)).toBeNull();
      expect(s.logs.at(-1)).toContain(`${written} for ${dollars} at 1525.8, fee not named`);
    });
  });

  it("follows an order to delivered, and never back", async () => {
    let status = "pending";
    const s = setup({ linq: { orderStatus: async () => ({ status }) } });
    await s.verified();
    await s.send(OWNER, { action: "create", orderId: ID1, amount: "10" });
    const read = async () => {
      s.tick(6_000);
      return ((await s.send(OWNER, { action: "get", orderId: ID1 })) as Extract<OnrampResponse, { action: "get" }>).order.status;
    };
    expect(await read()).toBe("awaiting_payment");
    status = "processing";
    expect(await read()).toBe("processing");
    status = "pending";
    expect(await read()).toBe("processing");
    status = "order.completed";
    expect(await read()).toBe("delivered");
    status = "failed";
    expect(await read()).toBe("delivered");
  });

  it("calls an order expired when nothing was paid long after its deadline", async () => {
    const s = setup({ linq: { orderStatus: async () => ({ status: "pending" }) } });
    await s.verified();
    await s.send(OWNER, { action: "create", orderId: ID1, amount: "10" });
    s.tick(46 * 60_000);
    expect(await s.send(OWNER, { action: "get", orderId: ID1 })).toMatchObject({ order: { status: "expired" } });
  });

  it("still shows an order when the provider can't be reached", async () => {
    const s = setup({ linq: { orderStatus: async () => Promise.reject(new LinqOnrampError(0, "down", undefined, undefined, "unreachable")) } });
    await s.verified();
    await s.send(OWNER, { action: "create", orderId: ID1, amount: "10" });
    s.tick(6_000);
    expect(await s.send(OWNER, { action: "get", orderId: ID1 })).toMatchObject({ order: { status: "awaiting_payment" } });
  });
});

describe("add money: helpers", () => {
  it.each([
    ["left out", {}],
    ["null", { fee: null }],
    ["0", { fee: 0 }],
    ["100", { fee: 100 }],
  ])("reads an order whose fee is %s", async (_what, over) => {
    const answer = { orderId: "L1", accountNumber: "0123456789", bankName: "Test Bank", accountName: "Collections", amountNgn: 1930, amountStableCoin: 1.2, expiresAt: "2026-12-31T18:30:00Z", status: "pending", ...over };
    const linq = createLinqOnrampClient({ apiKey: "none", baseUrl: "http://127.0.0.1:1", fetch: async () => new Response(JSON.stringify(answer)) });
    expect(await linq.createOrder({ customerRef: "c", amountStableCoin: 1.2, walletAddress: OWNER, rate: 1525.8 })).toMatchObject({ amountNgn: 1930 });
  });

  it("reads the provider's status words", () => {
    expect(normalizeOnrampStatus("pending")).toBe("awaiting_payment");
    expect(normalizeOnrampStatus("initiated")).toBe("awaiting_payment");
    expect(normalizeOnrampStatus("processing")).toBe("processing");
    expect(normalizeOnrampStatus("order.completed")).toBe("delivered");
    expect(normalizeOnrampStatus("failed: bank rejected")).toBe("failed");
    expect(normalizeOnrampStatus("expired")).toBe("expired");
    expect(normalizeOnrampStatus("refund_pending")).toBeNull();
    expect(normalizeOnrampStatus("something new")).toBeNull();
  });

  it("tidies Nigerian phone numbers", () => {
    expect(tidyPhone("0803 123 4567")).toBe("08031234567");
    expect(tidyPhone("+2348031234567")).toBe("08031234567");
    expect(tidyPhone("2349031234567")).toBe("09031234567");
    expect(tidyPhone("12345")).toBeNull();
  });

  it("takes long runs of digits out of anything logged", () => {
    expect(loggable("NIN 12345678901 for 08031234567")).toBe("NIN [redacted] for [redacted]");
  });
});
