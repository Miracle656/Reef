import { beforeAll, describe, expect, it } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, importJWK, SignJWT, type CryptoKey } from "jose";
import { createGoogleEmailCheck } from "../onramp/google";
import { EMAIL_PROOF_NONCE, emailProofNonce, isGooglesMailbox, readUnproven } from "../onramp/index";
import { createMockEmailCheck } from "../onramp/mock-linq";

const OWNER = `0x${"a".repeat(64)}`;
const OTHER = `0x${"b".repeat(64)}`;
const SALT = "salt-salt-salt-salt-1234";
const CLIENT = "reef.apps.googleusercontent.com";
const NOW = 1_800_000_000_000;
const seconds = (ms: number) => Math.floor(ms / 1000);

let ours: { publicKey: CryptoKey; privateKey: CryptoKey };
let theirs: { publicKey: CryptoKey; privateKey: CryptoKey };
let keys: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  ours = await generateKeyPair("RS256", { extractable: true });
  theirs = await generateKeyPair("RS256", { extractable: true });
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(ours.publicKey)), kid: "google-1", alg: "RS256", use: "sig" }] });
});

interface Claims {
  iss?: string;
  aud?: string;
  email?: string;
  email_verified?: boolean | string;
  hd?: string;
  nonce?: string;
}
async function token(claims: Claims = {}, opts: { issuedMs?: number; lastsMs?: number; signer?: CryptoKey; kid?: string } = {}): Promise<string> {
  const issued = opts.issuedMs ?? NOW - 20_000;
  const { iss = "https://accounts.google.com", aud = CLIENT, ...rest } = claims;
  return new SignJWT({ email: "ada.obi@gmail.com", email_verified: true, nonce: await emailProofNonce(OWNER, SALT), sub: "1", ...rest })
    .setProtectedHeader({ alg: "RS256", kid: opts.kid ?? "google-1", typ: "JWT" })
    .setIssuer(iss)
    .setAudience(aud)
    .setIssuedAt(seconds(issued))
    .setExpirationTime(seconds(issued + (opts.lastsMs ?? 3_600_000)))
    .sign(opts.signer ?? ours.privateKey);
}
/** What a rehearsal's page carries: written like Google's, and signed by nobody. */
const unsigned = (claims: unknown) => [{ alg: "none", typ: "JWT" }, claims].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".") + ".";
const check = (t: string, owner = OWNER, salt = SALT) => createGoogleEmailCheck({ clientId: CLIENT, keys, now: () => NOW })(owner, { token: t, salt });
const AGAIN = { ok: false, why: "again" };

describe("Google's word on whose email it is", () => {
  it("reads the email out of an answer Google signed for this wallet", async () => {
    expect(await check(await token())).toEqual({ ok: true, email: "ada.obi@gmail.com" });
    expect(await check(await token({ iss: "accounts.google.com" }))).toMatchObject({ ok: true });
    // the documentation shows it as text
    expect(await check(await token({ email_verified: "true" }))).toMatchObject({ ok: true });
  });

  it("takes an email at somebody's own domain only when Google runs it", async () => {
    expect(await check(await token({ email: "ada@work.ng", hd: "work.ng" }))).toEqual({ ok: true, email: "ada@work.ng" });
    // An address from elsewhere was theirs when the Google account was made. It may be somebody else's by now.
    expect(await check(await token({ email: "ada@yahoo.com" }))).toEqual({ ok: false, why: "not-google" });
    expect(await check(await token({ email: "ada@gmail.com.evil.ng" }))).toEqual({ ok: false, why: "not-google" });
    expect(await check(await token({ email: "ada@notgmail.com" }))).toEqual({ ok: false, why: "not-google" });
  });

  it("is no use to another wallet, nor with another salt", async () => {
    const t = await token();
    expect(await check(t, OTHER)).toEqual(AGAIN);
    expect(await check(t, OWNER, "another-salt-entirely-99")).toEqual(AGAIN);
    expect(await check(await token({ nonce: "anything" }))).toEqual(AGAIN);
    expect(await check(await token({ nonce: undefined }))).toEqual(AGAIN);
  });

  it("refuses an answer meant for another app, from another issuer, or about an email nobody confirmed", async () => {
    expect(await check(await token({ aud: "somebody-else.apps.googleusercontent.com" }))).toEqual(AGAIN);
    expect(await check(await token({ iss: "https://accounts.evil.com" }))).toEqual(AGAIN);
    expect(await check(await token({ email_verified: false }))).toEqual(AGAIN);
    expect(await check(await token({ email_verified: undefined }))).toEqual(AGAIN);
    expect(await check(await token({ email: undefined }))).toEqual(AGAIN);
  });

  it("refuses one signed by anybody else, changed on the way, or not signed at all", async () => {
    expect(await check(await token({}, { signer: theirs.privateKey }))).toEqual(AGAIN);
    expect(await check(await token({}, { kid: "unknown" }))).toEqual(AGAIN);
    const [head, body, sig] = (await token()).split(".");
    const changed = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, "base64url").toString()), email: "victim@gmail.com" })).toString("base64url");
    expect(await check(`${head}.${changed}.${sig}`)).toEqual(AGAIN);
    const none = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    expect(await check(`${none}.${body}.`)).toEqual(AGAIN);
    for (const junk of ["", "x", "a.b.c", "..", "{}"]) expect(await check(junk)).toEqual(AGAIN);
  });

  it("refuses one signed with the public key as if it were a shared secret", async () => {
    const { n } = await exportJWK(ours.publicKey);
    const forged = await new SignJWT({ email: "ada.obi@gmail.com", email_verified: true, nonce: await emailProofNonce(OWNER, SALT) })
      .setProtectedHeader({ alg: "HS256", kid: "google-1" })
      .setIssuer("https://accounts.google.com")
      .setAudience(CLIENT)
      .setIssuedAt(seconds(NOW))
      .setExpirationTime(seconds(NOW + 60_000))
      .sign(new TextEncoder().encode(n!));
    expect(await check(forged)).toEqual(AGAIN);
  });

  it("takes the one kind of signature Google uses, even from the right key", async () => {
    // a key set that doesn't say what its key is for, so that nothing but our own rule can refuse this
    const loose = createLocalJWKSet({ keys: [{ ...(await exportJWK(ours.publicKey)), kid: "google-1" }] });
    const sign = async (alg: string) =>
      new SignJWT({ email: "ada.obi@gmail.com", email_verified: true, nonce: await emailProofNonce(OWNER, SALT) })
        .setProtectedHeader({ alg, kid: "google-1" })
        .setIssuer("https://accounts.google.com")
        .setAudience(CLIENT)
        .setIssuedAt(seconds(NOW))
        .setExpirationTime(seconds(NOW + 60_000))
        .sign(await importJWK(await exportJWK(ours.privateKey), alg));
    const read = createGoogleEmailCheck({ clientId: CLIENT, keys: loose, now: () => NOW });
    expect(await read(OWNER, { token: await sign("RS256"), salt: SALT })).toMatchObject({ ok: true });
    expect(await read(OWNER, { token: await sign("RS512"), salt: SALT })).toEqual(AGAIN);
  });

  it("is good for ten minutes, though Google's own limit is an hour", async () => {
    expect(await check(await token({}, { issuedMs: NOW - 9 * 60_000 }))).toMatchObject({ ok: true });
    expect(await check(await token({}, { issuedMs: NOW - 12 * 60_000 }))).toEqual(AGAIN);
    expect(await check(await token({}, { issuedMs: NOW - 2 * 3_600_000 }))).toEqual(AGAIN);
    // a clock a little ahead of ours is fine, one far ahead isn't
    expect(await check(await token({}, { issuedMs: NOW + 20_000 }))).toMatchObject({ ok: true });
    expect(await check(await token({}, { issuedMs: NOW + 10 * 60_000 }))).toEqual(AGAIN);
  });

  it("doesn't call an honest answer false when it's Google's keys that can't be reached", async () => {
    const down = createGoogleEmailCheck({ clientId: CLIENT, now: () => NOW, keys: async () => Promise.reject(new TypeError("fetch failed")) });
    await expect(down(OWNER, { token: await token(), salt: SALT })).rejects.toThrow("fetch failed");
  });
});

describe("the nonce", () => {
  it("names itself, is the same for the same wallet and salt, and gives the wallet away to nobody", async () => {
    const a = await emailProofNonce(OWNER, SALT);
    expect(a).toBe(await emailProofNonce(OWNER, SALT));
    expect(a.startsWith(EMAIL_PROOF_NONCE)).toBe(true);
    expect(a).toMatch(/^reef-add\.[0-9a-f]{64}$/);
    expect(a).not.toContain(OWNER.slice(2, 20));
    expect(new Set([a, await emailProofNonce(OTHER, SALT), await emailProofNonce(OWNER, `${SALT}x`)]).size).toBe(3);
  });
});

describe("reading an answer without checking it", () => {
  it("says what is written in it, signed or not", async () => {
    expect(readUnproven(await token())).toEqual({ email: "ada.obi@gmail.com", nonce: await emailProofNonce(OWNER, SALT), hd: null });
    expect(readUnproven(unsigned({ email: "ọlá@gmail.com", hd: "work.ng" }))).toEqual({ email: "ọlá@gmail.com", nonce: null, hd: "work.ng" });
  });

  it("is never thrown by junk", () => {
    for (const junk of ["", "x", "a.b.c", "..", "a.%%%.c", unsigned(null), unsigned([1]), unsigned({ email: 7, nonce: {}, hd: true })]) expect(readUnproven(junk)).toEqual({ email: null, nonce: null, hd: null });
  });

  it("is enough for a page to tell which mailboxes Google can speak for, as the server will", () => {
    for (const [email, hd] of [["ada@gmail.com", null], ["Ada@GoogleMail.com", null], ["ada@work.ng", "work.ng"]] as const) expect(isGooglesMailbox(email, hd)).toBe(true);
    for (const [email, hd] of [["ada@work.ng", null], ["ada@work.ng", ""], ["ada@yahoo.com", null], ["ada@notgmail.com", null], ["ada@gmail.com.evil.ng", null]] as const) expect(isGooglesMailbox(email, hd)).toBe(false);
  });
});

describe("the stand-in for rehearsals", () => {
  it("believes only an answer made for this wallet", async () => {
    const said = unsigned({ email: "known@gmail.com", nonce: await emailProofNonce(OWNER, SALT) });
    expect(await createMockEmailCheck()(OWNER, { token: said, salt: SALT })).toEqual({ ok: true, email: "known@gmail.com" });
    expect(await createMockEmailCheck()(OTHER, { token: said, salt: SALT })).toEqual(AGAIN);
    expect(await createMockEmailCheck()(OWNER, { token: "junk", salt: SALT })).toEqual(AGAIN);
    // and it can't speak for other people's mailboxes either
    const elsewhere = unsigned({ email: "known@work.ng", nonce: await emailProofNonce(OWNER, SALT) });
    expect(await createMockEmailCheck()(OWNER, { token: elsewhere, salt: SALT })).toEqual({ ok: false, why: "not-google" });
  });

  it("is never taken for Google's", async () => {
    const now = seconds(NOW);
    expect(await check(unsigned({ iss: "https://accounts.google.com", aud: CLIENT, iat: now, exp: now + 3600, email: "ada.obi@gmail.com", email_verified: true, nonce: await emailProofNonce(OWNER, SALT) }))).toEqual(AGAIN);
  });
});
