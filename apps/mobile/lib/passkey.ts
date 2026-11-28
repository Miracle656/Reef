/**
 * Passkeys on the phone.
 *
 * The same passkeys as the web wallet: bound to the wallet's web address
 * (PASSKEY_RP_ID, intodreef.xyz), so a wallet made in the browser opens here
 * and one made here opens in the browser, as long as the phone's password
 * manager has the passkey. That only works when the web address vouches for
 * this app: it serves /.well-known/assetlinks.json (Android) and
 * /.well-known/apple-app-site-association (iOS) naming it. Without those the
 * system refuses with "not associated with the domain".
 *
 * Needs a development or release build: the passkey module is native code and
 * is not in Expo Go.
 */
import * as Crypto from "expo-crypto";
import { Passkey } from "react-native-passkey";
import { fromBase64, toBase64 } from "@mysten/sui/utils";
import { passkey } from "@umbra/core";
import { PASSKEY_RP_ID } from "./config";

const toUrl = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromUrl = (text: string) => fromBase64(text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "="));
/** A fresh ArrayBuffer holding exactly these bytes (what the SDK expects of a WebAuthn field). */
const buffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

type Created = Awaited<ReturnType<passkey.PasskeyProvider["create"]>>;
type Asserted = Awaited<ReturnType<passkey.PasskeyProvider["get"]>>;

/** People set up a screen lock mid-prompt: give them time. */
const PROMPT_TIMEOUT_MS = 120_000;

export function passkeysSupported(): boolean {
  try {
    return Passkey.isSupported();
  } catch {
    // the native module isn't in this build (Expo Go)
    return false;
  }
}

/**
 * The phone side of a ReeF passkey, shaped like the browser's so everything in
 * `@umbra/core` `passkey` (making a wallet, finding it again, signing) runs
 * unchanged.
 */
export class PhonePasskeyProvider implements passkey.PasskeyProvider {
  /** @param label what the password manager lists the passkey under */
  constructor(private readonly label: string) {}

  async create(): Promise<Created> {
    const made = await Passkey.create({
      rp: { id: PASSKEY_RP_ID, name: "ReeF" },
      user: { id: toUrl(Crypto.getRandomBytes(16)), name: this.label, displayName: this.label },
      // Nothing checks a registration challenge: the account is the public key itself.
      challenge: toUrl(Crypto.getRandomBytes(32)),
      // ES256 (secp256r1) is the only curve Sui passkeys use.
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
      timeout: PROMPT_TIMEOUT_MS,
    });
    // A browser hands the public key over; here it is read out of the attestation.
    const spki = passkey.publicKeyFromAttestation(fromUrl(made.response.attestationObject));
    return { rawId: buffer(fromUrl(made.rawId || made.id)), response: { getPublicKey: () => buffer(spki) } } as unknown as Created;
  }

  async get(challenge: Uint8Array, credentialId?: Uint8Array): Promise<Asserted> {
    const got = await Passkey.get({
      rpId: PASSKEY_RP_ID,
      challenge: toUrl(challenge),
      userVerification: "required",
      timeout: PROMPT_TIMEOUT_MS,
      ...(credentialId ? { allowCredentials: [{ type: "public-key" as const, id: toUrl(credentialId) }] } : {}),
    });
    return {
      rawId: buffer(fromUrl(got.rawId || got.id)),
      response: {
        authenticatorData: buffer(fromUrl(got.response.authenticatorData)),
        clientDataJSON: buffer(fromUrl(got.response.clientDataJSON)),
        signature: buffer(fromUrl(got.response.signature)),
      },
    } as unknown as Asserted;
  }
}

/** What the passkey is listed as in the phone's password manager. */
export function walletPasskeyProvider(): PhonePasskeyProvider {
  const day = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return new PhonePasskeyProvider(`ReeF wallet (${day})`);
}

/** Turn what a passkey prompt can throw into a sentence for the screen. */
export function passkeyMessage(e: unknown, step: passkey.PasskeyStep): string {
  const raw = e instanceof Error ? e.message : String(e);
  const code = (e as { error?: string } | null)?.error ?? "";
  if (/cancel/i.test(code) || /cancel/i.test(raw)) return "You closed the passkey prompt. Nothing was changed.";
  if (/NotConfigured|not associated|assetlinks|associated domain|RP ID|rpId/i.test(`${code} ${raw}`)) {
    return "This build of the app isn't linked to intodreef.xyz yet, so the phone won't let it use ReeF passkeys.";
  }
  if (/NoCredentials|no credentials|no passkey/i.test(`${code} ${raw}`)) return "No ReeF passkey was found on this phone. If you made your wallet elsewhere, check that its passkey has synced here.";
  // The passkey module is native code: Expo Go doesn't carry it.
  if (/linked|native module|null is not an object/i.test(raw)) return "Passkeys need the installed ReeF app. They don't work inside Expo Go.";
  if (/NotSupported/i.test(code)) return "This phone doesn't support passkeys.";
  return passkey.describePasskeyError(e, step).message;
}
