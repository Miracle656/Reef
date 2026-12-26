/**
 * Rehearsal: claim links with real signatures on a real Sui network, using the
 * app's own rules (`claimLink` in @umbra/core). Nothing here touches mainnet,
 * the database or any ReeF secret: every key is made fresh in memory and the
 * money is devnet's, from its public faucet.
 *
 *   pnpm --filter @umbra/indexer claim:rehearsal
 *   CLAIM_TEST_COIN=0x…::tusd::TUSD CLAIM_TEST_TREASURY=0x… pnpm --filter @umbra/indexer claim:rehearsal
 *
 * The second form also packs a pretend dollar (a coin with an open
 * `mint(&mut TreasuryCap, u64, address)` beside it) next to SUI. Devnet has no
 * coin on Sui's free-transfer list, so the free part of a dollar link is not
 * covered here; `claim:probe` checks that against mainnet without spending.
 */
import process from "node:process";
import { getFaucetHost, requestSuiFromFaucetV2 } from "@mysten/sui/faucet";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import { toBase64 } from "@mysten/sui/utils";
import { claimLink, createSuiClient, fullnodeUrl, passkey, wallet } from "@umbra/core";
import { SoftwarePasskeyProvider } from "../src/dev/software-passkey";

const client = createSuiClient({ network: "devnet", fullnodeUrl: process.env.SUI_GRPC_URL ?? fullnodeUrl("devnet") });
const SUI: wallet.WalletCoin = { symbol: "SUI", name: "Sui", type: wallet.SUI_COIN_TYPE, decimals: 9, gasless: false, stable: false };
const testCoin = process.env.CLAIM_TEST_COIN;
const DOLLAR: wallet.WalletCoin | null = testCoin ? { symbol: "TUSD", name: "Test dollar", type: testCoin, decimals: 6, gasless: true, stable: true } : null;
const coins = DOLLAR ? [DOLLAR, SUI] : [SUI];

const provider = new SoftwarePasskeyProvider();
const sender = passkey.passkeyWalletFrom(provider.publicKey, new Uint8Array([1]));
const senderKey = claimLink.senderKeyOf(sender);

let failures = 0;
function check(what: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "  ok  " : " FAIL "} ${what}${detail ? `  (${detail})` : ""}`);
}

async function run(bytes: Uint8Array, signature: string) {
  const res = await client.core.executeTransaction({ transaction: bytes, signatures: [signature], include: { effects: true, balanceChanges: true } });
  const ran = res.Transaction ?? res.FailedTransaction;
  if (!ran) throw new Error("no result");
  await client.core.waitForTransaction({ digest: ran.digest });
  if (!ran.effects?.status.success) throw new Error(`failed on chain: ${JSON.stringify(ran.effects?.status.error)}`);
  return ran;
}
const refused = async (work: () => Promise<unknown>): Promise<string | null> => {
  try {
    await work();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message.slice(0, 140) : String(e);
  }
};
const held = async (owner: string, coin: wallet.WalletCoin) => BigInt((await client.core.getBalance({ owner, coinType: coin.type })).balance.balance);

async function make(parts: claimLink.LinkPart[]) {
  const secret = claimLink.newLinkSecret();
  const linkKey = claimLink.linkKeypair(secret).getPublicKey().toRawBytes();
  claimLink.checkParts(parts, await wallet.getWalletBalances(client, sender.address, coins));
  const bytes = await claimLink.buildLinkTx({ sender: sender.address, linkKey, senderKey, parts }).build({ client });
  const { digest } = await run(bytes, await passkey.signTransactionWithPasskey(sender, provider, bytes));
  const url = new URL(claimLink.claimUrl("https://intodreef.xyz", { secret, senderKey, look: { card: "cash", surprise: false }, words: { from: "Miracle", note: "for the rehearsal" } }));
  // From here on only what is in the web address is used, as on the claim page.
  const halves = claimLink.linkFromText(url.href)!;
  return { digest, url, link: claimLink.openLink(halves.id, halves.fragment) };
}

async function claim(link: claimLink.OpenedLink, to: string) {
  const money = await claimLink.readLinkMoney(client, link.address, coins);
  const bytes = await claimLink.buildClaimTx({ address: link.address, recipient: to, money }).build({ client });
  return { ran: await run(bytes, await claimLink.signWithLink(link, bytes)), money };
}

async function main() {
  console.log(`devnet · sender (software passkey) ${sender.address}`);
  await requestSuiFromFaucetV2({ host: getFaucetHost("devnet"), recipient: sender.address });
  for (let i = 0; i < 20 && (await held(sender.address, SUI)) === 0n; i++) await new Promise((r) => setTimeout(r, 500));

  console.log("\n1. SUI in a link, claimed with the link alone");
  const a = await make([{ coin: SUI, amount: 1_000_000_000n }]);
  check("the web address is a sane length", a.url.href.length < 260, `${a.url.href.length} characters`);
  check("name and note come back out of it", a.link.from === "Miracle" && a.link.note === "for the rehearsal");
  check("the money waits at the link's address", (await held(a.link.address, SUI)) === 1_000_000_000n);
  const ada = new Ed25519Keypair().toSuiAddress();
  const got = await claim(a.link, ada);
  const arrived = await held(ada, SUI);
  check("it arrives, less only the network fee", arrived > 995_000_000n && arrived < 1_000_000_000n, `${wallet.formatUnits(1_000_000_000n - arrived, 9)} SUI fee`);
  check("nothing stays behind", (await held(a.link.address, SUI)) === 0n);
  check("what was promised is what arrived", claimLink.delivered(got.ran.balanceChanges ?? [], ada, coins).some((p) => p.amount === arrived));

  console.log("\n2. The smallest SUI link still pays its own way");
  const tiny = await make([{ coin: SUI, amount: claimLink.MIN_LINK_SUI }]);
  const tobi = new Ed25519Keypair().toSuiAddress();
  await claim(tiny.link, tobi);
  check("it can be claimed", (await held(tobi, SUI)) > 0n, `${wallet.formatUnits(await held(tobi, SUI), 9)} of ${wallet.formatUnits(claimLink.MIN_LINK_SUI, 9)} SUI`);

  console.log("\n3. Taken back with the passkey, without the link");
  const b = await make([{ coin: SUI, amount: 500_000_000n }]);
  const before = await held(sender.address, SUI);
  const keys = { linkKey: b.link.linkKey, senderKey };
  const money = await claimLink.readLinkMoney(client, b.link.address, coins);
  const back = await claimLink.buildClaimTx({ address: b.link.address, recipient: sender.address, money }).build({ client });
  await run(back, await claimLink.signWithSenderPasskey(sender, provider, keys, back));
  check("the sender has it again", (await held(sender.address, SUI)) - before > 495_000_000n);
  check("the link is empty and says so", (await claimLink.readLinkMoney(client, b.link.address, coins)).parts.length === 0);

  console.log("\n4. Who can't open it");
  const c = await make([{ coin: SUI, amount: 100_000_000n }]);
  const cMoney = await claimLink.readLinkMoney(client, c.link.address, coins);
  const thief = new Ed25519Keypair();
  const steal = await claimLink.buildClaimTx({ address: c.link.address, recipient: thief.toSuiAddress(), money: cMoney }).build({ client });
  const plain = await refused(async () => run(steal, (await thief.signTransaction(steal)).signature));
  check("a stranger's signature is refused by the network", plain !== null, plain ?? "");
  const other = await refused(async () => {
    const wrong = { ...c.link, secret: a.link.secret };
    return run(steal, await claimLink.signWithLink(wrong, steal));
  });
  check("another link's key is refused before it is sent", other !== null, other ?? "");

  console.log("\n5. Two people claim at the same moment");
  const [one, two] = [new Ed25519Keypair().toSuiAddress(), new Ed25519Keypair().toSuiAddress()];
  const built = await Promise.all([one, two].map((to) => claimLink.buildClaimTx({ address: c.link.address, recipient: to, money: cMoney }).build({ client })));
  const race = await Promise.allSettled(built.map(async (bytes) => run(bytes, await claimLink.signWithLink(c.link, bytes))));
  const won = race.filter((r) => r.status === "fulfilled").length;
  const sums = [await held(one, SUI), await held(two, SUI)];
  check("at most one gets it, never both", won <= 1 && sums.filter((s) => s > 0n).length === won, `${won} went through`);
  if (won === 0) {
    // Both were locked out by each other; the money must still be there for the next try or the next epoch.
    check("and it is not lost", (await held(c.link.address, SUI)) === 100_000_000n);
  }

  console.log("\n6. A stranger sends dust to the link's address");
  const d = await make([{ coin: SUI, amount: 200_000_000n }]);
  const pest = new Ed25519Keypair();
  await requestSuiFromFaucetV2({ host: getFaucetHost("devnet"), recipient: pest.toSuiAddress() });
  for (let i = 0; i < 20 && (await held(pest.toSuiAddress(), SUI)) === 0n; i++) await new Promise((r) => setTimeout(r, 500));
  const dust = new Transaction();
  dust.setSender(pest.toSuiAddress());
  const crumbs = dust.splitCoins(dust.gas, Array.from({ length: 300 }, () => 1));
  dust.transferObjects(Array.from({ length: 300 }, (_, i) => crumbs[i]!), dust.pure.address(d.link.address));
  const dustBytes = await dust.build({ client });
  await run(dustBytes, (await pest.signTransaction(dustBytes)).signature);
  const kemi = new Ed25519Keypair().toSuiAddress();
  await claim(d.link, kemi);
  check("300 crumbs don't stop the claim", (await held(kemi, SUI)) > 195_000_000n);

  if (DOLLAR && process.env.CLAIM_TEST_TREASURY) {
    console.log("\n7. Dollars and SUI in one link");
    const mint = new Transaction();
    mint.setSender(pest.toSuiAddress());
    mint.moveCall({ target: `${DOLLAR.type.split("::")[0]}::tusd::mint`, arguments: [mint.object(process.env.CLAIM_TEST_TREASURY), mint.pure.u64(50_000_000n), mint.pure.address(sender.address)] });
    const mintBytes = await mint.build({ client });
    await run(mintBytes, (await pest.signTransaction(mintBytes)).signature);
    const e = await make([
      { coin: DOLLAR, amount: 12_340_000n },
      { coin: SUI, amount: 250_000_000n },
    ]);
    const inside = await claimLink.readLinkMoney(client, e.link.address, coins);
    check("both are waiting", claimLink.moneyText(inside.parts) === "$12.34 + 0.25 SUI", claimLink.moneyText(inside.parts));
    const bola = new Ed25519Keypair().toSuiAddress();
    await claim(e.link, bola);
    check("both arrive in one go", (await held(bola, DOLLAR)) === 12_340_000n && (await held(bola, SUI)) > 245_000_000n);
    check("nothing stays behind", (await held(e.link.address, DOLLAR)) === 0n && (await held(e.link.address, SUI)) === 0n);
  }

  console.log(`\nsender key for the history check: ${toBase64(senderKey)}`);
  console.log(failures === 0 ? "\nAll good." : `\n${failures} check(s) failed.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
