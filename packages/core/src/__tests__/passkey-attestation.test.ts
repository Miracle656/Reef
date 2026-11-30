import { beforeAll, describe, expect, it } from "vitest";
import { passkey } from "../index";

/** A tiny CBOR writer, only for building attestations to read back. */
const head = (major: number, n: number) => (n < 24 ? [(major << 5) | n] : n < 256 ? [(major << 5) | 24, n] : [(major << 5) | 25, n >> 8, n & 255]);
const bstr = (b: Uint8Array) => [...head(2, b.length), ...b];
const tstr = (s: string) => [...head(3, s.length), ...new TextEncoder().encode(s)];
const int = (n: number) => (n >= 0 ? head(0, n) : head(1, -1 - n));

function attestation(opts: { x: Uint8Array; y: Uint8Array; alg?: number; flags?: number; idLength?: number }) {
  const id = new Uint8Array(opts.idLength ?? 20).fill(7);
  const cose = [...head(5, 5), ...int(1), ...int(2), ...int(3), ...int(opts.alg ?? -7), ...int(-1), ...int(1), ...int(-2), ...bstr(opts.x), ...int(-3), ...bstr(opts.y)];
  const authData = new Uint8Array([...new Uint8Array(32).fill(1), opts.flags ?? 0x45, 0, 0, 0, 0, ...new Uint8Array(16), id.length >> 8, id.length & 255, ...id, ...cose]);
  return new Uint8Array([...head(5, 3), ...tstr("fmt"), ...tstr("none"), ...tstr("attStmt"), ...head(5, 0), ...tstr("authData"), ...bstr(authData)]);
}

describe("a phone passkey's public key, read from its attestation", () => {
  let point = new Uint8Array(); // 0x04 || x || y
  let browserSpki = new Uint8Array();
  let x = new Uint8Array();
  let y = new Uint8Array();
  beforeAll(async () => {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    point = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    // exactly what `getPublicKey()` gives in a browser
    browserSpki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
    x = point.slice(1, 33);
    y = point.slice(33, 65);
  });

  it("comes out as the same key a browser would hand over", () => {
    const spki = passkey.publicKeyFromAttestation(attestation({ x, y }));
    expect(Array.from(spki)).toEqual(Array.from(browserSpki));
  });

  it("works whatever the credential id's length (the key sits after it)", () => {
    for (const idLength of [16, 32, 64, 300]) {
      expect(Array.from(passkey.publicKeyFromAttestation(attestation({ x, y, idLength })).slice(26)), String(idLength)).toEqual(Array.from(point));
    }
  });

  it("reads past what other password managers add: a signed statement, a certificate chain, true/false, a tag, a float", () => {
    const plain = attestation({ x, y });
    // the authenticator data is the last entry of the plain attestation: reuse its bytes
    const authEntry = plain.slice(plain.length - (plain.length - (1 + 4 + 5 + 8 + 1)));
    const stmt = [
      ...head(5, 5),
      ...tstr("alg"), ...int(-7),
      ...tstr("sig"), ...bstr(new Uint8Array(71).fill(9)),
      ...tstr("x5c"), ...head(4, 2), ...bstr(new Uint8Array(400).fill(3)), ...bstr(new Uint8Array(300).fill(4)),
      ...tstr("ok"), 0xf5, // true
      ...tstr("when"), 0xc1, 0xfb, 0, 0, 0, 0, 0, 0, 0, 0, // tag 1 around an 8-byte float
    ];
    const packed = new Uint8Array([...head(5, 3), ...tstr("fmt"), ...tstr("packed"), ...tstr("attStmt"), ...stmt, ...authEntry]);
    expect(Array.from(passkey.publicKeyFromAttestation(packed))).toEqual(Array.from(browserSpki));
  });

  it("reads the key from the authenticator data alone, and knows a ready-made key when it sees one", () => {
    const plain = attestation({ x, y });
    // authData: everything after the "authData" label and its 2-byte-length header (0x58 n or 0x59 n n)
    const at = plain.length - (37 + 16 + 2 + 20 + 77);
    expect(Array.from(passkey.publicKeyFromAuthenticatorData(plain.slice(at)))).toEqual(Array.from(browserSpki));
    expect(passkey.isP256Spki(browserSpki)).toBe(true);
    expect(passkey.isP256Spki(browserSpki.slice(1))).toBe(false);
    expect(passkey.isP256Spki(new Uint8Array(91))).toBe(false);
  });

  it("refuses a key that isn't P-256, an attestation with no credential, and junk", () => {
    expect(() => passkey.publicKeyFromAttestation(attestation({ x, y, alg: -8 }))).toThrow(/isn't a P-256 key/);
    expect(() => passkey.publicKeyFromAttestation(attestation({ x, y, flags: 0x05 }))).toThrow(/no new credential/);
    expect(() => passkey.publicKeyFromAttestation(attestation({ x: x.slice(0, 31), y }))).toThrow(/isn't a P-256 key/);
    expect(() => passkey.publicKeyFromAttestation(new Uint8Array([0xa0]))).toThrow(/no authenticator data/);
    expect(() => passkey.publicKeyFromAttestation(new Uint8Array([]))).toThrow(/ran out of bytes/);
  });
});
