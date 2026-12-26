/**
 * Live check, read-only: would mainnet run ReeF's claim links right now, and
 * would it run the dollar ones for free?
 *
 *   pnpm --filter @umbra/indexer claim:probe
 *
 * It builds the app's own transactions (`claimLink` in @umbra/core) for public
 * addresses that recently used free transfers, and asks a mainnet node to try
 * them out. Nothing is signed for anyone, nothing is sent and nothing moves.
 * Run it when Sui's protocol version changes: a dollar link is free only while
 * the network allows one spare 32-byte input on a free transfer.
 */
import process from "node:process";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import { claimLink, createSuiClient, passkey, wallet } from "@umbra/core";
import { SoftwarePasskeyProvider } from "../src/dev/software-passkey";

const config = wallet.walletConfig("mainnet");
const client = createSuiClient(config);
const USDC = config.coins.find((c) => c.symbol === "USDC")!;
const SUI = config.coins.find((c) => c.symbol === "SUI")!;

let failures = 0;
function check(what: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "  ok  " : " FAIL "} ${what}${detail ? `  (${detail})` : ""}`);
}

/** Addresses that recently got or sent USDC with a free transfer. */
async function recentHolders(): Promise<string[]> {
  const seen = new Set<string>();
  let before: string | null = null;
  for (let page = 0; page < 12 && seen.size < 60; page++) {
    const res = await fetch("https://graphql.mainnet.sui.io/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query($b: String) { transactions(last: 20, before: $b, filter: { function: "0x2::balance::send_funds" }) { pageInfo { startCursor } nodes { effects { balanceChanges { nodes { owner { address } coinType { repr } } } } } } }`,
        variables: { b: before },
      }),
    });
    const body = (await res.json()) as {
      data?: { transactions?: { pageInfo: { startCursor: string | null }; nodes: { effects?: { balanceChanges?: { nodes: { owner?: { address: string } | null; coinType?: { repr: string } | null }[] } | null } | null }[] } };
    };
    for (const n of body.data?.transactions?.nodes ?? []) for (const c of n.effects?.balanceChanges?.nodes ?? []) if (c.owner && c.coinType?.repr.endsWith("::usdc::USDC")) seen.add(c.owner.address);
    before = body.data?.transactions?.pageInfo.startCursor ?? null;
    if (!before) break;
  }
  return [...seen];
}

/** Build and try out; null with the reason when the network won't have it. */
async function tryOut(tx: Transaction): Promise<{ free: boolean; fee: bigint } | string> {
  try {
    const bytes = await tx.build({ client });
    const sim = await client.core.simulateTransaction({ transaction: bytes, include: { effects: true } });
    const ran = sim.Transaction ?? sim.FailedTransaction;
    if (sim.$kind !== "Transaction" || !ran?.effects?.status.success) return JSON.stringify(ran?.effects?.status.error ?? "failed").slice(0, 200);
    const g = ran.effects.gasUsed;
    return { free: wallet.isGaslessBuilt(tx), fee: BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate) };
  } catch (e) {
    return e instanceof Error ? e.message.slice(0, 200) : String(e);
  }
}
const say = (r: { free: boolean; fee: bigint } | string) => (typeof r === "string" ? r : r.free ? "free" : `${wallet.formatUnits(r.fee, 9)} SUI`);

async function main() {
  const { response } = await client.ledgerService.getEpoch({ readMask: { paths: ["protocol_config"] } });
  const rules = response.epoch?.protocolConfig;
  const attribute = (name: string) => rules?.attributes[name] ?? "not set";
  console.log(`mainnet protocol ${rules?.protocolVersion}: spare inputs on a free transfer ${attribute("gasless_max_unused_inputs")}, up to ${attribute("gasless_max_pure_input_bytes")} bytes; passkey in a shared address ${rules?.featureFlags["accept_passkey_in_multisig"]}`);
  check("a free transfer may still carry the link's key", Number(attribute("gasless_max_unused_inputs")) >= 1 && Number(attribute("gasless_max_pure_input_bytes")) >= 32);

  const holders = await Promise.all((await recentHolders()).slice(0, 60).map(async (address) => ({ address, balances: await wallet.getWalletBalances(client, address, config.coins) })));
  const of = (h: (typeof holders)[number], coin: wallet.WalletCoin) => h.balances.find((b) => b.coin.type === coin.type)!;
  console.log(`${holders.length} public addresses to try it with\n`);

  const secret = claimLink.newLinkSecret();
  const linkKey = claimLink.linkKeypair(secret).getPublicKey().toRawBytes();
  const provider = new SoftwarePasskeyProvider();
  const maker = passkey.passkeyWalletFrom(provider.publicKey, new Uint8Array([1]));
  const keys = { linkKey, senderKey: claimLink.senderKeyOf(maker) };
  const to = new Ed25519Keypair().toSuiAddress();
  /** the app's own transaction, as if `address` had made the link */
  const making = (address: string, parts: claimLink.LinkPart[]) => {
    const tx = claimLink.buildLinkTx({ sender: maker.address, ...keys, parts });
    tx.setSender(address);
    return tx;
  };

  const plain = holders.filter((h) => of(h, USDC).inAddressBalance >= 30_000n);
  if (!plain.length) console.log("  --   nobody with free-transfer USDC right now; run it again later");
  for (const h of plain.slice(0, 3)) {
    const made = await tryOut(making(h.address, [{ coin: USDC, amount: 10_000n }]));
    check("making a dollar link", typeof made !== "string" && made.free, say(made));
    const money = await claimLink.readLinkMoney(client, h.address, [USDC]);
    const claimed = await tryOut(claimLink.buildClaimTx({ address: h.address, recipient: to, money }));
    check("claiming one, all of it", typeof claimed !== "string" && claimed.free, say(claimed));
  }
  const both = holders.filter((h) => of(h, USDC).total >= 30_000n && of(h, SUI).inCoins >= 100_000_000n);
  for (const h of both.slice(0, 2)) {
    const made = await tryOut(making(h.address, [{ coin: USDC, amount: 10_000n }, { coin: SUI, amount: claimLink.MIN_LINK_SUI }]));
    check("making a link with dollars and SUI", typeof made !== "string", say(made));
    const money = await claimLink.readLinkMoney(client, h.address, config.coins);
    if (!money.sui.length) continue;
    const claimed = await tryOut(claimLink.buildClaimTx({ address: h.address, recipient: to, money }));
    check("claiming one", typeof claimed !== "string", say(claimed));
  }

  // The network's own word that each key alone can sign for a link's address.
  const tx = new Transaction();
  const address = claimLink.linkAddress(keys);
  tx.setSender(address);
  tx.setGasPrice(0);
  tx.setGasBudget(0);
  tx.setGasPayment([]);
  tx.setExpiration({ None: true });
  tx.moveCall({ target: "0x2::balance::zero", typeArguments: [USDC.type] });
  const bytes = await tx.build();
  const verdict = async (signature: string) => (await passkey.networkVerifiesSignature(client, { scope: "TransactionData", bytes, signature, address })).valid;
  check("a mainnet node accepts the link's own key", await verdict(await claimLink.signWithLink({ ...keys, secret }, bytes)));
  check("a mainnet node accepts the sender's passkey", await verdict(await claimLink.signWithSenderPasskey(maker, provider, keys, bytes)));

  console.log(failures === 0 ? "\nAll good." : `\n${failures} check(s) failed.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
