/**
 * Rehearsal: can a ReeF passkey account hand its signing over to a
 * quantum-safe key without changing address? (See the research report "Sui
 * quantum readiness for ReeF".) Nothing here touches mainnet, the database or
 * any ReeF secret: every key is made fresh in memory and gas comes from a
 * public faucet.
 *
 *   pnpm --filter @umbra/indexer pq:rehearsal             # devnet, gas from its faucet
 *   PQ_NETWORK=testnet SPONSOR_SECRET_KEY=suiprivkey1… pnpm --filter @umbra/indexer pq:rehearsal
 *
 * Testnet's faucet turns scripts away, so a testnet run needs a throwaway key
 * that was funded by hand at faucet.sui.io. Devnet runs the same rules.
 *
 * `account` is a software passkey standing in for a ReeF wallet. `hybrid` is a
 * 2-of-2 multisig of that same passkey and an ML-DSA-65 key: a thief needs both
 * the device and the new key, and a quantum computer that breaks the passkey
 * still lacks the ML-DSA half. `sponsor` pays the gas, as ReeF's sponsor does,
 * so the account itself never holds SUI.
 *
 *   1. account turns aliases on                      → {account}
 *   2. account adds hybrid                           → {account, hybrid}
 *   3. hybrid sends AS account                       → accepted (measured)
 *   4. hybrid signs a personal message as account    → verifies, alias allows it
 *   5. only the ML-DSA half signs                    → rejected
 *   6. passkey alone still sends                     → accepted
 *   7. hybrid removes the passkey's own address      → {hybrid}
 *   8. passkey alone sends                           → rejected (the old key is dead)
 *   9. hybrid still sends                            → accepted
 *  10. hybrid adds a plain ML-DSA-65 address         → {hybrid, pq}
 *  11. plain ML-DSA-65 sends AS account              → accepted (measured)
 */
import process from "node:process";
import type { Signer } from "@mysten/sui/cryptography";
import { getFaucetHost, requestSuiFromFaucetV2 } from "@mysten/sui/faucet";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { MLDSA65Keypair } from "@mysten/sui/keypairs/mldsa65";
import { MultiSigPublicKey } from "@mysten/sui/multisig";
import { Transaction } from "@mysten/sui/transactions";
import { fromBase64 } from "@mysten/sui/utils";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { buildAddAliasTx, buildEnableAliasesTx, buildRemoveAliasTx, canSignFor, createSuiClient, fullnodeUrl, readAliasState } from "@umbra/core";
import { softwarePasskey } from "../src/dev/software-passkey";

const network = process.env.PQ_NETWORK === "testnet" ? "testnet" : "devnet";
const client = createSuiClient({ network, fullnodeUrl: process.env.SUI_GRPC_URL ?? fullnodeUrl(network) });

const passkey = softwarePasskey();
const pq = MLDSA65Keypair.generate();
const sponsor = process.env.SPONSOR_SECRET_KEY ? Ed25519Keypair.fromSecretKey(process.env.SPONSOR_SECRET_KEY) : new Ed25519Keypair();
const hybridKey = MultiSigPublicKey.fromPublicKeys({
  threshold: 2,
  publicKeys: [
    { publicKey: passkey.getPublicKey(), weight: 1 },
    { publicKey: pq.getPublicKey(), weight: 1 },
  ],
});
const ACCOUNT = passkey.toSuiAddress();
const HYBRID = hybridKey.toSuiAddress();
const PQ = pq.toSuiAddress();
const SPONSOR = sponsor.toSuiAddress();

/** Something that turns transaction bytes into the one signature string the account presents. */
type Sign = (bytes: Uint8Array) => Promise<string>;
const alone = (s: Signer): Sign => async (bytes) => (await s.signTransaction(bytes)).signature;
const together = (...signers: Signer[]): Sign => async (bytes) =>
  hybridKey.combinePartialSignatures(await Promise.all(signers.map(async (s) => (await s.signTransaction(bytes)).signature)));

interface Sent {
  digest: string;
  txBytes: number;
  sigBytes: number;
}

/** Send `tx` with sender = the account, signed by `sign`, gas paid by the sponsor. */
async function asAccount(tx: Transaction, sign: Sign): Promise<Sent> {
  tx.setSender(ACCOUNT);
  tx.setGasOwner(SPONSOR);
  const bytes = await tx.build({ client });
  const userSig = await sign(bytes);
  const sponsorSig = (await sponsor.signTransaction(bytes)).signature;
  const res = await client.core.executeTransaction({ transaction: bytes, signatures: [userSig, sponsorSig], include: { effects: true } });
  const ran = res.Transaction ?? res.FailedTransaction;
  if (!ran) throw new Error("no result");
  if (!ran.effects?.status.success) throw new Error(`on-chain failure ${ran.digest}: ${JSON.stringify(ran.effects?.status)}`);
  await client.core.waitForTransaction({ digest: ran.digest });
  return { digest: ran.digest, txBytes: bytes.length, sigBytes: fromBase64(userSig).length };
}

/** A transaction that changes nothing: the account sends 0 of the sponsor's gas coin back to the sponsor. */
const noop = () => {
  const tx = new Transaction();
  const [zero] = tx.splitCoins(tx.gas, [0]);
  tx.transferObjects([zero], SPONSOR);
  return tx;
};

let failed = 0;
const sizes: Record<string, Sent> = {};
async function step(name: string, fn: () => Promise<Sent | string>, expectReject = false) {
  try {
    const out = await fn();
    const text = typeof out === "string" ? out : `${out.digest}  (transaction ${out.txBytes} B, account signature ${out.sigBytes} B)`;
    if (typeof out !== "string") sizes[name] = out;
    if (expectReject) {
      failed++;
      console.log(`FAIL  ${name}: expected a rejection, got ${text}`);
    } else console.log(`PASS  ${name}  ${text}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (expectReject) console.log(`PASS  ${name}  (rejected: ${msg.replace(/\s+/g, " ").slice(0, 160)})`);
    else {
      failed++;
      console.log(`FAIL  ${name}  ${msg}`);
    }
  }
}
const label = (a: string) => (a === ACCOUNT ? "account(passkey)" : a === HYBRID ? "hybrid" : a === PQ ? "pq" : a);
const state = async () => {
  const s = await readAliasState(client, ACCOUNT);
  return `enabled=${s.enabled} aliases=[${s.aliases.map(label).join(", ")}]`;
};

console.log(`network = ${network}\naccount (passkey) = ${ACCOUNT}\nhybrid (passkey + ML-DSA-65, 2 of 2) = ${HYBRID}\npq (ML-DSA-65) = ${PQ}\nsponsor = ${SPONSOR}`);

if (!process.env.SPONSOR_SECRET_KEY) {
  if (network === "testnet") throw new Error("Testnet's faucet turns scripts away: set SPONSOR_SECRET_KEY to a throwaway key funded at faucet.sui.io");
  await requestSuiFromFaucetV2({ host: getFaucetHost(network), recipient: SPONSOR });
}
let funded = false;
for (let i = 0; i < 30 && !funded; i++) {
  const { balance } = await client.core.getBalance({ owner: SPONSOR });
  funded = BigInt(balance.balance) > 0n;
  if (!funded) await new Promise((r) => setTimeout(r, 1000));
}
if (!funded) throw new Error("The sponsor address holds no SUI");

await step("1. account turns aliases on", () => asAccount(buildEnableAliasesTx(), alone(passkey)));
await step("2. account adds hybrid", () => asAccount(buildAddAliasTx(ACCOUNT, HYBRID), alone(passkey)));
await step("   state", state);
await step("3. hybrid sends AS account", () => asAccount(noop(), together(passkey, pq)));
await step("4. hybrid signs a personal message as account", async () => {
  const message = new TextEncoder().encode("ReeF rehearsal: like post 42");
  const parts = await Promise.all([passkey, pq].map(async (s) => (await s.signPersonalMessage(message)).signature));
  const signature = hybridKey.combinePartialSignatures(parts);
  const signer = (await verifyPersonalMessageSignature(message, signature, { client })).toSuiAddress();
  if (signer !== HYBRID) throw new Error(`verified as ${signer}, expected the hybrid address`);
  if (!canSignFor(await readAliasState(client, ACCOUNT), signer)) throw new Error("the alias set does not allow the hybrid");
  return `verified, ${fromBase64(signature).length} B signature`;
});
await step("5. only the ML-DSA half signs", () => asAccount(noop(), together(pq)), true);
await step("6. passkey alone still sends", () => asAccount(noop(), alone(passkey)));
await step("7. hybrid removes the passkey's own address", () => asAccount(buildRemoveAliasTx(ACCOUNT, ACCOUNT), together(passkey, pq)));
await step("   state", state);
await step("8. passkey alone sends", () => asAccount(noop(), alone(passkey)), true);
await step("9. hybrid still sends", () => asAccount(noop(), together(passkey, pq)));
await step("10. hybrid adds a plain ML-DSA-65 address", () => asAccount(buildAddAliasTx(ACCOUNT, PQ), together(passkey, pq)));
await step("11. plain ML-DSA-65 sends AS account", () => asAccount(noop(), alone(pq)));
await step("   state", state);

const GASLESS_CAP = 16 * 1024;
for (const [name, s] of Object.entries(sizes)) {
  const total = s.txBytes + s.sigBytes;
  if (total > GASLESS_CAP) console.log(`NOTE  ${name}: ${total} B is over the 16 KB gasless limit`);
}
console.log(failed ? `\n${failed} step(s) failed` : "\nAll steps passed");
process.exit(failed ? 1 : 0);
