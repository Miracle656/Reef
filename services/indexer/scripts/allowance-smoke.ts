/**
 * Live check of Sui's native allowances (`0x2::allowance`) with a ReeF-shaped
 * funder: a passkey wallet whose money sits in its address balance. Throwaway
 * keys, devnet, gas from the public faucet. Nothing here touches mainnet, the
 * database or any ReeF secret.
 *
 *   pnpm --filter @umbra/indexer allowance:smoke
 *
 * `funder` is a software passkey standing in for a ReeF wallet, `spender` an
 * app's key. `bank` is faucet money: it fills the funder's balance and pays the
 * gas for the funder's own transactions, as a sponsor would.
 *
 *   1. funder grants spender 0.1 SUI a minute, 0.3 SUI in all, for an hour
 *   2. the grant is found again from the funder's address alone
 *   3. spender takes 0.1 SUI                         → accepted
 *   4. spender takes 0.1 SUI more, same minute       → rejected (rate limit)
 *   5. a stranger takes 0.01 SUI                     → rejected
 *   6. the funder's balance is down by exactly 0.1
 *   7. funder revokes
 *   8. spender takes 0.01 SUI                        → rejected
 */
import process from "node:process";
import type { Signer } from "@mysten/sui/cryptography";
import { getFaucetHost, requestSuiFromFaucetV2 } from "@mysten/sui/faucet";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import { createSuiClient, fullnodeUrl } from "@umbra/core";
import { softwarePasskey } from "../src/dev/software-passkey";

const network = "devnet" as const;
const client = createSuiClient({ network, fullnodeUrl: process.env.SUI_GRPC_URL ?? fullnodeUrl(network) });

const SUI = "0x2::sui::SUI";
const ALLOWANCE_OF_SUI = `0x2::balance::Balance<${SUI}>`;
const CAP_TYPE = `0x2::allowance::AllowanceCap<${ALLOWANCE_OF_SUI}>`;
const sui = (n: number) => BigInt(Math.round(n * 1e9));

const funder = softwarePasskey();
const spender = new Ed25519Keypair();
const stranger = new Ed25519Keypair();
const bank = new Ed25519Keypair();
const FUNDER = funder.toSuiAddress();
const SPENDER = spender.toSuiAddress();
const BANK = bank.toSuiAddress();

interface Sent {
  digest: string;
  /** what the gas payer paid, in MIST (storage included, rebate taken off) */
  cost: bigint;
  created: { objectId: string; shared: boolean }[];
}

/** Send `tx` from `signer`; when `payer` is given it pays the gas instead. */
async function send(tx: Transaction, signer: Signer, payer?: Signer): Promise<Sent> {
  tx.setSender(signer.toSuiAddress());
  if (payer) tx.setGasOwner(payer.toSuiAddress());
  const bytes = await tx.build({ client });
  const signatures = [(await signer.signTransaction(bytes)).signature];
  if (payer) signatures.push((await payer.signTransaction(bytes)).signature);
  const res = await client.core.executeTransaction({ transaction: bytes, signatures, include: { effects: true } });
  const ran = res.Transaction ?? res.FailedTransaction;
  if (!ran?.effects) throw new Error("no result");
  if (!ran.effects.status.success) throw new Error(`on-chain failure: ${JSON.stringify(ran.effects.status.error ?? ran.effects.status)}`);
  await client.core.waitForTransaction({ digest: ran.digest });
  const g = ran.effects.gasUsed;
  return {
    digest: ran.digest,
    cost: BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate),
    created: ran.effects.changedObjects.filter((c) => c.idOperation === "Created").map((c) => ({ objectId: c.objectId, shared: c.outputOwner?.$kind === "Shared" })),
  };
}

/** The funder lets `SPENDER` take `perMinute` each minute, `inAll` in total, until `until`. */
function grantTx(perMinute: bigint, inAll: bigint, until: number): Transaction {
  const tx = new Transaction();
  const limit = tx.moveCall({ target: "0x2::allowance::periodic_rate_limit", arguments: [tx.pure.u64(60_000), tx.pure.u256(perMinute)] });
  const someLimit = tx.moveCall({ target: "0x1::option::some", typeArguments: ["0x2::allowance::RateLimit"], arguments: [limit] });
  tx.moveCall({
    target: "0x2::allowance::new",
    typeArguments: [ALLOWANCE_OF_SUI],
    arguments: [tx.pure.string("ReeF smoke test"), tx.pure.address(SPENDER), tx.pure.option("u256", inAll), tx.pure.option("u64", null), tx.pure.option("u64", until), someLimit],
  });
  return tx;
}

/** `who` takes `amount` out of the allowance into their own address balance. */
function takeTx(allowanceId: string, who: string, amount: bigint): Transaction {
  const tx = new Transaction();
  const taken = tx.balance({ allowance: { objectId: allowanceId, funder: FUNDER }, balance: amount, type: SUI });
  tx.moveCall({ target: "0x2::balance::send_funds", typeArguments: [SUI], arguments: [taken, tx.pure.address(who)] });
  return tx;
}

let failed = 0;
async function step<T>(name: string, fn: () => Promise<T>, expectReject = false): Promise<T | undefined> {
  try {
    const out = await fn();
    const text = out && typeof out === "object" && "digest" in out ? `${(out as unknown as Sent).digest}  (cost ${Number((out as unknown as Sent).cost) / 1e9} SUI)` : String(out);
    if (expectReject) {
      failed++;
      console.log(`FAIL  ${name}: expected a rejection, got ${text}`);
    } else console.log(`PASS  ${name}  ${text}`);
    return out;
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 220);
    if (expectReject) console.log(`PASS  ${name}  (rejected: ${msg})`);
    else {
      failed++;
      console.log(`FAIL  ${name}  ${msg}`);
    }
    return undefined;
  }
}
const held = async (owner: string) => BigInt((await client.core.getBalance({ owner })).balance.balance);

console.log(`network = ${network}\nfunder (passkey) = ${FUNDER}\nspender = ${SPENDER}`);
await requestSuiFromFaucetV2({ host: getFaucetHost(network), recipient: BANK });
for (let i = 0; i < 30 && (await held(BANK)) === 0n; i++) await new Promise((r) => setTimeout(r, 1000));

// The bank fills the funder's ADDRESS BALANCE (an allowance can't reach coin objects) and gives the two spenders gas.
{
  const tx = new Transaction();
  const [forFunder, forSpender, forStranger] = tx.splitCoins(tx.gas, [sui(1), sui(0.2), sui(0.2)]);
  tx.moveCall({ target: "0x2::coin::send_funds", typeArguments: [SUI], arguments: [forFunder!, tx.pure.address(FUNDER)] });
  tx.transferObjects([forSpender!], SPENDER);
  tx.transferObjects([forStranger!], stranger.toSuiAddress());
  await send(tx, bank);
}
const before = await held(FUNDER);
console.log(`funder holds ${Number(before) / 1e9} SUI in its address balance`);

const granted = await step("1. funder grants 0.1 SUI a minute, 0.3 in all, for an hour", () => send(grantTx(sui(0.1), sui(0.3), Date.now() + 3_600_000), funder, bank));
const allowanceId = granted?.created.find((c) => c.shared)?.objectId;
if (!allowanceId) {
  console.log("FAIL  no allowance was created");
  process.exit(1);
}
const afterGrant = await held(FUNDER);
console.log(`      granting reserved nothing: the funder still holds ${Number(afterGrant) / 1e9} SUI`);

let capId: string | undefined;
await step("2. the grant is found from the funder's address alone", async () => {
  const { objects } = await client.core.listOwnedObjects({ owner: FUNDER, type: CAP_TYPE });
  capId = objects[0]?.objectId;
  if (objects.length !== 1 || !capId) throw new Error(`expected one AllowanceCap, found ${objects.length}`);
  if (!granted!.created.some((c) => c.objectId === capId)) throw new Error("the cap found is not the one just made");
  return `1 AllowanceCap ${capId.slice(0, 10)}…`;
});
await step("3. spender takes 0.1 SUI", () => send(takeTx(allowanceId, SPENDER, sui(0.1)), spender));
await step("4. spender takes 0.1 SUI more in the same minute", () => send(takeTx(allowanceId, SPENDER, sui(0.1)), spender), true);
await step("5. a stranger takes 0.01 SUI", () => send(takeTx(allowanceId, stranger.toSuiAddress(), sui(0.01)), stranger), true);
await step("6. the funder's balance is down by exactly 0.1 SUI", async () => {
  const now = await held(FUNDER);
  if (before - now !== sui(0.1)) throw new Error(`it is down by ${Number(before - now) / 1e9}`);
  return `${Number(now) / 1e9} SUI left`;
});
await step("7. funder revokes", () => {
  const tx = new Transaction();
  tx.moveCall({ target: "0x2::allowance::revoke", typeArguments: [ALLOWANCE_OF_SUI], arguments: [tx.object(capId!), tx.object(allowanceId)] });
  return send(tx, funder, bank);
});
await step("8. spender takes 0.01 SUI after the revoke", () => send(takeTx(allowanceId, SPENDER, sui(0.01)), spender), true);

console.log(failed ? `\n${failed} step(s) failed` : "\nAll steps passed");
process.exit(failed ? 1 : 0);
