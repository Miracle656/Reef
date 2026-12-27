/**
 * DEVELOPMENT ONLY. Stands in for `react-native-passkey` on an emulator that has
 * no Google account or screen lock, where a real passkey can't be made: P-256
 * keys kept in the app's own storage, which answer the way a phone does.
 * Everything else is the app's real code, the check against a Sui node included.
 *
 * metro.config.js puts it in place of the library only when the bundler was
 * started with REEF_SOFT_PASSKEY=1 and is making a development bundle. A build
 * people install never carries it. Never use it for a wallet with real money.
 */
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { p256 } from "@noble/curves/nist.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { fromBase64, toBase64 } from "@mysten/sui/utils";
import type { PasskeyCreateRequest, PasskeyCreateResult, PasskeyGetRequest, PasskeyGetResult } from "react-native-passkey/lib/typescript/PasskeyTypes";

const KEY = "reef.dev.soft-passkeys";
/** How long the "person" takes at the prompt, so what a screen shows meanwhile can be seen. */
const PAUSE_MS = 500;
/** What comes before a P-256 public key in the form a browser hands it over in (SPKI). */
const SPKI = Uint8Array.from([0x30, 0x59, 0x30, 0x13, 6, 7, 0x2a, 0x86, 0x48, 0xce, 0x3d, 2, 1, 6, 8, 0x2a, 0x86, 0x48, 0xce, 0x3d, 3, 1, 7, 3, 0x42, 0]);

interface Kept {
  id: string;
  secret: string;
  rpId: string;
}

const toUrl = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const load = async (): Promise<Kept[]> => JSON.parse((await SecureStore.getItemAsync(KEY)) ?? "[]") as Kept[];
const prompt = () => new Promise((done) => setTimeout(done, PAUSE_MS));
const refuse = (error: string, message: string) => Object.assign(new Error(message), { error });

export class Passkey {
  static isSupported(): boolean {
    return true;
  }

  static async create(request: PasskeyCreateRequest): Promise<PasskeyCreateResult> {
    await prompt();
    const secret = p256.utils.randomSecretKey(Crypto.getRandomBytes(48));
    const id = toUrl(Crypto.getRandomBytes(16));
    // The newest few: the store holds two kilobytes.
    await SecureStore.setItemAsync(KEY, JSON.stringify([{ id, secret: toBase64(secret), rpId: request.rp.id }, ...(await load())].slice(0, 8)));
    return { id, rawId: id, response: { clientDataJSON: "", attestationObject: "", publicKey: toUrl(Uint8Array.from([...SPKI, ...p256.getPublicKey(secret, false)])) } };
  }

  static async get(request: PasskeyGetRequest): Promise<PasskeyGetResult> {
    await prompt();
    const asked = request.allowCredentials?.map((c) => c.id);
    const mine = (await load()).filter((k) => k.rpId === request.rpId);
    const kept = asked?.length ? mine.find((k) => asked.includes(k.id)) : mine[0];
    if (!kept) throw refuse("NoCredentials", "No passkey for this address on this phone");
    const secret = fromBase64(kept.secret);
    const utf8 = new TextEncoder();
    // flags 0x05: somebody was there, and it was them. Then a counter.
    const authenticatorData = Uint8Array.from([...sha256(utf8.encode(request.rpId)), 5, 0, 0, 0, 1]);
    const clientDataJSON = utf8.encode(JSON.stringify({ type: "webauthn.get", challenge: request.challenge, origin: `android:apk-key-hash:${request.rpId}`, crossOrigin: false }));
    const signed = p256.sign(Uint8Array.from([...authenticatorData, ...sha256(clientDataJSON)]), secret);
    const input = request.extensions?.prf?.eval?.first as Uint8Array | undefined;
    return {
      id: kept.id,
      rawId: kept.id,
      response: { authenticatorData: toUrl(authenticatorData), clientDataJSON: toUrl(clientDataJSON), signature: toUrl(p256.Signature.fromBytes(signed).toBytes("der")) },
      ...(input ? { clientExtensionResults: { prf: { results: { first: toUrl(hmac(sha256, secret, Uint8Array.from(input))) } } } } : {}),
    };
  }
}
