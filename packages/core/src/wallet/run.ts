/**
 * Building a transfer, and running what was signed.
 *
 * A weak connection can drop after the network took a transaction and before
 * its answer got back. "Couldn't reach the network, try again" would then be an
 * invitation to pay twice. So a lost answer is never taken for a failure here:
 * the transaction is looked up by its digest, which is known before it is sent,
 * and until its fate is known nothing else is signed. That digest is written
 * down before it leaves, so closing the app on it changes nothing. Both wallets
 * run everything through this (apps/web/lib/wallet.ts, apps/mobile/lib/wallet-actions.ts).
 */
import type { ClientWithCoreApi } from "@mysten/sui/client";
import { TransactionDataBuilder } from "@mysten/sui/transactions";
import { ANSWER_MS } from "../fetch-within";
import { buildSendTx, isGaslessBuilt, type SendParams } from "./index";

// ---- building ---------------------------------------------------------------

/** What the network says of a free transfer that would leave crumbs: all of it must go, or at least 0.01 must stay. */
const CRUMBS = /entire address balance|leave at least/i;

/** The network turned a free transfer down because of the fraction of a cent it would leave behind. */
export const isCrumbsError = (e: unknown): boolean => CRUMBS.test(e instanceof Error ? e.message : String(e));

export interface BuiltTransfer {
  /** exactly what will be signed */
  bytes: Uint8Array;
  gasless: boolean;
  /** network fee in MIST (0 when gasless) */
  fee: bigint;
}

/**
 * Build a transfer and try it out on the network, so that what is later signed
 * is what was tried. Throws what the network said when it would fail.
 */
export async function buildTransfer(client: ClientWithCoreApi, p: SendParams): Promise<BuiltTransfer> {
  let tx = buildSendTx(p);
  let bytes: Uint8Array;
  try {
    bytes = await tx.build({ client });
  } catch (e) {
    if (!isCrumbsError(e)) throw e;
    // The amount is exact (it may be a price), so pay the ordinary fee instead; with no SUI for one, the first reason stands.
    tx = buildSendTx(p);
    tx.setGasPrice((await client.core.getReferenceGasPrice()).referenceGasPrice);
    bytes = await tx.build({ client }).catch(() => {
      throw e;
    });
  }
  const gasless = isGaslessBuilt(tx);
  const sim = await client.core.simulateTransaction({ transaction: bytes, include: { effects: true } });
  const effects = (sim.Transaction ?? sim.FailedTransaction)?.effects;
  if (sim.$kind !== "Transaction" || !effects?.status.success) throw new Error(effects?.status.error?.message ?? "The network rejected this transfer");
  const g = effects.gasUsed;
  const fee = gasless ? 0n : BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate);
  return { bytes, gasless, fee: fee > 0n ? fee : 0n };
}

// ---- running ----------------------------------------------------------------

/** What the network says a transaction did, as much as the wallet's screens need. */
export interface Ran {
  digest: string;
  balanceChanges: { coinType: string; address: string; amount: string }[];
  gasUsed: { computationCost: string; storageCost: string; storageRebate: string } | null;
  /** the network's full account of it, for an app that asked for the transaction */
  effects: Uint8Array | null;
}

/** "absent": the network answers, and has never seen it. "unknown": it can't be asked. */
export type Outcome = { state: "done"; ran: Ran } | { state: "failed"; reason: string | null } | { state: "absent" | "unknown" };

/** The network ran it and it failed. `reason` is the network's own, too technical for a screen. */
export class FailedError extends Error {
  constructor(
    message: string,
    readonly reason: string | null,
  ) {
    super(message);
    this.name = "FailedError";
  }
}

/** Something was signed and its answer got lost. The message says so in words made for the screen. */
export class LostAnswerError extends Error {
  constructor(
    message: string,
    /** the transaction whose answer was lost */
    readonly digest: string,
  ) {
    super(message);
    this.name = "LostAnswerError";
  }
}
/** Nobody can say yet whether it went through. Trying the same thing again is safe: see `runSigned`. */
export class MaybeSentError extends LostAnswerError {}
/**
 * The network answers, and has never seen it. Try these very bytes again, not
 * others for the same thing: should the first ones turn up after all, the same
 * bytes still run only once.
 */
export class NotArrivedError extends LostAnswerError {}
/** Something else sent before this did go through after all. This one wasn't signed. */
export class WentThroughError extends LostAnswerError {}
/** It was confirmed after the time it was good for (`until`), so it wasn't sent. */
export class TooLateError extends Error {}

const INCLUDE = { effects: true, balanceChanges: true } as const;
const LOOK_MS = 6_000;
/** How long the node that is read from has to catch up with what just ran. */
const CATCH_UP_MS = 15_000;

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** `work`, given up on after `ms`. What it asked for is called off too, so it can't arrive later. */
function within<T>(ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("timeout"));
      stop.abort();
    }, ms);
    work(stop.signal)
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

const read = (client: ClientWithCoreApi, digest: string, signal: AbortSignal) => client.core.getTransaction({ digest, include: INCLUDE, signal });
type Answer = Awaited<ReturnType<typeof read>>;

function told({ Transaction: ok, FailedTransaction: not }: Answer): Outcome {
  if (!ok?.effects?.status.success) return { state: "failed", reason: (ok ?? not)?.effects?.status.error?.message ?? null };
  const g = ok.effects.gasUsed;
  return {
    state: "done",
    ran: {
      digest: ok.digest,
      balanceChanges: (ok.balanceChanges ?? []).map((c) => ({ coinType: c.coinType, address: c.address, amount: String(c.amount) })),
      gasUsed: g ? { computationCost: String(g.computationCost), storageCost: String(g.storageCost), storageRebate: String(g.storageRebate) } : null,
      effects: ok.effects.bcs ?? null,
    },
  };
}

/** What became of a transaction, asked by its digest up to `tries` times, a second apart. */
export async function outcomeOf(client: ClientWithCoreApi, digest: string, tries: number, everyMs = 1_000): Promise<Outcome> {
  let last: Outcome = { state: "unknown" };
  for (let i = 0; i < tries; i++) {
    if (i > 0) await pause(everyMs);
    try {
      return told(await within(LOOK_MS, (signal) => read(client, digest, signal)));
    } catch (e) {
      last = { state: (e as { reason?: unknown } | null)?.reason === "notFound" ? "absent" : "unknown" };
    }
  }
  return last;
}

// ---- what was sent and never heard of again ---------------------------------

/** by digest */
type Lost = Record<string, { network: string; what?: string } | null>;
let lost: Lost = {};
let kept: { read(): string | null; write(text: string): void } | null = null;
/** Being sent right now: whoever sends it is still waiting for the answer. */
const underway = new Set<string>();

/** Where this device writes down what was sent, so that it is still known when the app is opened again. */
export function keepLostIn(place: typeof kept): void {
  kept = place;
}

/** Signing out: the next wallet on this device has nothing to do with it. */
export const forgetLost = (): void => note({});

function noted(): Lost {
  try {
    const all = JSON.parse(kept?.read() ?? "null") as unknown;
    if (all && typeof all === "object") return all as Lost;
  } catch {
    /* it can't be read: what this session knows has to do */
  }
  return lost;
}
/** The newest 10: a phone's store takes no more than 2 KB at a time. */
function note(all: Lost): void {
  lost = Object.fromEntries(Object.entries(all).slice(-10));
  try {
    kept?.write(JSON.stringify(lost));
  } catch {
    /* nothing can be kept here: it is known until the app is closed */
  }
}
/**
 * These very bytes were sent and nobody has heard yet what came of them, so
 * they may still arrive: their digest, or null. Whoever has them keeps them for
 * the next try, and builds no others for the same thing.
 */
export function mayArrive(bytes: Uint8Array): string | null {
  const digest = TransactionDataBuilder.getDigestFromBytes(bytes);
  return noted()[digest] ? digest : null;
}
const settle = (digest: string): void => note(Object.fromEntries(Object.entries(noted()).filter(([d]) => d !== digest)));

// ---- signing and sending ----------------------------------------------------

const UNSURE = "We still can't tell whether your last one went through. Check your connection and try again in a moment.";

/** What a connection says when it breaks, as opposed to what the network says when it refuses. */
const NO_ANSWER = /no answer|\bfetch\b|network request failed|network ?error|time(d )?out|operation was aborted|aborterror|load failed|connection|socket|missing (trailers|status|response)/i;
/** Nobody answered: the connection broke, or it took too long. For telling that from an answer that was no. */
export const isNoAnswer = (e: unknown): boolean => NO_ANSWER.test(e instanceof Error ? e.message : String(e));

/**
 * Sign exactly these bytes and run them. `sign` opens the passkey prompt.
 * `failed` is what to say if the network runs the transaction and it fails.
 * `what` is only for something that can't happen twice, such as paying an order:
 * when the answer to an earlier try at it got lost and that try turns out to
 * have worked, it is the answer now, and nothing is signed again.
 * `until` is only for something that is no good after that moment (ms), such as
 * a held rate: a prompt can stay open for minutes, and it isn't sent after that.
 */
export async function runSigned(
  client: ClientWithCoreApi,
  bytes: Uint8Array,
  sign: (bytes: Uint8Array) => Promise<string>,
  { failed, what, until, everyMs = 1_000 }: { failed: string; what?: string; until?: number; everyMs?: number },
): Promise<Ran> {
  const digest = TransactionDataBuilder.getDigestFromBytes(bytes);
  const { network } = client.core;

  /** these very bytes were sent before, and nobody can say what came of it */
  let unsure = false;
  for (const [before, was] of Object.entries(noted())) {
    if (was?.network !== network || underway.has(before)) continue;
    const now = await outcomeOf(client, before, 2, everyMs);
    if (now.state === "unknown" && before !== digest) throw new MaybeSentError(UNSURE, before);
    if (now.state === "unknown" || (now.state === "absent" && before === digest)) {
      // The very same bytes can only ever run once, so they may be sent again. They stay written down until it is known what came of them.
      unsure = now.state === "unknown";
      continue;
    }
    settle(before);
    // Signed again, they would only fail again.
    if (now.state === "failed" && before === digest) throw new FailedError(failed, now.reason);
    if (now.state !== "done") continue;
    if (before === digest || (what !== undefined && was.what === what)) return now.ran;
    throw new WentThroughError("The one you sent before this did go through after all. Look at your activity, then try again if you want this one too.", before);
  }

  const inTime = () => {
    if (until === undefined || Date.now() <= until) return;
    if (unsure) throw new MaybeSentError(UNSURE, digest);
    throw new TooLateError("Time ran out before this was confirmed, so nothing was sent.");
  };
  inTime();
  const signature = await sign(bytes);
  inTime();

  // Before it leaves: an app that is closed while it waits still knows what to ask about when it is opened again.
  note({ ...noted(), [digest]: { network, what } });
  underway.add(digest);
  try {
    let answer: Answer;
    try {
      answer = await within(ANSWER_MS, (signal) => client.core.executeTransaction({ transaction: bytes, signatures: [signature], include: INCLUDE, signal }));
    } catch (e) {
      const noAnswer = isNoAnswer(e);
      const now = await outcomeOf(client, digest, noAnswer ? 10 : 3, everyMs);
      if (now.state === "done" || now.state === "failed" || (now.state === "absent" && !noAnswer)) settle(digest);
      if (now.state === "done") return now.ran;
      if (now.state === "failed") throw new FailedError(failed, now.reason);
      // Refused, and the network said why.
      if (now.state === "absent" && !noAnswer) throw e;
      // It stays written down (another tab may have crossed it out meanwhile), and is looked up once more before anything else is signed, whatever the network says now.
      note({ ...noted(), [digest]: { network, what } });
      if (now.state === "absent") throw new NotArrivedError("That didn't reach the network, so nothing was sent. Try again.", digest);
      throw new MaybeSentError("The connection dropped before the network answered, so this may have gone through. Look at your activity before you try again.", digest);
    }
    settle(digest);
    const outcome = told(answer);
    // The rest of the app reads from a node that may be a moment behind.
    await client.core.waitForTransaction({ digest, timeout: CATCH_UP_MS }).catch(() => undefined);
    if (outcome.state !== "done") throw new FailedError(failed, outcome.state === "failed" ? outcome.reason : null);
    return outcome.ran;
  } finally {
    underway.delete(digest);
  }
}
