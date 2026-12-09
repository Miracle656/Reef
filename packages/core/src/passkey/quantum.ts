/**
 * A quantum-safe key that lives behind the passkey.
 *
 * A passkey signs with secp256r1, which a large quantum computer could break,
 * and it can't hold any other kind of key. But a passkey can be asked for a
 * secret while it signs (the WebAuthn `prf` extension): 32 bytes that only this
 * passkey gives, the same every time, and only after Face ID or a fingerprint.
 * Those bytes are the seed of an ML-DSA-65 key (FIPS 204, Sui's quantum-safe
 * key type). So the one prompt that signs a transaction with the passkey also
 * yields the quantum-safe key, which signs the same bytes on the device and is
 * then forgotten. Nothing new is stored and there is nothing to write down.
 *
 * The two signatures go out together as a 2-of-2 multisig ("the hybrid"). Once
 * the hybrid is listed as an address alias of the wallet, and the passkey's own
 * address is taken off the list, the wallet keeps its address and needs BOTH
 * keys: breaking secp256r1 is no longer enough, and neither is a flaw in the
 * newer ML-DSA.
 *
 * What this does not do: back the wallet up. Both keys come from the one
 * passkey, so losing it still loses the wallet.
 */
import type { PublicKey } from "@mysten/sui/cryptography";
import { MLDSA65Keypair } from "@mysten/sui/keypairs/mldsa65";
import type { PasskeyProvider } from "@mysten/sui/keypairs/passkey";
import { MultiSigPublicKey } from "@mysten/sui/multisig";
import { fromBase64 } from "@mysten/sui/utils";
import { PasskeyPublicKey } from "@mysten/sui/keypairs/passkey";
import { PasskeyError, passkeySigner, type PasskeyWallet } from "./index";

/**
 * What the passkey is asked to turn into the secret. Never change it: a
 * different input gives a different key, and a wallet already moved to its
 * hybrid would be locked out.
 */
export const QUANTUM_KEY_INPUT: Uint8Array = new TextEncoder().encode("ReeF wallet: quantum-safe signing key v1");

/**
 * A passkey provider that also asks for the secret. `get` must pass
 * `extensions: { prf: { eval: { first: QUANTUM_KEY_INPUT } } }` and keep what
 * comes back for `takeSecret`, which hands it over once and forgets it.
 */
export interface QuantumPasskeyProvider extends PasskeyProvider {
  /** the 32 bytes from the latest prompt, or null when the passkey gave none */
  takeSecret(): Uint8Array | null;
}

/** The ML-DSA-65 key the passkey's secret makes. */
export function quantumKeyFromSecret(secret: Uint8Array): MLDSA65Keypair {
  if (secret.length !== 32) throw new PasskeyError("unsupported", "This passkey didn't give a usable secret for a quantum-safe key.");
  return MLDSA65Keypair.fromSeed(secret);
}

/** The 2-of-2 of a wallet's passkey and its quantum-safe key. Its address is what goes on the wallet's alias list. */
export function hybridKey(passkey: PublicKey, quantum: PublicKey): MultiSigPublicKey {
  return MultiSigPublicKey.fromPublicKeys({
    threshold: 2,
    publicKeys: [
      { publicKey: passkey, weight: 1 },
      { publicKey: quantum, weight: 1 },
    ],
  });
}

export interface HybridSignature {
  /** the one signature string to send: both halves, in the multisig format */
  signature: string;
  /** the address that signed, i.e. what must be on the wallet's alias list */
  hybridAddress: string;
  /** the quantum-safe key's public key, base64 */
  quantumPublicKey: string;
}

const NO_SECRET =
  "This passkey can't make a quantum-safe key here. It needs a password manager and browser that support passkey secrets (PRF). Nothing was signed.";

/**
 * Sign transaction bytes with the passkey AND the quantum-safe key behind it,
 * in one prompt. Both halves are checked before anything is handed back.
 */
export async function signTransactionHybrid(wallet: PasskeyWallet, provider: QuantumPasskeyProvider, bytes: Uint8Array): Promise<HybridSignature> {
  const passkeyPublicKey = new PasskeyPublicKey(fromBase64(wallet.publicKey));
  const { signature: first } = await passkeySigner(wallet, provider).signTransaction(bytes);
  const secret = provider.takeSecret();
  if (!(await passkeyPublicKey.verifyTransaction(bytes, first).catch(() => false))) {
    throw new PasskeyError("different-passkey", "That passkey doesn't belong to this wallet. Nothing was signed.");
  }
  if (!secret) throw new PasskeyError("unsupported", NO_SECRET);
  const quantum = quantumKeyFromSecret(secret);
  secret.fill(0);
  const { signature: second } = await quantum.signTransaction(bytes);
  const hybrid = hybridKey(passkeyPublicKey, quantum.getPublicKey());
  const signature = hybrid.combinePartialSignatures([first, second]);
  if (!(await hybrid.verifyTransaction(bytes, signature).catch(() => false))) throw new Error("The combined signature didn't check out. Nothing was signed.");
  return { signature, hybridAddress: hybrid.toSuiAddress(), quantumPublicKey: quantum.getPublicKey().toBase64() };
}
