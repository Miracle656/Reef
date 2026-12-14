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
      // Ask for the passkey to be able to give a secret later (`prf`): what the wallet's quantum-safe
      // key is made from (`passkey.signTransactionForWallet` in @umbra/core). Some passkey stores only
      // give it when it was asked for at creation. A store that doesn't know the extension ignores it.
      extensions: { prf: {} },
    });
    return { rawId: buffer(fromUrl(made.rawId || made.id)), response: { getPublicKey: () => buffer(newKey(made.response)) } } as unknown as Created;
  }

  /** Whether a prompt also asks the passkey for its secret. Not here; {@link QuantumPhonePasskeyProvider} does. */
  protected wantsSecret(): boolean {
    return false;
  }
  /** Called with the secret a prompt gave (base64, either alphabet), or null. */
  protected answered(_secret: string | null): void {}

  async get(challenge: Uint8Array, credentialId?: Uint8Array): Promise<Asserted> {
    const got = await Passkey.get({
      rpId: PASSKEY_RP_ID,
      challenge: toUrl(challenge),
      userVerification: "required",
      timeout: PROMPT_TIMEOUT_MS,
      ...(credentialId ? { allowCredentials: [{ type: "public-key" as const, id: toUrl(credentialId) }] } : {}),
      // The bytes themselves: the module turns them into what each system wants.
      ...(this.wantsSecret() ? { extensions: { prf: { eval: { first: passkey.QUANTUM_KEY_INPUT } } } } : {}),
    });
    const first = (got.clientExtensionResults?.prf?.results as { first?: unknown } | undefined)?.first;
    this.answered(typeof first === "string" && first ? first : null);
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

/**
 * The same passkey, also asked for its secret (the WebAuthn `prf` extension):
 * what the wallet's quantum-safe key is made from. Used only for a wallet whose
 * list of keys is switched on, and for the check that asks whether a passkey
 * can do it. Android hands the secret back in the URL alphabet and iOS in the
 * plain one; both read the same.
 */
export class QuantumPhonePasskeyProvider extends PhonePasskeyProvider implements passkey.QuantumPasskeyProvider {
  #secret: Uint8Array | null = null;

  protected override wantsSecret(): boolean {
    return true;
  }
  protected override answered(secret: string | null): void {
    try {
      this.#secret = secret ? fromUrl(secret) : null;
    } catch {
      this.#secret = null;
    }
  }
  takeSecret(): Uint8Array | null {
    const secret = this.#secret;
    this.#secret = null;
    return secret;
  }
}

/**
 * The new passkey's public key. A browser hands it over; a phone's password
 * manager gives it one of three ways depending on whose it is (Google's, Samsung
 * Pass, a third party's): ready-made, inside the attestation, or in the
 * authenticator data alone. Each is tried, and the first that reads is used.
 */
function newKey(response: { publicKey?: string; attestationObject?: string; authenticatorData?: string }): Uint8Array {
  const why: string[] = [];
  const tries: [string, () => Uint8Array | null][] = [
    ["key", () => (response.publicKey ? fromUrl(response.publicKey) : null)],
    ["attestation", () => (response.attestationObject ? passkey.publicKeyFromAttestation(fromUrl(response.attestationObject)) : null)],
    ["authenticator data", () => (response.authenticatorData ? passkey.publicKeyFromAuthenticatorData(fromUrl(response.authenticatorData)) : null)],
  ];
  for (const [name, read] of tries) {
    try {
      const spki = read();
      if (spki && passkey.isP256Spki(spki)) return spki;
      why.push(spki ? `${name}: not a P-256 key` : `${name}: none`);
    } catch (e) {
      why.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new passkey.PasskeyError("failed", `A passkey was made, but its key couldn't be read, so no wallet was set up (${why.join("; ").slice(0, 160)}). You can delete that passkey in your password manager.`);
}

/** What the passkey is listed as in the phone's password manager. */
export function walletPasskeyProvider(): PhonePasskeyProvider {
  const day = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return new PhonePasskeyProvider(`ReeF wallet (${day})`);
}

export function quantumPasskeyProvider(): QuantumPhonePasskeyProvider {
  return new QuantumPhonePasskeyProvider("ReeF wallet");
}

/** Turn what a passkey prompt can throw into a sentence for the screen. */
export function passkeyMessage(e: unknown, step: passkey.PasskeyStep): string {
  const said = (e as { message?: unknown } | null)?.message;
  const raw = typeof said === "string" ? said : e instanceof Error ? e.message : String(e);
  const code = (e as { error?: string } | null)?.error ?? "";
  if (/cancel/i.test(code) || /cancel/i.test(raw)) return "You closed the passkey prompt. Nothing was changed.";
  if (/NotConfigured|not associated|assetlinks|associated domain|RP ID|rpId/i.test(`${code} ${raw}`)) {
    return "This build of the app isn't linked to intodreef.xyz yet, so the phone won't let it use ReeF passkeys.";
  }
  if (/NoCredentials|no credentials|no passkey/i.test(`${code} ${raw}`)) return "No ReeF passkey was found on this phone. If you made your wallet elsewhere, check that its passkey has synced here.";
  if (/NoCreateOption/i.test(code)) return "Nothing on this phone can save a passkey yet. Sign in to a Google account on the phone, turn on Google Password Manager, then try again.";
  if (/CredentialAlreadyExists/i.test(code)) return "This phone already has that passkey. Use \"I already have a wallet\".";
  if (/TimedOut/i.test(code)) return "The passkey prompt timed out. Try again.";
  if (/Interrupted/i.test(code)) return "The passkey prompt was interrupted. Try again.";
  // The passkey module is native code: Expo Go doesn't carry it.
  if (/linked|native module|null is not an object/i.test(raw)) return "Passkeys need the installed ReeF app. They don't work inside Expo Go.";
  if (/NotSupported/i.test(code)) return "This phone doesn't support passkeys.";
  const described = passkey.describePasskeyError(e, step);
  if (e instanceof passkey.PasskeyError || described.code !== "failed") return described.message;
  // Nothing above knows this one: say what the phone said, so it can be told apart and fixed.
  const detail = [code, raw === "[object Object]" ? "" : raw].filter(Boolean).join(": ").slice(0, 150);
  return detail ? `${described.message.replace(/ Try again\.$/, "")} The phone said: ${detail}` : described.message;
}
