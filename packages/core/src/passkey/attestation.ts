/**
 * Reading a new passkey's public key out of its attestation.
 *
 * A browser hands the key over ready-made (`response.getPublicKey()`). A phone's
 * native passkey API gives only the raw `attestationObject`, so the key has to
 * be dug out: CBOR -> authenticator data -> the COSE key at its end. This is
 * that, and nothing else of CBOR or COSE: definite lengths, and the one key
 * type Sui passkeys use (P-256).
 */

/** Just enough CBOR to walk an attestation: ints, byte and text strings, arrays, maps. */
function cbor(bytes: Uint8Array, at: number): { value: unknown; next: number } {
  const head = bytes[at];
  if (head === undefined) throw new Error("attestation: ran out of bytes");
  const major = head >> 5;
  const info = head & 31;
  let pos = at + 1;
  let n: number;
  if (info < 24) n = info;
  else if (info === 24) n = bytes[pos++]!;
  else if (info === 25) {
    n = (bytes[pos]! << 8) | bytes[pos + 1]!;
    pos += 2;
  } else if (info === 26) {
    n = bytes[pos]! * 2 ** 24 + ((bytes[pos + 1]! << 16) | (bytes[pos + 2]! << 8) | bytes[pos + 3]!);
    pos += 4;
  } else if (info === 27) {
    // eight bytes: only ever a float here; no length in an attestation is this big
    n = 0;
    pos += 8;
  } else throw new Error("attestation: a length this reader doesn't handle");

  switch (major) {
    case 0:
      return { value: n, next: pos };
    case 1:
      return { value: -1 - n, next: pos };
    case 2:
      if (pos + n > bytes.length) throw new Error("attestation: a byte string runs past the end");
      return { value: bytes.slice(pos, pos + n), next: pos + n };
    case 3:
      if (pos + n > bytes.length) throw new Error("attestation: a text string runs past the end");
      return { value: new TextDecoder().decode(bytes.slice(pos, pos + n)), next: pos + n };
    case 4: {
      const items: unknown[] = [];
      for (let i = 0; i < n; i++) {
        const item = cbor(bytes, pos);
        items.push(item.value);
        pos = item.next;
      }
      return { value: items, next: pos };
    }
    case 5: {
      const map = new Map<unknown, unknown>();
      for (let i = 0; i < n; i++) {
        const key = cbor(bytes, pos);
        const value = cbor(bytes, key.next);
        map.set(key.value, value.value);
        pos = value.next;
      }
      return { value: map, next: pos };
    }
    case 6:
      // a tag: what it labels is what matters
      return cbor(bytes, pos);
    default:
      // true, false, null and floats: some password managers put them in the part of an
      // attestation this reader only steps over. Their bytes are already counted above.
      return { value: null, next: pos };
  }
}

/** DER header of a P-256 SubjectPublicKeyInfo; the 65-byte uncompressed point follows it. */
const SPKI_P256 = new Uint8Array([
  0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
]);

/**
 * The new passkey's public key as DER SubjectPublicKeyInfo: what a browser's
 * `getPublicKey()` returns, so the rest of the code needn't know where the
 * passkey was made. Throws if the attestation isn't a P-256 passkey's.
 */
export function publicKeyFromAttestation(attestationObject: Uint8Array): Uint8Array {
  const top = cbor(attestationObject, 0).value;
  const authData = top instanceof Map ? top.get("authData") : undefined;
  if (!(authData instanceof Uint8Array)) throw new Error("attestation: no authenticator data in it");
  return publicKeyFromAuthenticatorData(authData);
}

/** The same, from the authenticator data alone, for a platform that hands that over by itself. */
export function publicKeyFromAuthenticatorData(authData: Uint8Array): Uint8Array {
  // rpIdHash 32, flags 1, signCount 4, then (when the "attested credential" flag is set) aaguid 16, id length 2, id, key
  if (authData.length < 55 || (authData[32]! & 0x40) === 0) throw new Error("attestation: it carries no new credential");
  const idLength = (authData[53]! << 8) | authData[54]!;
  const key = cbor(authData, 55 + idLength).value;
  if (!(key instanceof Map)) throw new Error("attestation: the credential's key can't be read");
  const x = key.get(-2);
  const y = key.get(-3);
  // kty 2 = elliptic curve, alg -7 = ES256, crv 1 = P-256
  if (key.get(1) !== 2 || key.get(3) !== -7 || key.get(-1) !== 1 || !(x instanceof Uint8Array) || !(y instanceof Uint8Array) || x.length !== 32 || y.length !== 32) {
    throw new Error("attestation: this passkey isn't a P-256 key, which is the only kind Sui accepts");
  }
  const spki = new Uint8Array(SPKI_P256.length + 65);
  spki.set(SPKI_P256, 0);
  spki[SPKI_P256.length] = 0x04;
  spki.set(x, SPKI_P256.length + 1);
  spki.set(y, SPKI_P256.length + 33);
  return spki;
}

/**
 * Whether these bytes are a P-256 public key in the form a browser gives
 * (`getPublicKey()`), which some phones hand over ready-made beside the
 * attestation.
 */
export function isP256Spki(bytes: Uint8Array): boolean {
  return bytes.length === SPKI_P256.length + 65 && SPKI_P256.every((b, i) => bytes[i] === b) && bytes[SPKI_P256.length] === 0x04;
}
