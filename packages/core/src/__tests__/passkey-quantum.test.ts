import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PasskeyPublicKey } from "@mysten/sui/keypairs/passkey";
import { Transaction } from "@mysten/sui/transactions";
import { fromBase64 } from "@mysten/sui/utils";
import { verifyTransactionSignature } from "@mysten/sui/verify";
import * as passkey from "../passkey/index";
import { SoftAuthenticator } from "./helpers/soft-authenticator";

/** A software passkey that also gives a secret, the way a real one does with the `prf` extension: the same bytes for the same passkey and input. */
class SecretAuthenticator extends SoftAuthenticator implements passkey.QuantumPasskeyProvider {
  #secret: Uint8Array | null = null;
  constructor(
    private readonly prfKey: string | null,
    origin?: string,
  ) {
    super(origin);
  }
  override async get(challenge: Uint8Array, credentialId?: Uint8Array) {
    const out = await super.get(challenge, credentialId);
    this.#secret = this.prfKey === null ? null : new Uint8Array(createHmac("sha256", this.prfKey).update(passkey.QUANTUM_KEY_INPUT).digest());
    return out;
  }
  takeSecret() {
    const s = this.#secret;
    this.#secret = null;
    return s;
  }
}

const A = "0x" + "a".repeat(64);
async function someBytes(n = 1) {
  const tx = new Transaction();
  tx.setSender(A);
  tx.setGasPrice(1000);
  tx.setGasBudget(1_000_000);
  tx.setGasPayment([{ objectId: "0x" + "b".repeat(64), version: String(n), digest: "11111111111111111111111111111111" }]);
  tx.moveCall({ target: "0x2::address_alias::enable", arguments: [tx.pure.u64(n)] });
  return tx.build();
}

describe("the quantum-safe key behind a passkey", () => {
  it("is the same key every time, and a different one for another passkey", () => {
    const one = new Uint8Array(32).fill(7);
    const other = new Uint8Array(32).fill(8);
    expect(passkey.quantumKeyFromSecret(one).toSuiAddress()).toBe(passkey.quantumKeyFromSecret(one).toSuiAddress());
    expect(passkey.quantumKeyFromSecret(one).toSuiAddress()).not.toBe(passkey.quantumKeyFromSecret(other).toSuiAddress());
    expect(passkey.quantumKeyFromSecret(one).getPublicKey().toRawBytes().length).toBe(1952);
  });
  it("refuses a secret of the wrong size", () => {
    expect(() => passkey.quantumKeyFromSecret(new Uint8Array(16))).toThrow(passkey.PasskeyError);
  });
  it("never changes what the passkey is asked for", () => {
    expect(new TextDecoder().decode(passkey.QUANTUM_KEY_INPUT)).toBe("ReeF wallet: quantum-safe signing key v1");
  });

  it("signs with both keys in one prompt, as one address that stays the same", async () => {
    const provider = new SecretAuthenticator("device-secret");
    const wallet = await passkey.createPasskey(provider);
    const bytes = await someBytes(1);
    const first = await passkey.signTransactionHybrid(wallet, provider, bytes);
    const second = await passkey.signTransactionHybrid(wallet, provider, await someBytes(2));
    expect(second.hybridAddress).toBe(first.hybridAddress);
    expect(first.hybridAddress).not.toBe(wallet.address);

    const hybrid = passkey.hybridKey(new PasskeyPublicKey(fromBase64(wallet.publicKey)), passkey.quantumKeyFromSecret(new Uint8Array(createHmac("sha256", "device-secret").update(passkey.QUANTUM_KEY_INPUT).digest())).getPublicKey());
    expect(hybrid.toSuiAddress()).toBe(first.hybridAddress);
    expect((await verifyTransactionSignature(bytes, first.signature)).toSuiAddress()).toBe(first.hybridAddress);
    // The signature is for those bytes only.
    await expect(verifyTransactionSignature(await someBytes(3), first.signature)).rejects.toThrow();
    // Both halves are in it: far larger than a passkey signature alone.
    expect(fromBase64(first.signature).length).toBeGreaterThan(5000);
  });

  it("hands the secret over once", async () => {
    const provider = new SecretAuthenticator("device-secret");
    const wallet = await passkey.createPasskey(provider);
    await passkey.signTransactionHybrid(wallet, provider, await someBytes());
    expect(provider.takeSecret()).toBeNull();
  });

  it("says so plainly when the passkey gives no secret, and signs nothing", async () => {
    const provider = new SecretAuthenticator(null);
    const wallet = await passkey.createPasskey(provider);
    await expect(passkey.signTransactionHybrid(wallet, provider, await someBytes())).rejects.toMatchObject({ code: "unsupported" });
  });

  it("refuses a passkey that isn't this wallet's", async () => {
    const mine = new SecretAuthenticator("a");
    const wallet = await passkey.createPasskey(mine);
    const theirs = new SecretAuthenticator("b");
    await passkey.createPasskey(theirs);
    const impostor = { create: () => theirs.create(), get: (c: Uint8Array) => theirs.get(c), takeSecret: () => theirs.takeSecret() };
    await expect(passkey.signTransactionHybrid(wallet, impostor, await someBytes())).rejects.toMatchObject({ code: "different-passkey" });
  });

  it("learns the hybrid address from one prompt that signs nothing else", async () => {
    const provider = new SecretAuthenticator("device-secret");
    const wallet = await passkey.createPasskey(provider);
    const info = await passkey.learnQuantumKey(wallet, provider);
    const signed = await passkey.signTransactionHybrid(wallet, provider, await someBytes());
    expect(info.hybridAddress).toBe(signed.hybridAddress);
    expect(info.quantumPublicKey).toBe(signed.quantumPublicKey);
    await expect(passkey.learnQuantumKey(wallet, new SecretAuthenticator(null))).rejects.toBeInstanceOf(Error);
    const none = new SecretAuthenticator(null);
    const other = await passkey.createPasskey(none);
    await expect(passkey.learnQuantumKey(other, none)).rejects.toMatchObject({ code: "unsupported" });
  });
});

describe("where a wallet stands, from its alias list", () => {
  const ME = "0x" + "1".repeat(64);
  const HYBRID = "0x" + "2".repeat(64);
  const OTHER = "0x" + "3".repeat(64);
  const list = (enabled: boolean, aliases: string[]) => ({ owner: ME, enabled, aliases });

  it("is off until the hybrid is listed", () => {
    expect(passkey.quantumStatus(list(false, [ME]), HYBRID)).toBe("off");
    expect(passkey.quantumStatus(list(true, [ME]), HYBRID)).toBe("off");
    expect(passkey.quantumStatus(list(true, [ME, OTHER]), HYBRID)).toBe("off");
    // Listed, but this browser never asked its passkey: it can't know that, so it signs the old way, which still works.
    expect(passkey.quantumStatus(list(true, [ME, HYBRID]), null)).toBe("off");
    expect(passkey.signsWithHybrid("off")).toBe(false);
  });
  it("is 'both' while the passkey's own address is still listed", () => {
    expect(passkey.quantumStatus(list(true, [ME, HYBRID]), HYBRID)).toBe("both");
    expect(passkey.signsWithHybrid("both")).toBe(true);
  });
  it("is on once the passkey's own address is gone, even on a browser that never asked", () => {
    expect(passkey.quantumStatus(list(true, [HYBRID]), HYBRID)).toBe("on");
    expect(passkey.quantumStatus(list(true, [HYBRID]), null)).toBe("on");
    expect(passkey.signsWithHybrid("on")).toBe(true);
  });
  it("lists the steps still to do, in order", () => {
    expect(passkey.quantumStepsLeft(list(false, [ME]), HYBRID)).toEqual(["enable", "add"]);
    expect(passkey.quantumStepsLeft(list(true, [ME]), HYBRID)).toEqual(["add"]);
    expect(passkey.quantumStepsLeft(list(true, [ME, HYBRID]), HYBRID)).toEqual([]);
  });
});

describe("signing the way the wallet's list calls for, on a device that never asked", () => {
  const listOf = (owner: string, aliases: string[] | null): passkey.AliasList => ({ owner, enabled: aliases !== null, aliases: aliases ?? [] });

  it("signs with the passkey alone when the wallet has no list", async () => {
    const provider = new SecretAuthenticator("device-secret");
    const wallet = await passkey.createPasskey(provider);
    const bytes = await someBytes();
    for (const list of [null, listOf(wallet.address, null)]) {
      const out = await passkey.signTransactionForWallet(wallet, provider, bytes, list);
      expect(out.quantum).toBe(false);
      expect((await verifyTransactionSignature(bytes, out.signature)).toSuiAddress()).toBe(wallet.address);
    }
  });

  it("signs with both keys once the hybrid is listed, and says which hybrid that is", async () => {
    const provider = new SecretAuthenticator("device-secret");
    const wallet = await passkey.createPasskey(provider);
    const { hybridAddress } = await passkey.learnQuantumKey(wallet, provider);
    const bytes = await someBytes();
    for (const aliases of [[wallet.address, hybridAddress], [hybridAddress]]) {
      const out = await passkey.signTransactionForWallet(wallet, provider, bytes, listOf(wallet.address, aliases));
      expect(out.quantum).toBe(true);
      expect(out.key?.hybridAddress).toBe(hybridAddress);
      expect((await verifyTransactionSignature(bytes, out.signature)).toSuiAddress()).toBe(hybridAddress);
    }
  });

  /** The same passkey on a device that gives another secret, or none. */
  const elsewhere = (home: SecretAuthenticator, prfKey: string | null) => {
    const there = new SecretAuthenticator(prfKey);
    there.credentials.push(...home.credentials);
    return there;
  };

  it("falls back to the passkey alone while that is still accepted", async () => {
    const home = new SecretAuthenticator("device-secret");
    const wallet = await passkey.createPasskey(home);
    const bytes = await someBytes();
    const other = "0x" + "c".repeat(64);
    // a passkey that gives no secret here, and one that makes a hybrid that isn't listed
    for (const prfKey of [null, "another-secret"]) {
      const out = await passkey.signTransactionForWallet(wallet, elsewhere(home, prfKey), bytes, listOf(wallet.address, [wallet.address, other]));
      expect(out.quantum).toBe(false);
      expect((await verifyTransactionSignature(bytes, out.signature)).toSuiAddress()).toBe(wallet.address);
    }
  });

  it("refuses, and signs nothing usable, when only the hybrid is accepted and this device can't make it", async () => {
    const home = new SecretAuthenticator("device-secret");
    const wallet = await passkey.createPasskey(home);
    const bytes = await someBytes();
    const other = "0x" + "c".repeat(64);
    for (const prfKey of [null, "another-secret"]) {
      await expect(passkey.signTransactionForWallet(wallet, elsewhere(home, prfKey), bytes, listOf(wallet.address, [other]))).rejects.toThrow(passkey.PasskeyError);
    }
  });
});
