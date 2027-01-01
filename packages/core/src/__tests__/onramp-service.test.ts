import { describe, expect, it } from "vitest";
import { canonicalOnrampSessionBytes, normalizeOnrampStatus, sameMailbox, tidyPhone, type OnrampMessage, type OnrampResponse } from "../onramp/index";
import { createLinqOnrampClient, LinqOnrampError, loggable, type LinqOnrampClient, type LinqOnrampOrder } from "../onramp/linq";
import { createMockLinqOnrampClient } from "../onramp/mock-linq";
import { createOnrampService, OnrampError, type OnrampServiceConfig, type OnrampServiceDeps } from "../onramp/service";
import { createMemoryOnrampStore, type OnrampStore } from "../onramp/store";

const OWNER = `0x${"a".repeat(64)}`;
const OTHER = `0x${"b".repeat(64)}`;
const NIN = "12345678901";
const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

type Draft = OnrampMessage extends infer M ? (M extends unknown ? Omit<M, "owner" | "timestamp"> : never) : never;

function setup(over: { linq?: Partial<LinqOnrampClient>; config?: Partial<OnrampServiceConfig>; provenEmail?: OnrampServiceDeps["provenEmail"]; store?: OnrampStore } = {}) {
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
  const store = over.store ?? createMemoryOnrampStore();
  const service = createOnrampService({
    store,
    linq,
    now: () => t,
    log: (m) => logs.push(m),
    config: { network: "mainnet", ...over.config },
    provenEmail: over.provenEmail,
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
  return { service, store, linq, send, logs, calls, details, verified, tick: (ms: number) => (t += ms), now: () => t };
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

  it("an answer that isn't a yes is no pass", async () => {
    const s = setup({ linq: { submitKyc: async (customerRef) => ({ customerRef, verified: false }) } });
    await s.send(OWNER, s.details);
    expect(await code(s.send(OWNER, { action: "kyc", nin: NIN }))).toBe("nin_failed");
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ verified: false });
  });

  it("the provider naming the very customer it was asked for confirms nobody", async () => {
    const s = setup({ linq: { provisionCustomer: async (d) => Promise.reject(new LinqOnrampError(409, "already registered", "email_already_in_use", d.customerRef)) } });
    expect(await s.send(OWNER, s.details)).toMatchObject({ customer: "unverified" });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: OWNER, verified: false });
  });

  it("takes details eight times an hour from one wallet", async () => {
    const s = setup();
    for (let i = 0; i < 8; i++) expect(await code(s.send(OWNER, s.details))).toBe("ok");
    expect(await code(s.send(OWNER, s.details))).toBe("throttled");
    expect(await code(s.send(OTHER, s.details))).toBe("ok");
    s.tick(61 * 60_000);
    expect(await code(s.send(OWNER, s.details))).toBe("ok");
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

describe("add money: an email the provider already has, from another wallet", () => {
  // The provider keeps an email, and a NIN, for the first customer that used it, and answers with whose it is.
  const THEIRS = "other_wallet_1";
  const MINE = "ada.obi@gmail.com";
  const proof = { token: "google-says-so", salt: "s".repeat(24) };

  /** A provider where `MINE` belongs to somebody already checked, one reference always gives the same customer back, and that person's NIN is spent. */
  function provider(opts: { checked?: boolean } = {}) {
    const emails = new Map([[MINE, THEIRS]]);
    const checked = new Set(opts.checked === false ? [] : [THEIRS]);
    const made = new Set([THEIRS]);
    return {
      provisionCustomer: async ({ customerRef, email }: { customerRef: string; email: string }) => {
        if (made.has(customerRef)) return { customerRef, verified: checked.has(customerRef), created: false };
        const whose = emails.get(email);
        if (whose) throw new LinqOnrampError(409, `This email is already registered under customerRef "${whose}"`, "email_already_in_use", whose);
        emails.set(email, customerRef);
        made.add(customerRef);
        return { customerRef, verified: false, created: true };
      },
      customerStatus: async (customerRef: string) => ({ customerRef, verified: checked.has(customerRef) }),
      submitKyc: async (customerRef: string) => {
        if (checked.size > 0) throw new LinqOnrampError(409, "This NIN has already been used", "nin_already_used");
        checked.add(customerRef);
        return { customerRef, verified: true };
      },
    } satisfies Partial<LinqOnrampClient>;
  }
  /** Google, as far as the rules can tell: it says whose mailbox the person signed in to. */
  const google = (email: string) => async () => ({ ok: true as const, email });
  const mine = { action: "profile", firstName: "Ada", lastName: "Obi", email: MINE, phone: "08031234567" } as const;
  const said = async (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);

  it("asks for proof instead of turning them away, and ties nothing to the wallet yet", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    expect(await code(s.send(OWNER, mine))).toBe("email_known");
    expect(await s.store.getCustomer(OWNER)).toBeNull();
  });

  it.each([MINE, "ada@yahoo.com"])("says the same whether or not anybody was checked under %s: that is for its owner to hear", async (email) => {
    const heard: string[] = [];
    for (const checked of [true, false]) {
      const s = setup({ linq: { ...provider({ checked }), provisionCustomer: async () => Promise.reject(new LinqOnrampError(409, "taken", "email_already_in_use", THEIRS)) }, provenEmail: google(email) });
      heard.push(`${await code(s.send(OWNER, { ...mine, email }))}: ${await said(s.send(OWNER, { ...mine, email }))}`);
      expect(s.calls.filter((c) => c.name === "customerStatus")).toHaveLength(0);
    }
    expect(heard[0]).toBe(heard[1]);
  });

  it("with the proof, the identity they already have carries over, and no NIN is asked for", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    expect(await s.send(OWNER, { ...mine, proof })).toEqual({ action: "profile", customer: "verified" });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: THEIRS, verified: true });
    expect(await s.send(OWNER, { action: "create", orderId: ID1, amount: "10" })).toMatchObject({ order: { status: "awaiting_payment" } });
    expect(s.calls.find((c) => c.name === "createOrder")!.args[0]).toMatchObject({ customerRef: THEIRS, walletAddress: OWNER });
    expect(s.calls.filter((c) => c.name === "submitKyc")).toHaveLength(0);
  });

  it("knowing somebody's email is not enough: another Google account gets nothing", async () => {
    const s = setup({ linq: provider(), provenEmail: google("somebody.else@gmail.com") });
    expect(await code(s.send(OWNER, { ...mine, proof }))).toBe("email_unproven");
    expect(await s.store.getCustomer(OWNER)).toBeNull();
    expect(await code(s.send(OWNER, { action: "create", orderId: ID1, amount: "10" }))).toBe("needs_details");
  });

  it("the proof is read for the wallet that asks", async () => {
    const asked: unknown[] = [];
    const s = setup({ linq: provider(), provenEmail: async (owner, p) => (asked.push([owner, p]), { ok: true, email: MINE }) });
    await s.send(OTHER, { ...mine, proof });
    expect(asked).toEqual([[OTHER, proof]]);
  });

  it.each(["again", "not-google"] as const)("a proof that doesn't hold (%s) gives nothing", async (why) => {
    const s = setup({ linq: provider(), provenEmail: async () => ({ ok: false, why }) });
    expect(await code(s.send(OWNER, { ...mine, proof }))).toBe("email_unproven");
    expect(await s.store.getCustomer(OWNER)).toBeNull();
  });

  it("when Google can't be reached nothing is given, and the person is told to try again", async () => {
    const s = setup({ linq: provider(), provenEmail: async () => Promise.reject(new Error("fetch failed")) });
    expect(await code(s.send(OWNER, { ...mine, proof }))).toBe("provider");
    expect(await s.store.getCustomer(OWNER)).toBeNull();
  });

  it("only an identity that is already confirmed carries over", async () => {
    const s = setup({ linq: provider({ checked: false }), provenEmail: google(MINE) });
    expect(await code(s.send(OWNER, { ...mine, proof }))).toBe("email_taken");
    expect(await said(s.send(OWNER, { ...mine, proof }))).toContain("no finished NIN check");
    expect(await s.store.getCustomer(OWNER)).toBeNull();
    // and with another email they do the check here, as anybody new does
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    expect(await s.send(OWNER, { action: "kyc", nin: NIN })).toMatchObject({ customer: "verified" });
  });

  it("somebody who typed my email before I came is never confirmed by my NIN", async () => {
    const free = provider({ checked: false });
    const s = setup({ linq: free, provenEmail: google("ada.fresh@gmail.com") });
    const fresh = { ...mine, email: "ada.fresh@gmail.com" };
    // the stranger gives my email from their own wallet, and waits
    expect(await s.send(OTHER, fresh)).toMatchObject({ customer: "unverified" });
    // I come, and it really is my email
    expect(await code(s.send(OWNER, { ...fresh, proof }))).toBe("email_taken");
    await s.send(OWNER, { ...mine, email: "ada.other@gmail.com" });
    expect(await s.send(OWNER, { action: "kyc", nin: NIN })).toMatchObject({ customer: "verified" });
    s.tick(60_000);
    expect(await s.send(OTHER, { action: "me" })).toMatchObject({ customer: "unverified" });
  });

  it("when the provider can't say whether they were checked, says to try again and ties nothing", async () => {
    const s = setup({ linq: { ...provider(), customerStatus: async () => Promise.reject(new LinqOnrampError(500, "down")) }, provenEmail: google(MINE) });
    expect(await code(s.send(OWNER, { ...mine, proof }))).toBe("provider");
    expect(await s.store.getCustomer(OWNER)).toBeNull();
  });

  it("a customer the provider can't find again is nobody who was checked", async () => {
    const s = setup({ linq: { ...provider(), customerStatus: async () => Promise.reject(new LinqOnrampError(404, "no such customer")) }, provenEmail: google(MINE) });
    expect(await code(s.send(OWNER, { ...mine, proof }))).toBe("email_taken");
    expect(await s.store.getCustomer(OWNER)).toBeNull();
  });

  // Somebody's phone number, typed next to one's own email: the customer that is named then is the phone's, and the proof is about the email.
  it.each([
    ["phone_already_in_use", "bad_request"],
    [undefined, "email_taken"],
  ])("a customer named for any other reason (%s) is handed to nobody, whatever email is proven", async (why, answer) => {
    const s = setup({ linq: { ...provider(), provisionCustomer: async () => Promise.reject(new LinqOnrampError(409, "already registered", why, THEIRS)) }, provenEmail: google(MINE) });
    expect(await code(s.send(OWNER, mine))).toBe(answer);
    expect(await code(s.send(OWNER, { ...mine, proof }))).toBe(answer);
    expect(await s.store.getCustomer(OWNER)).toBeNull();
    if (why) expect(s.logs.at(-1)).toContain(why);
  });

  it("an email in use that the provider names nobody for is refused, proof or no proof", async () => {
    const s = setup({ linq: { ...provider(), provisionCustomer: async () => Promise.reject(new LinqOnrampError(409, "taken", "email_already_in_use")) }, provenEmail: google(MINE) });
    for (const m of [mine, { ...mine, proof }]) {
      expect(await code(s.send(OWNER, m))).toBe("email_taken");
      expect(await said(s.send(OWNER, m))).toBe("That email is already used by another account with our payment partner. Use a different email.");
    }
    expect(await s.store.getCustomer(OWNER)).toBeNull();
  });

  it("without a way to prove it, says what it always said", async () => {
    const s = setup({ linq: provider() });
    const taken = "That email is already used by another account with our payment partner. Use a different email.";
    expect(await said(s.send(OWNER, mine))).toBe(taken);
    // a proof nobody can read is no proof
    expect(await said(s.send(OWNER, { ...mine, proof }))).toBe(taken);
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    expect(await said(s.send(OWNER, { action: "kyc", nin: NIN }))).toBe("That NIN has already been used for another account. If it is yours, contact support.");
  });

  it("of a used NIN it says where the other email can be given, because the phone app has no page for that, and who else can help", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    const words = await said(s.send(OWNER, { action: "kyc", nin: NIN }));
    expect(words).toContain("intodreef.xyz");
    expect(words).toContain("contact support");
  });

  it("doesn't move somebody off a customer whose check landed without us hearing", async () => {
    const s = setup({ provenEmail: google(MINE) });
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    await s.linq.submitKyc(OWNER, NIN);
    const before = s.calls.filter((c) => c.name === "provisionCustomer").length;
    expect(await s.send(OWNER, { ...mine, email: "third@gmail.com", another: true })).toMatchObject({ customer: "verified" });
    expect(s.calls.filter((c) => c.name === "provisionCustomer")).toHaveLength(before);
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: OWNER, verified: true });
  });

  it("a NIN found used is no refusal when it was used by this very wallet", async () => {
    let landed = false;
    const s = setup({
      linq: {
        customerStatus: async (customerRef) => ({ customerRef, verified: landed }),
        submitKyc: async () => ((landed = true), Promise.reject(new LinqOnrampError(409, "already used", "nin_already_used"))),
      },
    });
    await s.send(OWNER, s.details);
    expect(await s.send(OWNER, { action: "kyc", nin: NIN })).toMatchObject({ customer: "verified" });
  });

  it("doesn't send somebody to Google about an address Google can't speak for", async () => {
    for (const email of ["ada@yahoo.com", "ada@yahoo.co.uk", "ada@outlook.com", "ada@icloud.com"]) {
      const s = setup({ linq: { ...provider(), provisionCustomer: async () => Promise.reject(new LinqOnrampError(409, "taken", "email_already_in_use", THEIRS)) }, provenEmail: google(email) });
      expect(await code(s.send(OWNER, { ...mine, email }))).toBe("email_taken");
      expect(await said(s.send(OWNER, { ...mine, email }))).toContain("contact support");
    }
  });

  it("an email the provider hasn't seen needs no proof", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    expect(await s.send(OWNER, { ...mine, email: "new@gmail.com" })).toMatchObject({ customer: "unverified" });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: OWNER });
  });

  it("lets somebody who gave a different email first go back to the one their NIN is under", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    expect(await code(s.send(OWNER, { action: "kyc", nin: NIN }))).toBe("nin_used");
    // Asked again under the same reference, the provider gives the same customer back and never looks at the email.
    expect(await s.send(OWNER, mine)).toMatchObject({ customer: "unverified" });
    // So "another email" is asked under a new one.
    expect(await code(s.send(OWNER, { ...mine, another: true }))).toBe("email_known");
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: OWNER, verified: false });
    expect(await s.send(OWNER, { ...mine, another: true, proof })).toMatchObject({ customer: "verified" });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: THEIRS, verified: true });
  });

  it("an email this wallet gave before is no refusal: back to it, with the NIN still to give", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    const give = async (email: string) => [(await s.send(OWNER, { ...mine, email, another: true }) as { customer: string }).customer, (await s.store.getCustomer(OWNER))!.customerRef];
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    expect(await give("second@gmail.com")).toEqual(["unverified", OWNER]);
    const third = await give("third@gmail.com");
    expect(third[1]).not.toBe(OWNER);
    // the same again, as somebody does whose connection dropped before they heard
    expect(await give("third@gmail.com")).toEqual(third);
    expect(await give("second@gmail.com")).toEqual(["unverified", OWNER]);
  });

  /** That provider, but the customer it makes for this email is never heard of: the answer is lost, once. */
  function losing(email: string) {
    const p = provider();
    let lost = false;
    const provisionCustomer = async (d: { customerRef: string; email: string }) => {
      const c = await p.provisionCustomer(d);
      if (lost || d.email !== email) return c;
      lost = true;
      throw new LinqOnrampError(0, "Linq took too long to answer", undefined, undefined, "timeout");
    };
    return { ...p, provisionCustomer };
  }

  it("an answer lost on the way doesn't hide the next email they give", async () => {
    const s = setup({ provenEmail: google(MINE), linq: losing("third@gmail.com") });
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    expect(await code(s.send(OWNER, { ...mine, email: "third@gmail.com", another: true }))).toBe("provider");
    // There is a customer under the next reference now, made for "third". It is given back whatever email comes with it.
    expect(await code(s.send(OWNER, { ...mine, another: true }))).toBe("email_known");
  });

  it.each([mine, { ...mine, proof }])("nor when it was the answer to their very first email (%#)", async (next) => {
    const s = setup({ provenEmail: google(MINE), linq: losing("first@gmail.com") });
    expect(await code(s.send(OWNER, { ...mine, email: "first@gmail.com" }))).toBe("provider");
    expect(await s.store.getCustomer(OWNER)).toBeNull();
    expect(await code(s.send(OWNER, next))).toBe("proof" in next ? "ok" : "email_known");
    expect((await s.store.getCustomer(OWNER))?.customerRef).toBe("proof" in next ? THEIRS : undefined);
  });

  it("the same email given again after a lost answer is the same customer", async () => {
    const s = setup({ provenEmail: google(MINE), linq: losing("first@gmail.com") });
    await code(s.send(OWNER, { ...mine, email: "first@gmail.com" }));
    expect(await s.send(OWNER, { ...mine, email: "first@gmail.com" })).toMatchObject({ customer: "unverified" });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: OWNER, verified: false });
  });

  it("where there is nobody to ask about an email, a customer given back is taken as it is, as always", async () => {
    const s = setup({ linq: losing("first@gmail.com") });
    await code(s.send(OWNER, { ...mine, email: "first@gmail.com" }));
    expect(await s.send(OWNER, mine)).toMatchObject({ customer: "unverified" });
    expect(s.calls.filter((c) => c.name === "provisionCustomer").map((c) => (c.args[0] as { customerRef: string }).customerRef)).toEqual([OWNER, OWNER]);
  });

  it("nor do any number of emails they gave before", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    for (const n of ["a", "b", "c", "d", "e", "a"]) await s.send(OWNER, { ...mine, email: `${n}@gmail.com`, another: true });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: OWNER });
    // More than are looked through in one go. Nothing is said about an email nobody has looked at, and the next press gets there.
    expect(await said(s.send(OWNER, { ...mine, another: true }))).toBe("We couldn't save your details right now. Try again in a minute.");
    expect(await code(s.send(OWNER, { ...mine, another: true }))).toBe("email_known");
  });

  it.each(["the first email", "the NIN"])("a check that lands after they gave another email is found again, by %s", async (how) => {
    let landed = false;
    const s = setup({
      provenEmail: google(MINE),
      linq: {
        ...provider({ checked: false }),
        // the register takes longer than anybody waits
        submitKyc: async () => Promise.reject(landed ? new LinqOnrampError(409, "already used", "nin_already_used") : new LinqOnrampError(0, "Linq took too long to answer", undefined, undefined, "timeout")),
        customerStatus: async (customerRef) => ({ customerRef, verified: landed && customerRef === OWNER }),
      },
    });
    const first = { ...mine, email: "first@gmail.com" };
    await s.send(OWNER, first);
    expect(await code(s.send(OWNER, { action: "kyc", nin: NIN }))).toBe("provider");
    for (const email of ["second@gmail.com", "third@gmail.com"]) await s.send(OWNER, { ...mine, email, another: true });
    landed = true;
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ verified: false });
    expect(await s.send(OWNER, how === "the NIN" ? { action: "kyc", nin: NIN } : { ...first, another: true })).toMatchObject({ customer: "verified" });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: OWNER, verified: true });
  });

  it("and one under a later email, after they had gone back to the first", async () => {
    let landed = false;
    const made = new Set<string>();
    const p = provider({ checked: false });
    const s = setup({
      provenEmail: google(MINE),
      linq: {
        ...p,
        provisionCustomer: async (d) => p.provisionCustomer(d).then((c) => (made.add(c.customerRef), c)),
        submitKyc: async () => Promise.reject(landed ? new LinqOnrampError(409, "already used", "nin_already_used") : new LinqOnrampError(0, "Linq took too long to answer", undefined, undefined, "timeout")),
        customerStatus: async (customerRef) => (made.has(customerRef) ? { customerRef, verified: landed && customerRef !== OWNER } : Promise.reject(new LinqOnrampError(404, "No such customer"))),
      },
    });
    const first = { ...mine, email: "first@gmail.com", another: true } as const;
    await s.send(OWNER, first);
    await s.send(OWNER, { ...first, email: "second@gmail.com" });
    const second = (await s.store.getCustomer(OWNER))!.customerRef;
    expect(await code(s.send(OWNER, { action: "kyc", nin: NIN }))).toBe("provider");
    await s.send(OWNER, first);
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: OWNER, verified: false });
    landed = true;
    expect(await s.send(OWNER, { action: "kyc", nin: NIN })).toMatchObject({ customer: "verified" });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: second, verified: true });
  });

  it("for a NIN used by somebody else it doesn't go on asking about references nobody made", async () => {
    const s = setup({ provenEmail: google(MINE), linq: { ...provider(), customerStatus: async (customerRef) => (customerRef === OWNER ? { customerRef, verified: false } : Promise.reject(new LinqOnrampError(404, "No such customer"))) } });
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    s.tick(60_000);
    const before = s.calls.length;
    expect(await code(s.send(OWNER, { action: "kyc", nin: NIN }))).toBe("nin_used");
    expect(s.calls.slice(before).filter((c) => c.name === "customerStatus").length).toBeLessThanOrEqual(3);
  });

  it("a check that passes while another email is being looked up stands", async () => {
    let asked = () => {};
    let answer = () => {};
    const isAsked = new Promise<void>((r) => (asked = r));
    const answered = new Promise<void>((r) => (answer = r));
    const p = provider({ checked: false });
    const s = setup({
      provenEmail: google(MINE),
      linq: {
        ...p,
        provisionCustomer: async (d) => {
          const c = await p.provisionCustomer(d);
          if (d.email === "third@gmail.com") (asked(), await answered);
          return c;
        },
      },
    });
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    const slower = s.send(OWNER, { ...mine, email: "third@gmail.com", another: true });
    await isAsked;
    expect(await s.send(OWNER, { action: "kyc", nin: NIN })).toMatchObject({ customer: "verified" });
    answer();
    expect(await slower).toMatchObject({ customer: "verified" });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: OWNER, verified: true });
  });

  it("and so is one that lands under an email they had already left again", async () => {
    let at = "";
    const s = setup({
      provenEmail: google(MINE),
      linq: {
        ...provider({ checked: false }),
        submitKyc: async () => Promise.reject(new LinqOnrampError(0, "Linq took too long to answer", undefined, undefined, "timeout")),
        provisionCustomer: async ({ customerRef }) => ({ customerRef, verified: customerRef === at, created: at === "" }),
        customerStatus: async (customerRef) => ({ customerRef, verified: customerRef === at }),
      },
    });
    await s.send(OWNER, { ...mine, email: "first@gmail.com" });
    await s.send(OWNER, { ...mine, email: "second@gmail.com", another: true });
    const second = (await s.store.getCustomer(OWNER))!;
    await s.store.putCustomer({ ...second, customerRef: OWNER });
    at = second.customerRef;
    expect(await s.send(OWNER, { ...mine, email: "third@gmail.com", another: true })).toMatchObject({ customer: "verified" });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: at, verified: true });
  });

  it("a proof speaks for the email that came with it, even if this wallet gave another one meanwhile", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    // on the phone, say, while the page was at Google
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    expect(await s.send(OWNER, { ...mine, proof })).toMatchObject({ customer: "verified" });
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef: THEIRS, verified: true });
  });

  it("after another email that is new to the provider, the check, what is kept and the order are all under it", async () => {
    const s = setup({ linq: provider({ checked: false }), provenEmail: google(MINE) });
    await s.send(OWNER, { ...mine, email: "second@gmail.com" });
    await s.send(OWNER, { ...mine, email: "third@gmail.com", another: true });
    const customerRef = (await s.store.getCustomer(OWNER))!.customerRef;
    expect(customerRef).not.toBe(OWNER);
    expect(await s.send(OWNER, { action: "kyc", nin: NIN })).toMatchObject({ customer: "verified" });
    await s.send(OWNER, { action: "create", orderId: ID1, amount: "10" });
    expect(s.calls.filter((c) => c.name === "submitKyc").map((c) => c.args[0])).toEqual([customerRef]);
    expect(await s.store.getCustomer(OWNER)).toMatchObject({ customerRef, verified: true });
    expect(s.calls.find((c) => c.name === "createOrder")!.args[0]).toMatchObject({ customerRef, walletAddress: OWNER });
  });

  it("another wallet's second reference is never taken for this one's own", async () => {
    const s = setup({ linq: provider({ checked: false }), provenEmail: google("third@gmail.com") });
    await s.send(OTHER, { ...mine, email: "second@gmail.com" });
    await s.send(OTHER, { ...mine, email: "third@gmail.com", another: true });
    await s.send(OTHER, { action: "kyc", nin: NIN });
    const third = { ...mine, email: "third@gmail.com" };
    expect(await code(s.send(OWNER, third))).toBe("email_known");
    expect(await s.store.getCustomer(OWNER)).toBeNull();
    expect(await s.send(OWNER, { ...third, proof })).toMatchObject({ customer: "verified" });
  });

  it("gives every other email a reference of its own, and never one that could be another wallet's", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    const refs: string[] = [];
    for (const email of ["a@gmail.com", "b@gmail.com", "c@gmail.com"]) {
      await s.send(OWNER, { ...mine, email, another: true });
      refs.push((await s.store.getCustomer(OWNER))!.customerRef);
    }
    await s.send(OTHER, { ...mine, email: "d@gmail.com" });
    await s.send(OTHER, { ...mine, email: "e@gmail.com", another: true });
    refs.push((await s.store.getCustomer(OTHER))!.customerRef);
    expect(new Set(refs).size).toBe(4);
    expect(refs[0]).toBe(OWNER);
    for (const r of refs) expect(r.length).toBeLessThanOrEqual(OWNER.length);
  });

  it("somebody already checked here stays as they are, and nobody is asked about it", async () => {
    const s = setup({ provenEmail: google(MINE) });
    await s.verified();
    const had = await s.store.getCustomer(OWNER);
    const asked = s.calls.length;
    s.tick(60_000);
    expect(await s.send(OWNER, { ...mine, another: true, proof })).toMatchObject({ customer: "verified" });
    expect(s.calls).toHaveLength(asked);
    expect(await s.store.getCustomer(OWNER)).toEqual(had);
  });

  it("holds one person to five wallets, or the limits for one wallet would mean nothing", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    const wallet = (n: number) => `0x${String(n).repeat(64)}`;
    for (let n = 1; n <= 5; n++) {
      expect(await s.send(wallet(n), { ...mine, proof })).toMatchObject({ customer: "verified" });
      // one now and then, and not all within the hour that is counted in memory
      s.tick(2 * 60 * 60_000);
    }
    expect(await code(s.send(wallet(6), { ...mine, proof }))).toBe("limit");
    expect(await s.store.getCustomer(wallet(6))).toBeNull();
  });

  it("nor more than five by asking from many at the same moment, on more than one server", async () => {
    const store = createMemoryOnrampStore();
    const servers = [0, 1, 2].map(() => setup({ linq: provider(), provenEmail: google(MINE), store }));
    const wallets = Array.from({ length: 12 }, (_, i) => `0x${(i + 16).toString(16).repeat(32)}`);
    const answers = await Promise.all(wallets.map((w, i) => code(servers[i % 3]!.send(w, { ...mine, proof }))));
    expect(answers.filter((a) => a === "ok")).toHaveLength(5);
    expect(answers.filter((a) => a === "limit")).toHaveLength(7);
    const rows = await Promise.all(wallets.map((w) => store.getCustomer(w)));
    expect(rows.filter((r) => r?.customerRef === THEIRS)).toHaveLength(5);
  });

  it("a wallet that couldn't be saved is not one of the five", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    const put = s.store.putCustomer;
    s.store.putCustomer = async () => Promise.reject(new Error("the database is away"));
    for (let n = 0; n < 6; n++) expect(await code(s.send(OWNER, { ...mine, proof }))).toContain("the database is away");
    s.store.putCustomer = put;
    expect(await s.send(OWNER, { ...mine, proof })).toMatchObject({ customer: "verified" });
  });

  it("keeps and logs neither the email nor Google's answer", async () => {
    const s = setup({ linq: provider(), provenEmail: google(MINE) });
    await code(s.send(OWNER, mine));
    await s.send(OWNER, { ...mine, proof });
    const kept = JSON.stringify(await s.store.getCustomer(OWNER)) + s.logs.join("\n");
    for (const secret of [MINE, proof.token, proof.salt, "Ada", "08031234567"]) expect(kept).not.toContain(secret);
  });

  it("one mailbox, however it is written", () => {
    for (const [a, b] of [
      ["ada.obi@gmail.com", "adaobi@gmail.com"],
      ["Ada.Obi@Gmail.com", "adaobi+naira@googlemail.com"],
      ["ada@work.ng", "ADA@work.ng"],
    ] as const) expect(sameMailbox(a, b)).toBe(true);
    for (const [a, b] of [
      ["ada@gmail.com", "ada@work.ng"],
      ["a.da@work.ng", "ada@work.ng"],
      ["ada+x@work.ng", "ada@work.ng"],
      ["ada@gmail.com", "adaa@gmail.com"],
      ["ada@gmail.com.evil.ng", "ada@gmail.com"],
      ["", ""],
      ["@gmail.com", "+x@gmail.com"],
    ] as const) expect(sameMailbox(a, b)).toBe(false);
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

  it.each([true, false, undefined])("hears whether a customer was made or only given back (%s)", async (created) => {
    const linq = createLinqOnrampClient({ apiKey: "none", baseUrl: "http://127.0.0.1:1", fetch: async () => new Response(JSON.stringify({ customerRef: "c", verified: false, created })) });
    expect(await linq.provisionCustomer({ customerRef: "c", firstName: "Ada", lastName: "Obi", email: "ada@example.com", phone: "08031234567" })).toEqual({ customerRef: "c", verified: false, created });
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
