/**
 * What ReeF does with a transaction another app asks it to sign, the same on
 * the web (mini apps, D-19) and on the phone (the in-app browser, D-21):
 * build it for the user's own address, try it out on the network, and say
 * what it would do. The bytes that come back are exactly what gets signed.
 *
 *  - A transaction naming another sender is refused.
 *  - Someone else may pay the fee (a sponsored transaction), but then it must
 *    arrive complete and can only be signed, never sent, by ReeF.
 *  - The fee payer must really be someone else. A passkey's signature doesn't
 *    say which address it is for, and the same passkey also opens the claim
 *    links its wallet made (../claim-link): an app could name one of those as
 *    the "sponsor" and have the wallet's signature spend it. See
 *    {@link refusedSponsor}.
 *  - A transaction the network refuses when tried out is never offered.
 *  - A transaction that hands out standing power over the wallet (a spending
 *    allowance, another key that may sign as the account) is refused: it moves
 *    no coins when it is signed, so trying it out shows nothing leaving.
 *  - A message that is one of ReeF's own confirmations is refused: see
 *    {@link isReefMessage}.
 */
import { Transaction } from "@mysten/sui/transactions";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import type { createSuiClient } from "../sui/client";
import { hasDealtWith } from "../wallet/activity";
import { formatAmount, isGaslessBuilt, walletConfig, type WalletNetwork } from "../wallet/index";

export class AppRequestError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Whether a message is one that ReeF itself has the wallet sign: to open cash-out
 * or add money for half an hour, to change the shop, to like a post. Whoever holds
 * such a signature can do that thing as the person, so no app may ask for one. Each
 * of them has a line that starts with `reef:`, or `umbra:` in the older ones.
 */
export const isReefMessage = (message: Uint8Array): boolean => /(^|[\r\n])\s*(reef|umbra):/i.test(new TextDecoder().decode(message));

/** What an app is told that asks for one. */
export const NOT_FOR_APPS = "Apps can't ask for ReeF's own confirmations.";

/** One line of "what this would do to your wallet". */
export interface AppTxChange {
  label: string;
  /** signed, already formatted */
  amount: string;
  out: boolean;
}

export interface PreparedAppTx {
  network: WalletNetwork;
  bytes: Uint8Array;
  changes: AppTxChange[];
  /** network fee in SUI, formatted; null when the user pays none */
  fee: string | null;
  /** the app pays the fee, not the user */
  sponsored: boolean;
  /** the Move functions it calls, or the kind of step when it calls none */
  steps: string[];
}

function coinLabel(network: WalletNetwork, coinType: string): { label: string; decimals: number | null } {
  const norm = (t: string) => t.replace(/^0x0*/, "0x");
  const known = walletConfig(network).coins.find((c) => norm(c.type) === norm(coinType));
  if (known) return { label: known.symbol, decimals: known.decimals };
  // An unknown coin is named by its type: a symbol could be chosen to look like a dollar.
  const parts = coinType.split("::");
  return { label: `${parts[parts.length - 1] ?? coinType} (${coinType.slice(0, 8)}…)`, decimals: null };
}

const shortFn = (pkg: string, mod: string, fn: string) => `${pkg.length > 12 ? `${pkg.slice(0, 6)}…${pkg.slice(-4)}` : pkg}::${mod}::${fn}`;

export interface PrepareAppTxInput {
  /** the transaction as JSON, as the app sent it */
  transaction: string;
  /** `"sui:mainnet"` or `"sui:testnet"`, as the app sent it */
  chain: unknown;
  /** the networks this app may ask for */
  networks: readonly WalletNetwork[];
  /** the user's address */
  address: string;
  /** the app asked ReeF to send it too */
  execute: boolean;
  clientFor: (network: WalletNetwork) => ReturnType<typeof createSuiClient>;
  /** turn what building can throw into a sentence for the screen */
  explain: (e: unknown) => string;
  /** whether `from` ever sent anything to `to` on `network`; the public history service by default */
  dealtWith?: (network: WalletNetwork, from: string, to: string) => Promise<boolean>;
}

const FRAMEWORK = normalizeSuiAddress("0x2");
/** The only things in `0x2::allowance` an app may ask for: spending an allowance someone gave this wallet, and ending one. */
const ALLOWANCE_OK = new Set(["balance_spend", "app_balance_spend", "revoke"]);

/**
 * Why ReeF won't sign `tx` for an app whatever trying it out says, or null.
 *
 * `0x2::allowance::new` lets a named address pull money from this wallet later,
 * with no further signature. `0x2::address_alias::*` decides which keys may sign
 * as this address at all. Both are `entry` functions, so they can only appear as
 * top-level steps, which is what is checked here; neither moves a coin when it
 * is signed, so the usual "what leaves your wallet" would read as harmless.
 * Until ReeF has its own screens for these, an app can't ask for them.
 */
export function refusedAppCall(tx: Transaction): string | null {
  for (const c of tx.getData().commands) {
    const call = (c as { MoveCall?: { package: string; module: string; function: string } }).MoveCall;
    if (!call || normalizeSuiAddress(call.package) !== FRAMEWORK) continue;
    if (call.module === "address_alias") return "Apps can't change which keys sign for your wallet. Nothing was signed.";
    if (call.module === "allowance" && !ALLOWANCE_OK.has(call.function)) {
      return "Apps can't set up a spending allowance on your wallet. Nothing was signed.";
    }
  }
  return null;
}

/**
 * Why ReeF won't sign a transaction whose fee someone else pays, or null.
 *
 * A sponsor lends its coin to pay the fee and nothing more. A transaction that
 * spends that coin, or takes money out of the sponsor's balance, is taking from
 * the sponsor, and trying it out shows nothing leaving the user's own wallet.
 */
export function refusedSponsor(tx: Transaction): string | null {
  const { commands, inputs } = tx.getData();
  const usesFeeCoin = (value: unknown): boolean =>
    Array.isArray(value) ? value.some(usesFeeCoin) : typeof value === "object" && value !== null ? (value as { $kind?: unknown }).$kind === "GasCoin" || "GasCoin" in value || Object.values(value).some(usesFeeCoin) : false;
  if (commands.some(usesFeeCoin)) return "This app's transaction spends the money that is meant to pay the fee. Nothing was signed.";
  for (const input of inputs) {
    const from = (input as { FundsWithdrawal?: { withdrawFrom?: { $kind?: string; Sender?: unknown } } }).FundsWithdrawal?.withdrawFrom;
    if (from && !from.Sender) return "This app's transaction takes money from whoever pays the fee. Nothing was signed.";
  }
  return null;
}

/** Build the app's transaction for this wallet and try it out on the network. */
export async function prepareAppTransaction(input: PrepareAppTxInput): Promise<PreparedAppTx> {
  const { address, execute } = input;
  const network = typeof input.chain === "string" && input.chain.startsWith("sui:") ? input.chain.slice(4) : input.chain;
  if (network !== "mainnet" && network !== "testnet") throw new AppRequestError("invalid_request", "ReeF signs for sui:mainnet and sui:testnet.");
  if (!input.networks.includes(network)) throw new AppRequestError("invalid_request", `This app can't ask ReeF to sign on ${network}.`);

  let tx: Transaction;
  try {
    tx = Transaction.from(input.transaction);
  } catch {
    throw new AppRequestError("invalid_request", "That isn't a Sui transaction.");
  }
  const data = tx.getData();
  if (data.sender && normalizeSuiAddress(data.sender) !== normalizeSuiAddress(address)) {
    throw new AppRequestError("invalid_request", "The transaction is for a different address.");
  }
  const refused = refusedAppCall(tx);
  if (refused) throw new AppRequestError("invalid_request", refused);
  // Someone else paying the fee: their signature is over these exact bytes, so nothing may be
  // filled in here, and only they can send it.
  const sponsored = Boolean(data.gasData.owner && normalizeSuiAddress(data.gasData.owner) !== normalizeSuiAddress(address));
  if (sponsored) {
    if (execute) throw new AppRequestError("invalid_request", "A sponsored transaction is sent by its sponsor: ask for signTransaction.");
    if (!data.gasData.payment?.length || !data.gasData.budget || !data.gasData.price) {
      throw new AppRequestError("invalid_request", "A sponsored transaction must arrive with its gas already set.");
    }
    const takes = refusedSponsor(tx);
    if (takes) throw new AppRequestError("invalid_request", takes);
    // An address this wallet has paid could be a claim link of its own, which this very signature would open.
    const dealtWith = input.dealtWith ?? ((on: WalletNetwork, from: string, to: string) => hasDealtWith({ network: on }, from, to));
    const known = await dealtWith(network, address, data.gasData.owner!).catch(() => null);
    if (known === null) throw new AppRequestError("invalid_request", "ReeF couldn't check who pays this app's fee, so nothing was signed. Try again in a moment.");
    if (known) throw new AppRequestError("invalid_request", "This app says the fee is paid by an address your wallet has sent money to. Nothing was signed.");
  }
  tx.setSender(address);

  const steps = data.commands.map((c) => {
    const call = (c as { MoveCall?: { package: string; module: string; function: string } }).MoveCall;
    if (call) return shortFn(call.package, call.module, call.function);
    return (c as { $kind?: string }).$kind ?? Object.keys(c)[0] ?? "step";
  });

  const client = input.clientFor(network);
  let bytes: Uint8Array;
  try {
    bytes = await tx.build({ client });
  } catch (e) {
    throw new AppRequestError("simulation_failed", input.explain(e));
  }
  const sim = await client.core.simulateTransaction({ transaction: bytes, include: { effects: true, balanceChanges: true } });
  const done = sim.Transaction ?? sim.FailedTransaction;
  const effects = done?.effects;
  if (sim.$kind !== "Transaction" || !effects?.status.success) {
    throw new AppRequestError("simulation_failed", effects?.status.error?.message ?? "The network refused this transaction when it was tried out.");
  }

  const g = effects.gasUsed;
  const feeMist = sponsored || isGaslessBuilt(tx) ? 0n : BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate);
  const mine = (done?.balanceChanges ?? []).filter((c) => normalizeSuiAddress(c.address) === normalizeSuiAddress(address));
  const changes: AppTxChange[] = [];
  for (const c of mine) {
    let amount = BigInt(c.amount);
    // The fee is shown on its own line, so take it back out of the SUI that leaves.
    if (c.coinType.replace(/^0x0*/, "0x") === "0x2::sui::SUI" && feeMist > 0n) amount += feeMist;
    if (amount === 0n) continue;
    const { label, decimals } = coinLabel(network, c.coinType);
    const abs = amount < 0n ? -amount : amount;
    const shown = decimals === null ? `${abs} units` : formatAmount(abs, decimals, Math.min(decimals, 9), 0);
    changes.push({ label, amount: `${amount < 0n ? "−" : "+"}${shown}`, out: amount < 0n });
  }
  return { network, bytes, changes, steps, sponsored, fee: feeMist > 0n ? formatAmount(feeMist, 9, 6, 0) : null };
}
