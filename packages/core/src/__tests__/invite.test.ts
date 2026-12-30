import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { invite, passkey } from "../index";
import { InviteError, createInviteService, createMemoryInviteStore, createSqlInviteStore, lineOf, type Earnings, type InviteService, type InviteStore, type SqlQuery } from "../server";
import { SoftAuthenticator } from "./helpers/soft-authenticator";

const T0 = 1_800_000_000_000;
const DAY = 24 * 3600_000;

let device: SoftAuthenticator;
let ada: passkey.PasskeyWallet;
let ben: passkey.PasskeyWallet;
let chi: passkey.PasskeyWallet;
let adasKey: string;
let adasCode: string;
let bensCode: string;

beforeAll(async () => {
  device = new SoftAuthenticator();
  [ada, ben, chi] = [await passkey.createPasskey(device), await passkey.createPasskey(device), await passkey.createPasskey(device)];
  adasKey = await invite.inviteKey(ada);
  adasCode = await invite.inviteCode(adasKey);
  bensCode = await invite.inviteCode(await invite.inviteKey(ben));
});

describe("an invite's key and code", () => {
  it("stay the same for ever: links already sent carry them", async () => {
    // Never update these to make a test pass.
    const key = await invite.inviteKey({ address: `0x${"a".repeat(64)}`, credentialId: "AAECAwQFBgcICQoLDA0ODw" });
    expect(key).toBe("6510b3a44326e97773adf76786149c37fdb6ecce8032e5103d8032c607b5c3fc");
    expect(await invite.inviteCode(key)).toBe("BSYPfTpYKX3");
  });
  it("are the same wherever the wallet is opened, however its address is written", async () => {
    const short = { address: "0xabc", credentialId: "AAEC" };
    expect(await invite.inviteKey({ address: `0x${"0".repeat(61)}ABC`, credentialId: "AAEC" })).toBe(await invite.inviteKey(short));
    expect(await invite.inviteKey({ ...ada, publicKey: "anything" } as passkey.PasskeyWallet)).toBe(adasKey);
  });
  it("can't be worked out from the address alone", async () => {
    // Addresses are public. If the code came from the address, an invite in someone's bio would show what they own.
    expect(await invite.inviteKey({ address: ada.address, credentialId: ben.credentialId })).not.toBe(adasKey);
    await expect(invite.inviteKey({ address: ada.address, credentialId: "" })).rejects.toThrow();
  });
  it("give every wallet its own, and the code doesn't show the key", async () => {
    expect(new Set([adasCode, bensCode, await invite.inviteCode(await invite.inviteKey(chi))]).size).toBe(3);
    expect(adasKey).toMatch(/^[0-9a-f]{64}$/);
    expect(invite.isInviteCode(adasCode)).toBe(true);
    await expect(invite.inviteCode("not a key")).rejects.toThrow();
  });
  it("make a link short enough to read out", () => {
    const url = invite.inviteUrl("https://intodreef.xyz/", adasCode);
    expect(url).toBe(`https://intodreef.xyz/i/${adasCode}`);
    expect(url.length).toBeLessThan(40);
    expect(() => invite.inviteUrl("https://intodreef.xyz", "nope")).toThrow();
  });
  it("know a code from anything else", () => {
    for (const text of ["", "short", `${adasCode}1`, adasCode.slice(1), "0OIl0OIl0OI", "../wallet", "abc def ghi"]) expect(invite.isInviteCode(text), text).toBe(false);
  });
});

describe("what a new wallet signs", () => {
  it("names the invite, the wallet and the time, and can't be read as anything else", () => {
    const said = new TextDecoder().decode(invite.canonicalInviteBytes({ code: adasCode, owner: ben.address, timestamp: T0 }));
    expect(said).toBe(`reef:invite:1\n["join","${adasCode}","${ben.address}",${T0}]`);
  });
  it("proves the passkey works in the same tap that makes the wallet", async () => {
    const join = { code: adasCode, owner: ben.address, timestamp: T0 };
    const bytes = invite.canonicalInviteBytes(join);
    const signature = await passkey.signPasskeyCheck(ben, device, bytes);
    const asked: unknown[] = [];
    const node = { signatureVerificationService: { verifySignature: async (q: unknown) => (asked.push(q), { response: { isValid: true } }) } } as unknown as Parameters<typeof passkey.confirmPasskey>[0];
    await passkey.confirmPasskey(node, ben, signature, bytes);
    expect(asked.length).toBe(1);
    // It is good for that message only: not for the plain check, and not for another invite.
    await expect(passkey.confirmPasskey(node, ben, signature)).rejects.toThrow();
    await expect(passkey.confirmPasskey(node, ben, signature, invite.canonicalInviteBytes({ ...join, code: bensCode }))).rejects.toThrow();
  });
});

/** The same behaviour is required of the real SQL store and the in-memory one. */
function storeSuite(name: string, make: () => Promise<InviteStore>) {
  describe(name, () => {
    let store: InviteStore;
    beforeEach(async () => {
      store = await make();
      await store.init();
    });
    it("can be set up twice", async () => {
      await store.add({ wallet: "w1", code: "c1", createdAtMs: T0 });
      await store.init();
      expect(await store.countFor("c1")).toBe(1);
    });
    it("counts each wallet once, for the invite it came with first", async () => {
      expect(await store.countFor("c1")).toBe(0);
      await store.add({ wallet: "w1", code: "c1", createdAtMs: T0 });
      await store.add({ wallet: "w1", code: "c1", createdAtMs: T0 + 1 });
      await store.add({ wallet: "w1", code: "c2", createdAtMs: T0 + 2 });
      await store.add({ wallet: "w2", code: "c1", createdAtMs: T0 + 3 });
      expect(await store.countFor("c1")).toBe(2);
      expect(await store.countFor("c2")).toBe(0);
    });
    it("counts what came in since a moment, for everyone", async () => {
      await store.add({ wallet: "w1", code: "c1", createdAtMs: T0 });
      await store.add({ wallet: "w2", code: "c2", createdAtMs: T0 + 10 });
      expect(await store.countSince(T0)).toBe(2);
      expect(await store.countSince(T0 + 1)).toBe(1);
      expect(await store.countSince(T0 + 11)).toBe(0);
    });
    it("treats what it is given as words, not as SQL", async () => {
      const odd = `x'); DROP TABLE "InviteJoin"; --`;
      await store.add({ wallet: odd, code: odd, createdAtMs: T0 });
      expect(await store.countFor(odd)).toBe(1);
      expect(await store.countFor("' OR 1=1 --")).toBe(0);
    });
  });
}

storeSuite("invite store in memory", async () => createMemoryInviteStore());

let db: PGlite;
storeSuite("invite store on real Postgres (PGlite)", async () => {
  db ??= new PGlite();
  await db.query(`DROP TABLE IF EXISTS "InviteJoin"`);
  const query: SqlQuery = async (text, params) => (await db.query(text, params)).rows as Record<string, unknown>[];
  return createSqlInviteStore(query);
});

describe("counting who joined", () => {
  let now: number;
  let store: InviteStore;
  let kept: { wallet: string; code: string; createdAtMs: number }[];
  let service: InviteService;
  const verifyOwner = async (owner: string, bytes: Uint8Array, signature: string) => (await verifyPersonalMessageSignature(bytes, signature, { address: owner })).toSuiAddress() === owner;

  beforeEach(() => {
    now = T0;
    kept = [];
    const inner = createMemoryInviteStore();
    store = { ...inner, add: async (row) => (kept.push(row), inner.add(row)) };
    service = createInviteService({ store, verifyOwner, now: () => now, dailyLimit: 3 });
  });

  const joinOf = async (who: passkey.PasskeyWallet, code: string, over: Partial<invite.InviteJoin> = {}, by = who) => {
    const message = { code, owner: who.address, timestamp: now, ...over };
    return { message, signature: await passkey.signPasskeyCheck(by, device, invite.canonicalInviteBytes(message)) };
  };
  const refused = async (work: Promise<unknown>): Promise<string> => {
    try {
      await work;
      return "taken";
    } catch (e) {
      return e instanceof InviteError ? `${e.code} ${e.status}` : `threw ${String(e)}`;
    }
  };
  const adas = () => service.joined({ key: adasKey });

  it("goes up by one for each new wallet, and only the inviter's key reads it", async () => {
    expect(await adas()).toEqual({ joined: 0, money: null });
    await service.join(await joinOf(ben, adasCode));
    expect(await adas()).toEqual({ joined: 1, money: null });
    await service.join(await joinOf(chi, adasCode));
    expect(await adas()).toEqual({ joined: 2, money: null });
    // What everyone can see in the link opens nothing.
    for (const key of [adasCode, "", "f".repeat(63), "F".repeat(64), 7, null]) expect(await refused(service.joined({ key })), String(key)).toBe("bad_request 400");
    expect(await service.joined({ key: "f".repeat(64) })).toEqual({ joined: 0, money: null });
  });

  it("counts a wallet once, whatever it sends later", async () => {
    const first = await joinOf(ben, adasCode);
    await service.join(first);
    await service.join(first);
    now += 5_000;
    await service.join(await joinOf(ben, adasCode));
    await service.join(await joinOf(ben, bensCode));
    expect(await adas()).toEqual({ joined: 1, money: null });
    expect(await service.joined({ key: await invite.inviteKey(ben) })).toEqual({ joined: 0, money: null });
  });

  it("keeps no address: only fingerprints, the code, and when", async () => {
    now = T0 + 77;
    await service.join(await joinOf(ben, adasCode, { timestamp: T0 }));
    expect(kept).toEqual([{ wallet: expect.stringMatching(/^[0-9a-f]{64}$/), code: adasCode, createdAtMs: T0 + 77 }]);
    expect(JSON.stringify(kept)).not.toContain(ben.address.slice(2));
  });

  it("takes only the new wallet's own word for it", async () => {
    // Somebody else's signature under Ben's name, a signature for another code, a changed time, nonsense.
    expect(await refused(service.join(await joinOf(ben, adasCode, {}, chi)))).toBe("bad_signature 401");
    const signed = await joinOf(ben, bensCode);
    expect(await refused(service.join({ ...signed, message: { ...signed.message, code: adasCode } }))).toBe("bad_signature 401");
    expect(await refused(service.join({ ...signed, message: { ...signed.message, timestamp: signed.message.timestamp - 1 } }))).toBe("bad_signature 401");
    expect(await refused(service.join({ ...signed, signature: "AAAA" }))).toBe("bad_signature 401");
    expect(kept).toEqual([]);
  });

  it("refuses the plain passkey check: that one names no invite", async () => {
    const signature = await passkey.signPasskeyCheck(ben, device);
    expect(await refused(service.join({ message: { code: adasCode, owner: ben.address, timestamp: now }, signature }))).toBe("bad_signature 401");
  });

  it("waits up to 30 days for a phone that was offline, and takes a phone whose clock runs ahead", async () => {
    const early = await joinOf(ben, adasCode);
    const late = await joinOf(chi, adasCode);
    now += 29 * DAY;
    await service.join(early);
    now += 2 * DAY;
    expect(await refused(service.join(late))).toBe("stale 400");
    now = T0;
    await service.join(await joinOf(chi, adasCode, { timestamp: T0 + 3 * 3600_000 }));
    expect(await adas()).toEqual({ joined: 2, money: null });
  });

  it("stops for the day when far too many come in, and says to try later", async () => {
    const more = await Promise.all([0, 1, 2].map(() => passkey.createPasskey(device)));
    for (const w of more) await service.join(await joinOf(w, adasCode));
    const waiting = await joinOf(ben, adasCode);
    expect(await refused(service.join(waiting))).toBe("too_many 429");
    now += DAY + 1;
    await service.join(waiting);
    expect(await adas()).toEqual({ joined: 4, money: null });
  });

  it("takes only so many in an hour from one caller, and goes on taking everybody else's", async () => {
    service = createInviteService({ store, verifyOwner, now: () => now, hourlyLimit: 2 });
    const [a, b, c] = await Promise.all([0, 1, 2].map(() => passkey.createPasskey(device)));
    await service.join(await joinOf(a!, bensCode), "203.0.113.7");
    // One line has 2^64 addresses of the other kind: they count as one.
    await service.join(await joinOf(b!, bensCode), "2001:db8:1:2:3:4:5:6");
    await service.join(await joinOf(c!, bensCode), "2001:db8:1:2::9");
    const waiting = await joinOf(ben, adasCode);
    expect(await refused(service.join(waiting, "2001:DB8:1:2:ffff::1"))).toBe("too_many 429");
    await service.join(await joinOf(chi, adasCode), "203.0.113.7");
    expect(await refused(service.join(waiting, "203.0.113.7"))).toBe("too_many 429");
    expect(kept.map((k) => k.code)).toEqual([bensCode, bensCode, bensCode, adasCode]);
    now += 3600_000;
    await service.join(waiting, "203.0.113.7");
    expect(await adas()).toEqual({ joined: 2, money: null });
  });
  it("takes no place on that line for a join it has already, however often it is sent again", async () => {
    service = createInviteService({ store, verifyOwner, now: () => now, hourlyLimit: 2, dailyLimit: 2 });
    const again = await joinOf(ben, adasCode);
    for (let i = 0; i < 5; i++) await service.join(again, "203.0.113.7");
    await service.join(await joinOf(chi, adasCode), "203.0.113.7");
    // both places are taken now, and what was counted before is still answered as counted
    expect(await refused(service.join(await joinOf(await passkey.createPasskey(device), adasCode), "203.0.113.8"))).toBe("too_many 429");
    expect(await service.join(again, "203.0.113.7")).toEqual({ ok: true });
    expect(await adas()).toEqual({ joined: 2, money: null });
  });
  it("tells one line on the network from another", () => {
    const same = ["2001:db8:1:2:3:4:5:6", "2001:DB8:1:2::", "2001:db8:1:2::9"].map(lineOf);
    expect(new Set(same)).toEqual(new Set(["2001:db8:1:2"]));
    expect(lineOf("2001:db8:1:3::9")).toBe("2001:db8:1:3");
    expect(lineOf("2001:db8::9")).toBe("2001:db8:0:0");
    expect(lineOf("::1")).toBe("0:0:0:0");
    expect([lineOf("203.0.113.7"), lineOf("::ffff:203.0.113.7")]).toEqual(["203.0.113.7", "::ffff:203.0.113.7"]);
  });

  it("refuses what isn't a join", async () => {
    const good = await joinOf(ben, adasCode);
    const bad: unknown[] = [null, "x", {}, { ...good, signature: "" }, { ...good, message: { ...good.message, code: "short" } }, { ...good, message: { ...good.message, owner: "ben" } }, { ...good, message: { ...good.message, timestamp: "now" } }, { ...good, signature: "A".repeat(5000) }];
    for (const body of bad) expect(await refused(service.join(body)), JSON.stringify(body)?.slice(0, 60)).toBe("bad_request 400");
  });
});

describe("what an invite earned", () => {
  const none = { earned: 0n, ready: 0n, coming: 0n };
  let collected: { code: string; to: string }[];
  /** Ada's invite has 3 cents ready. Nobody else's has anything. */
  const withMoney = (over: Partial<Earnings> = {}) => {
    collected = [];
    const earnings: Earnings = {
      of: async (code) => (code === adasCode ? { earned: 50_000n, ready: 30_000n, coming: 0n } : none),
      collect: async (code, to) => {
        collected.push({ code, to });
        return code === adasCode ? { earned: 50_000n, ready: 0n, coming: 10_000n, paid: 20_000n } : { ...none, paid: 0n };
      },
      seeThrough: async () => {},
      ...over,
    };
    return createInviteService({ store: createMemoryInviteStore(), verifyOwner: async () => false, earnings });
  };
  const refused = async (work: Promise<unknown>): Promise<string> => work.then(() => "taken", (e: unknown) => (e instanceof InviteError ? `${e.code} ${e.status}` : `threw ${String(e)}`));
  const idOf = ({ address, credentialId }: passkey.PasskeyWallet) => ({ address, credentialId });

  it("is read with the inviter's key, and reads the same on the other side of the wire", async () => {
    const answer = await withMoney().joined({ key: adasKey });
    expect(answer).toEqual({ joined: 0, money: { earned: "50000", ready: "30000", coming: "0" } });
    expect(invite.InviteMoneySchema.parse(JSON.parse(JSON.stringify(answer.money)))).toEqual({ earned: 50_000n, ready: 30_000n, coming: 0n });
    for (const money of [{ earned: "-1", ready: "0", coming: "0" }, { earned: "1.5", ready: "0", coming: "0" }, { earned: 1, ready: "0", coming: "0" }, {}]) expect(invite.InviteMoneySchema.safeParse(money).success, JSON.stringify(money)).toBe(false);
  });

  it("is paid to the wallet the invite was made from, and to no other", async () => {
    const service = withMoney();
    expect(await service.collect(idOf(ada))).toEqual({ paid: "20000", money: { earned: "50000", ready: "0", coming: "10000" } });
    expect(collected).toEqual([{ code: adasCode, to: ada.address }]);
    // Any other wallet leads to an invite of its own, with Ada's passkey id or without it.
    collected = [];
    await service.collect(idOf(ben));
    await service.collect({ address: ben.address, credentialId: ada.credentialId });
    await service.collect({ address: ada.address, credentialId: ben.credentialId });
    expect(collected.map((c) => c.to)).toEqual([ben.address, ben.address, ada.address]);
    expect(collected.map((c) => c.code)).not.toContain(adasCode);
  });

  it("goes to the whole address, however it was written", async () => {
    const service = withMoney();
    await service.collect({ ...idOf(ada), address: `0x${ada.address.slice(2).toUpperCase()}` });
    expect(collected).toEqual([{ code: adasCode, to: ada.address }]);
  });

  it("waits while payouts are off, and isn't spoken of while all of it is switched off", async () => {
    expect(await refused(withMoney({ collect: async () => null }).collect(idOf(ada)))).toBe("closed 503");
    const plain = createInviteService({ store: createMemoryInviteStore(), verifyOwner: async () => false });
    expect(await plain.joined({ key: adasKey })).toEqual({ joined: 0, money: null });
    expect(await refused(plain.collect(idOf(ada)))).toBe("closed 503");
    await expect(plain.seeThrough()).resolves.toBeUndefined();
  });

  it("isn't paid to what is no wallet", async () => {
    const service = withMoney();
    for (const body of [null, "x", {}, { address: ada.address }, { address: "0xabc", credentialId: "AAEC" }, { ...idOf(ada), credentialId: "" }, { ...idOf(ada), credentialId: "A".repeat(3000) }, { ...idOf(ada), address: "ada.sui" }]) {
      expect(await refused(service.collect(body)), JSON.stringify(body)?.slice(0, 60)).toBe("bad_request 400");
    }
    expect(collected).toEqual([]);
  });
});

describe("whether somebody earns on a wallet's swaps", () => {
  const off = { of: async () => ({ earned: 0n, ready: 0n, coming: 0n }), collect: async () => null, seeThrough: async () => {} } satisfies Earnings;
  let now: number;
  let store: InviteStore;
  let service: InviteService;
  beforeEach(async () => {
    now = T0;
    store = createMemoryInviteStore();
    await store.add({ wallet: await invite.joinedWallet(ben.address), code: adasCode, createdAtMs: T0 });
    service = createInviteService({ store, verifyOwner: async () => false, now: () => now, earnings: off });
  });

  it("is yes for a wallet an invite brought, and no for everybody else, who then pay nothing", async () => {
    expect(await service.brought({ address: ben.address })).toEqual({ brought: true });
    expect(await service.brought({ address: `0x${ben.address.slice(2).toUpperCase()}` })).toEqual({ brought: true });
    expect(await service.brought({ address: chi.address })).toEqual({ brought: false });
    // whoever invites pays nothing for it either
    expect(await service.brought({ address: ada.address })).toEqual({ brought: false });
  });
  it("lasts six months from the day they joined", async () => {
    now = T0 + invite.EARNS_FOR_MS - 1;
    expect(await service.brought({ address: ben.address })).toEqual({ brought: true });
    now = T0 + invite.EARNS_FOR_MS;
    expect(await service.brought({ address: ben.address })).toEqual({ brought: false });
    // no six months in a row are longer than this
    for (let month = 0; month < 12; month++) expect((Date.UTC(2027, month + 6, 1) - Date.UTC(2027, month, 1)) / DAY).toBeLessThanOrEqual(invite.EARNS_FOR_MS / DAY);
  });
  it("is no while all of it is switched off", async () => {
    const plain = createInviteService({ store, verifyOwner: async () => false, now: () => now });
    expect(await plain.brought({ address: ben.address })).toEqual({ brought: false });
  });
  it("is only answered for a wallet", async () => {
    for (const body of [null, "x", {}, { address: "0xabc" }, { address: "ben.sui" }, { address: [ben.address] }]) {
      expect(await service.brought(body).then(() => "answered", (e: unknown) => (e instanceof InviteError ? `${e.code} ${e.status}` : String(e))), JSON.stringify(body)).toBe("bad_request 400");
    }
  });
  it("is waited for, but only until a try fails or it has taken too long: then a swap goes on, and pays no inviter", () => {
    const so = invite.broughtSoFar;
    expect(so({ answer: undefined, failed: false, late: false })).toBeUndefined();
    expect(so({ answer: undefined, failed: true, late: false })).toBe(false);
    expect(so({ answer: undefined, failed: false, late: true })).toBe(false);
    // an answer is an answer, however long it took, and one that came before stands when a later look fails
    for (const [failed, late] of [[false, false], [true, false], [false, true], [true, true]] as const) {
      expect(so({ answer: true, failed, late })).toBe(true);
      expect(so({ answer: false, failed, late })).toBe(false);
    }
  });
});
