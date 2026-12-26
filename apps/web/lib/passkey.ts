"use client";

/**
 * Browser passkeys. A passkey is a secp256r1 key in the device's secure
 * hardware (Face ID, fingerprint, Windows Hello), kept by its password manager.
 * ReeF uses them two ways:
 *   - the wallet-only app: the passkey IS the account (lib/passkey-wallet.ts)
 *   - the full app: an extra recovery key for a Google account (#10), added to
 *     the account's `address_alias` set so it can sign AS the account
 */
import { PasskeyKeypair, type PasskeyProvider } from "@mysten/sui/keypairs/passkey";
import { toBase64 } from "@mysten/sui/utils";
import { passkey } from "@umbra/core";
import { NETWORK, PASSKEY_RP_ID } from "./config";
import { inAppBrowser } from "./in-app-browser";

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && typeof window.PublicKeyCredential === "function";
}

/** The web address (WebAuthn relying-party id) passkeys are bound to. */
export function passkeyRpId(): string {
  return PASSKEY_RP_ID ?? window.location.hostname;
}

/** Passkeys only work on their RP id (and its subdomains): a preview deploy or
 *  localhost can't use production passkeys and vice versa. */
export function onPasskeyHost(): boolean {
  const rp = passkeyRpId();
  const host = window.location.hostname;
  return host === rp || host.endsWith(`.${rp}`);
}

export type PasskeyBlocker =
  /** the page is inside another app's browser (Instagram, TikTok, …), where passkeys don't work */
  | "in-app"
  /** this browser has no passkeys */
  | "unsupported"
  /** real money, and nobody has said which web address wallets belong to */
  | "no-site"
  /** wallets belong to another web address than the one this page is on */
  | "wrong-site";

/** Why a passkey can't be made or used on this page, or null when it can. */
export function passkeyBlocker(): PasskeyBlocker | null {
  if (inAppBrowser()) return "in-app";
  if (!passkeysSupported()) return "unsupported";
  // A passkey is tied to its web address for good. With real money that address
  // has to be chosen on purpose (NEXT_PUBLIC_PASSKEY_RP_ID), never whatever host
  // a build happens to be served from.
  if (NETWORK === "mainnet" && !PASSKEY_RP_ID) return "no-site";
  if (!onPasskeyHost()) return "wrong-site";
  return null;
}

type Created = Awaited<ReturnType<PasskeyProvider["create"]>>;
type Asserted = Awaited<ReturnType<PasskeyProvider["get"]>>;

/** People set up a screen lock or reach for a second device mid-prompt: give them time. */
const PROMPT_TIMEOUT_MS = 120_000;
/** Nobody closes a prompt faster than this. */
const REFUSED_MS = 300;

/**
 * Run a prompt, and tell "the person closed it" from "the browser never showed
 * it": some browsers inside other apps say they have passkeys and then refuse
 * at once, with the same error.
 */
async function prompted<T>(ask: () => Promise<T>): Promise<T> {
  const asked = performance.now();
  try {
    return await ask();
  } catch (e) {
    if ((e as { name?: string } | null)?.name === "NotAllowedError" && performance.now() - asked < REFUSED_MS) {
      throw new passkey.PasskeyError("unsupported", "This browser didn't show the passkey prompt. Open ReeF in Chrome or Safari and try again.");
    }
    throw e;
  }
}

/**
 * The browser side of a ReeF passkey.
 *
 * The SDK ships a provider too, but it leaves `rpId` out when signing, so the
 * browser falls back to the page's own host and can't find a passkey that was
 * made for a parent address. This one always names the address.
 */
export class ReefPasskeyProvider implements PasskeyProvider {
  /** @param label what the password manager lists the passkey under */
  constructor(private readonly label: string) {}

  async create(): Promise<Created> {
    const credential = await prompted(() => navigator.credentials.create({
      publicKey: {
        rp: { name: "ReeF", id: passkeyRpId() },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: this.label, displayName: this.label },
        // Nothing checks a registration challenge: the account is the public key itself.
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        // ES256 (secp256r1) is the only curve Sui passkeys use.
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: {
          // No `authenticatorAttachment`: the phone or laptop itself (Face ID,
          // fingerprint) and a security key are both fine.
          residentKey: "required",
          requireResidentKey: true,
          userVerification: "required",
        },
        timeout: PROMPT_TIMEOUT_MS,
        // Ask for the passkey to be able to give a secret later (`prf`). Nothing uses it yet; it is
        // what a quantum-safe key for this wallet would be made from (`passkey.signTransactionHybrid`
        // in @umbra/core), and some passkey stores only give it when it was asked for at creation.
        // A store that doesn't know the extension ignores it.
        extensions: { prf: {} },
      },
    }));
    if (!credential) throw new Error("No passkey was made");
    return credential as Created;
  }

  /** Extra WebAuthn extensions for a prompt. None here; {@link QuantumReefPasskeyProvider} asks for the secret. */
  protected extensions(): AuthenticationExtensionsClientInputs | undefined {
    return undefined;
  }
  /** Called with every answer, before it is handed back. */
  protected answered(_credential: PublicKeyCredential): void {}

  async get(challenge: Uint8Array, credentialId?: Uint8Array): Promise<Asserted> {
    const extensions = this.extensions();
    const credential = await prompted(() => navigator.credentials.get({
      publicKey: {
        rpId: passkeyRpId(),
        challenge: challenge as BufferSource,
        userVerification: "required",
        timeout: PROMPT_TIMEOUT_MS,
        ...(credentialId ? { allowCredentials: [{ type: "public-key" as const, id: credentialId as BufferSource }] } : {}),
        ...(extensions ? { extensions } : {}),
      },
    }));
    if (!credential) throw new Error("No passkey answered");
    this.answered(credential as PublicKeyCredential);
    return credential as Asserted;
  }
}

/**
 * The same passkey, also asked for its secret (the WebAuthn `prf` extension):
 * what the wallet's quantum-safe key is made from (`passkey.signTransactionHybrid`
 * in @umbra/core). Used only for a wallet that has it switched on, and for the
 * check that asks whether a passkey can do it.
 */
export class QuantumReefPasskeyProvider extends ReefPasskeyProvider implements passkey.QuantumPasskeyProvider {
  #secret: Uint8Array | null = null;

  protected override extensions(): AuthenticationExtensionsClientInputs {
    return { prf: { eval: { first: passkey.QUANTUM_KEY_INPUT as BufferSource } } };
  }
  protected override answered(credential: PublicKeyCredential): void {
    const first = credential.getClientExtensionResults().prf?.results?.first;
    this.#secret = first ? new Uint8Array(first as ArrayBuffer) : null;
  }
  takeSecret(): Uint8Array | null {
    const secret = this.#secret;
    this.#secret = null;
    return secret;
  }
}

export interface NewPasskey {
  /** the passkey's Sui address (what gets added as an alias) */
  address: string;
  /** base64 compressed secp256r1 public key */
  publicKey: string;
  /** base64url WebAuthn credential id */
  credentialId: string;
}

const base64url = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Prompt for a new recovery passkey (Face ID / fingerprint / security key). */
export async function createRecoveryPasskey(userName: string): Promise<NewPasskey> {
  const keypair = await PasskeyKeypair.getPasskeyInstance(new ReefPasskeyProvider(userName));
  const credentialId = keypair.getCredentialId();
  return {
    address: keypair.toSuiAddress(),
    publicKey: toBase64(keypair.getPublicKey().toRawBytes()),
    credentialId: credentialId ? base64url(credentialId) : "",
  };
}

/** A short device name for the settings list ("iPhone", "Mac", …). */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Mac OS X/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  if (/Linux/.test(ua)) return "Linux";
  return "Passkey";
}
