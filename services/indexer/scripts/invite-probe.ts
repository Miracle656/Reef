/**
 * Read-only: what inviters are paid from, tried on mainnet.
 *
 *   pnpm --filter @umbra/indexer invite:probe [address]
 *
 * It signs nothing and sends nothing. `address` is whose dollars to build a
 * payout from (default: a large holder): the network builds and tries it out
 * for anybody. Checks that such a payout is free, runs out by itself, and
 * respects the network's minimum; that fees can be read off the chain; and that
 * what ran long ago is still known, so that no payout is taken for lost.
 */
import { createFeeReader, createLookUp, createPayer } from "@umbra/core/server";
import { createSuiClient, wallet } from "@umbra/core";
import { Transaction } from "@mysten/sui/transactions";
import { fromBase64 } from "@mysten/sui/utils";

const config = wallet.walletConfig("mainnet");
const client = createSuiClient(config);
const from = wallet.parseRecipient(process.argv[2] ?? "0xd85a134e9db2c1cdd0ca2d77c4692b3418f75fcc686983124844303481ea09a5");
const to = `0x${"1475".repeat(16)}`;
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
}

console.log("1. A payout, built and tried out as", from);
const usdc = config.coins.find((c) => c.symbol === "USDC")!;
const holds = async () => (await wallet.getWalletBalances(client, from, [usdc]))[0]!.inAddressBalance;
// Nobody signs here: whatever this gives back would be refused.
const lookUp = createLookUp({ network: "mainnet" });
const payer = createPayer(client, { toSuiAddress: () => from, signTransaction: async () => ({ signature: "" }) }, lookUp);
/** Somebody is using that wallet: when what it holds changed halfway, it is tried again. */
async function made(amount: (there: bigint) => bigint) {
  for (let left = 5; ; left--) {
    const there = await holds();
    try {
      const payout = await payer.sign(usdc, amount(there), to);
      if (left === 0 || (await holds()) === there) return { there, payout };
    } catch (e) {
      if (left === 0 || (await holds()) === there) throw e;
    }
  }
}
type Of = (there: bigint) => bigint;
const cases: [what: string, amount: Of, pays: Of][] = [
  ["one cent", () => 10_000n, () => 10_000n],
  ["an odd amount", () => 123_457n, () => 123_457n],
  ["everything", (there) => there, (there) => there],
  ["all but a crumb", (there) => there - 5n, (there) => there - 10_000n],
];
for (const [what, amount, pays] of cases) {
  const { there, payout } = await made(amount);
  // It refuses to sign what isn't free, or never runs out.
  const until = payout ? Transaction.from(fromBase64(payout.bytes)).getData().expiration : null;
  check(`${what}: free, and it runs out`, payout?.amount === pays(there), `${wallet.formatAmount(payout?.amount ?? 0n, 6, 6)} USDC, ${JSON.stringify(until).slice(0, 60)}`);
}
check("more than there is: nothing is made", (await made((there) => there + 1n)).payout === null);

console.log("\n2. Fees, read off the chain");
const wallets = wallet.FEE_WALLETS ?? { reef: to, inviters: from };
const read = createFeeReader({ network: "mainnet", wallets, coins: config.coins.filter((c) => c.stable) });
const first = await read(null, null);
const seen = first.found.map((f) => f.checkpoint);
check("what touched the wallet, oldest first", seen.every((c, i) => i === 0 || c >= seen[i - 1]!), `${seen.length} transactions, from checkpoint ${seen[0] ?? "none"}`);
if (first.next) {
  const second = await read(null, first.next);
  check("the next page goes on where this one stops", second.found.length > 0 && second.found[0]!.checkpoint >= seen.at(-1)! && !second.found.some((f) => first.found.some((g) => g.digest === f.digest)));
}
const last = first.found.at(-1);
if (last) {
  const again = await read(last.checkpoint - 1, null);
  check("reading on from a checkpoint starts with all of it", again.found[0]?.checkpoint === last.checkpoint && again.found.some((f) => f.digest === last.digest));
}
if (wallet.FEE_WALLETS) console.log("     inviters' part of the first page:", first.found.map((f) => JSON.stringify(f.shares, (_, v: unknown) => (typeof v === "bigint" ? String(v) : v))).join(" "));

console.log("\n3. What became of a transaction");
const [{ digest: long }] = ((await (
  await fetch("https://graphql.mainnet.sui.io/graphql", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: `{ transactions(first: 1, filter: { atCheckpoint: 250000000 }) { nodes { digest } } }` }) })
).json()) as { data: { transactions: { nodes: [{ digest: string }] } } }).data.transactions.nodes;
const [then, node, never] = await Promise.all([lookUp(long), wallet.outcomeOf(client, long, 1), lookUp((await made(() => 10_000n)).payout!.digest)]);
check("one from many months ago is still known, though the node may have forgotten it", then.ran !== null, `${then.ran}; the node says ${node.state}`);
check("one that was never sent is said never to have run", never.ran === null && never.epoch > 0n, `up to epoch ${never.epoch}`);

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
