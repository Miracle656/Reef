/**
 * SERVER-ONLY. What inviters earn (CLAUDE.md D-33): a quarter of ReeF's fee on
 * the swaps of whoever made a wallet through their link, for six months.
 *
 * Every swap pays that quarter into the inviters' wallet, whoever makes it
 * (`wallet/fee.ts`). Whose it is gets worked out here:
 *
 *   read    the chain is read for what came into that wallet, oldest first, and
 *           each fee is written down once, for the invite that brought whoever
 *           swapped, or for nobody
 *   owed    what was earned, less what was paid out
 *   pay     a transfer is signed, written down, and only then sent
 *
 * What nobody is owed is ReeF's, and is passed on to ReeF's own wallet.
 *
 * Money is never paid twice for the same thing. A payout that was signed counts
 * as paid until the network says it failed, or it has run out without having
 * run; until then the same bytes are sent again, and they can only run once.
 */
import type { ClientWithCoreApi } from "@mysten/sui/client";
import { Transaction, TransactionDataBuilder } from "@mysten/sui/transactions";
import { fromBase64, normalizeStructTag, normalizeSuiAddress, toBase64 } from "@mysten/sui/utils";
import { fetchWithin } from "../fetch-within";
import { INVITER_PART, buildTransfer, getWalletBalances, minSendAmount, outcomeOf, type FeeWallets, type WalletCoin } from "../wallet/index";
import type { Amounts, EarningsStore, FeeRow, PayoutRow } from "./earnings-store";
import { EARNS_FOR_MS, joinedWallet } from "./index";
import type { InviteStore } from "./store";

// ---- reading the chain ------------------------------------------------------------

/** A transaction that touched the inviters' wallet. */
export interface ChainFee {
  digest: string;
  sender: string | null;
  checkpoint: number;
  atMs: number;
  /** the inviters' part of a swap's fee, by coin; empty when it paid none */
  shares: Amounts;
}

/** The next transactions after a checkpoint, oldest first. `next` is where the rest starts, or null when that was all. */
export type ReadFees = (after: number | null, cursor: string | null) => Promise<{ found: ChainFee[]; next: string | null }>;

// The service allows only so many balance lookups per request: 20 transactions fit.
const QUERY = `query Fees($to: SuiAddress!, $since: UInt53, $after: String) {
  transactions(first: 20, after: $after, filter: { affectedAddress: $to, afterCheckpoint: $since }) {
    pageInfo { endCursor hasNextPage }
    nodes { digest sender { address } effects { status timestamp checkpoint { sequenceNumber } balanceChanges { nodes { owner { address } amount coinType { repr } } } } }
  }
}`;

interface RawFee {
  digest: string;
  sender?: { address?: string | null } | null;
  effects?: {
    status?: string | null;
    timestamp?: string | null;
    checkpoint?: { sequenceNumber?: number | string | null } | null;
    balanceChanges?: { nodes?: { owner?: { address?: string | null } | null; amount?: string | null; coinType?: { repr?: string | null } | null }[] | null } | null;
  } | null;
}

/**
 * Whether a coin has this type, going by what the service calls it. Anybody can
 * mint a coin of `u64` or of a vector and send it here. Those can't be taken
 * apart as a coin's type, and must not stop the reading of everybody's fees.
 */
function isOf(coin: WalletCoin, type: string): boolean {
  try {
    return normalizeStructTag(type) === normalizeStructTag(coin.type);
  } catch {
    return false;
  }
}

/**
 * What a transaction paid for inviters. It has to look like a swap's fee: for
 * the inviters' part, ReeF got its own three. So nobody can pass money through
 * the inviters' wallet and have it handed on to somebody.
 */
export function feeFrom(raw: RawFee, wallets: FeeWallets, coins: readonly WalletCoin[]): ChainFee {
  const e = raw.effects;
  const checkpoint = Number(e?.checkpoint?.sequenceNumber ?? NaN);
  const atMs = Date.parse(e?.timestamp ?? "");
  // Something is missing from the answer: it is asked again later, so no fee is passed over.
  if (!e?.status || !e.balanceChanges?.nodes || !Number.isSafeInteger(checkpoint) || !Number.isFinite(atMs)) throw new Error(`invite fees: the service's answer about ${raw.digest} isn't whole`);
  const sender = raw.sender?.address ? normalizeSuiAddress(raw.sender.address) : null;
  const shares: Amounts = {};
  if (e.status === "SUCCESS" && sender !== normalizeSuiAddress(wallets.inviters)) {
    const got = (who: string, coin: WalletCoin) =>
      e.balanceChanges!.nodes!.reduce((sum, c) => {
        const mine = c.owner?.address && c.coinType?.repr && c.amount && normalizeSuiAddress(c.owner.address) === normalizeSuiAddress(who) && isOf(coin, c.coinType.repr);
        return mine ? sum + BigInt(c.amount!) : sum;
      }, 0n);
    for (const coin of coins) {
      const forInviters = got(wallets.inviters, coin);
      const most = got(wallets.reef, coin) / (INVITER_PART - 1n);
      const share = forInviters < most ? forInviters : most;
      if (share > 0n) shares[coin.symbol] = share;
    }
  }
  return { digest: raw.digest, sender, checkpoint, atMs, shares };
}

/** Sui's public GraphQL service, on one network. */
interface Service {
  network: string;
  fetch?: typeof fetch;
}

async function ask<T>(service: Service, query: string, variables: object): Promise<T> {
  const res = await fetchWithin(
    8_000,
    `https://graphql.${service.network}.sui.io/graphql`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }) },
    service.fetch,
  );
  if (!res.ok) throw new Error(`invite fees: the service answered ${res.status}`);
  const body = (await res.json()) as { data?: T | null; errors?: { message?: string }[] };
  if (!body.data || body.errors?.length) throw new Error(`invite fees: ${body.errors?.[0]?.message ?? "no answer"}`);
  return body.data;
}

/** Read fees off the chain. */
export function createFeeReader(source: Service & { wallets: FeeWallets; coins: readonly WalletCoin[] }): ReadFees {
  const to = normalizeSuiAddress(source.wallets.inviters);
  return async (since, after) => {
    const { transactions: page } = await ask<{ transactions?: { pageInfo?: { endCursor?: string | null; hasNextPage?: boolean | null } | null; nodes?: RawFee[] | null } | null }>(source, QUERY, { to, since, after });
    if (!page?.nodes) throw new Error("invite fees: no answer");
    return { found: page.nodes.map((n) => feeFrom(n, source.wallets, source.coins)), next: page.pageInfo?.hasNextPage && page.pageInfo.endCursor ? page.pageInfo.endCursor : null };
  };
}

/** What became of a transaction. `ran` is null when it never did, up to `epoch`. */
export type LookUp = (digest: string) => Promise<{ ran: "paid" | "void" | null; epoch: bigint }>;

/** Look transactions up where none is ever forgotten. A node forgets them after some weeks, and then says it never saw them. */
export function createLookUp(service: Service): LookUp {
  return async (digest) => {
    const { epoch, transaction } = await ask<{ epoch?: { epochId?: number | string | null } | null; transaction?: { effects?: { status?: string | null } | null } | null }>(
      service,
      `query Became($digest: String!) { epoch { epochId } transaction(digest: $digest) { effects { status } } }`,
      { digest },
    );
    const status = transaction?.effects?.status;
    if (epoch?.epochId == null || (transaction && !status)) throw new Error(`invite fees: the service's answer about ${digest} isn't whole`);
    return { ran: !transaction ? null : status === "SUCCESS" ? "paid" : "void", epoch: BigInt(epoch.epochId) };
  };
}

// ---- paying -----------------------------------------------------------------------

export interface SignedPayout {
  digest: string;
  /** what it really pays: a hair less than was asked when the rest would be too small to stay behind */
  amount: bigint;
  /** base64 */
  bytes: string;
  signature: string;
}

export interface Payer {
  /** Build a free transfer, try it out on the network, and sign it. Nothing is sent. Null when it can't be made right now. */
  sign(coin: WalletCoin, amount: bigint, to: string): Promise<SignedPayout | null>;
  /** Send it, unless it has arrived already, and say what became of it. "sent": nobody can say yet. */
  send(payout: Pick<SignedPayout, "digest" | "bytes" | "signature">): Promise<"paid" | "void" | "sent">;
}

/** Whoever can sign for the inviters' wallet. */
export interface PotSigner {
  toSuiAddress(): string;
  signTransaction(bytes: Uint8Array): Promise<{ signature: string }>;
}

/** The last epoch a transaction can still run in; null when it never runs out, or doesn't say so in a way known here. */
function lastEpoch(bytes: Uint8Array): bigint | null {
  const until = Transaction.from(bytes).getData().expiration;
  const last = until?.$kind === "Validity" ? until.Validity.maxEpoch : until?.$kind === "ValidDuring" ? until.ValidDuring.maxEpoch : until?.$kind === "Epoch" ? until.Epoch : null;
  return last == null ? null : BigInt(last);
}

/**
 * How much of `amount` a free transfer can pay from a balance of `there`: a hair
 * less when the rest would be under `least`, because the network doesn't let
 * that little stay behind. 0 when there isn't enough.
 */
export function payable(there: bigint, amount: bigint, least: bigint): bigint {
  if (there < amount) return 0n;
  const pays = there === amount || there - amount >= least ? amount : there - least;
  return pays >= least ? pays : 0n;
}

export function createPayer(client: ClientWithCoreApi, signer: PotSigner, lookUp: LookUp, everyMs = 1_000): Payer {
  const from = normalizeSuiAddress(signer.toSuiAddress());
  return {
    async sign(coin, amount, to) {
      const [balance] = await getWalletBalances(client, from, [coin]);
      const pays = payable(balance!.inAddressBalance, amount, minSendAmount(coin));
      if (pays === 0n) return null;
      const built = await buildTransfer(client, { sender: from, coin, amount: pays, recipient: to });
      // Only what runs out can be given up on, and paid again.
      if (!built.gasless || lastEpoch(built.bytes) === null) throw new Error("invite payout: it wouldn't be free, or would never run out");
      const { signature } = await signer.signTransaction(built.bytes);
      return { digest: TransactionDataBuilder.getDigestFromBytes(built.bytes), amount: pays, bytes: toBase64(built.bytes), signature };
    },
    async send({ digest, bytes, signature }) {
      const became = async (tries: number) => {
        const { state } = await outcomeOf(client, digest, tries, everyMs);
        return state === "done" ? "paid" : state === "failed" ? "void" : state;
      };
      const before = await became(1);
      if (before === "paid" || before === "void") return before;
      const transaction = fromBase64(bytes);
      const last = lastEpoch(transaction);
      const epoch = await client.core.getCurrentSystemState().then(
        (now) => BigInt(now.systemState.epoch),
        () => null,
      );
      if (last !== null && epoch !== null && epoch > last) {
        // It can't run any more. Whether it did is for whoever forgets nothing to say, a whole epoch later.
        const kept = await lookUp(digest).catch(() => null);
        if (kept?.ran) return kept.ran;
        return before === "absent" && kept && kept.epoch > last + 1n ? "void" : "sent";
      }
      try {
        await client.core.executeTransaction({ transaction, signatures: [signature], signal: AbortSignal.timeout(15_000) });
      } catch {
        /* what matters is what became of it */
      }
      const after = await became(5);
      return after === "paid" || after === "void" ? after : "sent";
    },
  };
}

// ---- who earned what --------------------------------------------------------------

/** In base units of a dollar, both kinds together. */
export interface Earned {
  /** all of it, ever */
  earned: bigint;
  /** can be collected now */
  ready: bigint;
  /** was collected and hasn't arrived yet */
  coming: bigint;
}

export interface EarningsDeps {
  store: EarningsStore;
  invites: Pick<InviteStore, "joinsOf">;
  readFees: ReadFees;
  /** null: what is earned can be read, and not paid out */
  payer: Payer | null;
  /** ReeF's own wallet, for what no inviter is owed */
  reef: string;
  /** the dollars fees are paid in */
  coins: readonly WalletCoin[];
  now?: () => number;
  /** something went wrong that nobody has to be told about on a screen */
  note?: (what: string, error: unknown) => void;
  /** how long an answer waits for the chain to be read */
  waitMs?: number;
}

export interface Earnings {
  of(code: string): Promise<Earned>;
  /** Pay `code` what it is owed, to `to`. Whoever asks has shown that this wallet's invite it is. Null when payouts are off. */
  collect(code: string, to: string): Promise<(Earned & { paid: bigint }) | null>;
  /**
   * Read on, see payouts through that were cut off halfway, and pass on to ReeF
   * what no inviter is owed, once it is worth a transfer. For after somebody was
   * answered.
   */
  passOn(): Promise<void>;
}

/** The chain isn't read more often than this. */
const READ_EVERY_MS = 20_000;
/** Reading stops here, and goes on from there the next time. Nobody waits for it that long, and a server is cut off after 60 seconds. */
const READ_FOR_MS = 40_000;
/** Whoever is waiting for an answer gets what is known after this long. */
const WAIT_MS = 3_000;
/** Who ReeF's own payouts are written down for. No invite's code is this short. */
const REEF = "reef";
/** What no inviter is owed is passed on from 5 dollars up. */
const PASS_ON_FROM = 5_000_000n;

const total = (amounts: Amounts): bigint => Object.values(amounts).reduce((sum, a) => sum + a, 0n);

export function createEarnings({ store, invites, readFees, payer, reef, coins, now = Date.now, note = () => {}, waitMs = WAIT_MS }: EarningsDeps): Earnings {
  let lastRead = -Infinity;
  let reading: Promise<void> | null = null;

  /** Write down the fees that came in since the last time. What can't be read now is read later: the money is safe in the wallet. */
  function catchUp(): Promise<void> {
    if (reading) return reading;
    if (now() - lastRead < READ_EVERY_MS) return Promise.resolve();
    reading = readOn()
      .catch((e) => {
        lastRead = now();
        note("reading fees", e);
      })
      .finally(() => {
        reading = null;
      });
    return reading;
  }

  /** The same, for somebody who is waiting: a slow answer from the chain is left to be read behind their back (`passOn` sees it through). */
  const catchUpSoon = () =>
    new Promise<void>((done) => {
      const timer = setTimeout(done, waitMs);
      void catchUp().finally(() => {
        clearTimeout(timer);
        done();
      });
    });

  /** Where this server is in the middle of reading. */
  let place: { after: number | null; cursor: string | null } | null = null;

  /**
   * Go on from this server's own place, or else from what is written down: the
   * start of the newest checkpoint there, because not all of it may have been
   * read. That start alone wouldn't get past a checkpoint that takes longer to
   * read than there is time for, and anybody can fill one with tiny transfers.
   */
  async function readOn(): Promise<void> {
    const stopAt = now() + READ_FOR_MS;
    let at = place;
    if (!at) {
      const newest = await store.readTo();
      at = { after: newest === null || newest === 0 ? null : newest - 1, cursor: null };
    }
    // Kept only once it has been read on from: a place the service no longer knows is let go.
    place = null;
    for (;;) {
      const { found, next } = await readFees(at.after, at.cursor);
      await store.addFees(await rowsFor(found));
      if (!next) break;
      place = at = { after: at.after, cursor: next };
      if (now() > stopAt) return;
    }
    place = null;
    lastRead = now();
  }

  async function rowsFor(found: readonly ChainFee[]): Promise<FeeRow[]> {
    const paying = found.filter((f) => f.sender !== null && total(f.shares) > 0n);
    const walletOf = new Map(await Promise.all(paying.map(async (f) => [f.digest, await joinedWallet(f.sender!)] as const)));
    const joins = await invites.joinsOf([...new Set(walletOf.values())]);
    return found.flatMap((f, i): FeeRow[] => {
      const join = joins.get(walletOf.get(f.digest) ?? "");
      const code = join && f.atMs >= join.createdAtMs && f.atMs < join.createdAtMs + EARNS_FOR_MS ? join.code : null;
      const rows = Object.entries(f.shares).map(([coin, share]) => ({ digest: f.digest, coin, code, share, checkpoint: f.checkpoint, atMs: f.atMs }));
      // The last one is always written down, so that the next reading starts from it.
      if (rows.length === 0 && i === found.length - 1) return [{ digest: f.digest, coin: coins[0]!.symbol, code: null, share: 0n, checkpoint: f.checkpoint, atMs: f.atMs }];
      return rows;
    });
  }

  /** What `code` is owed in each coin. */
  async function owedTo(code: string) {
    const [earned, out] = await Promise.all([store.earned(code === REEF ? null : code), store.paidOut(code)]);
    const owed = coins.map((coin) => ({ coin, amount: (earned[coin.symbol] ?? 0n) - (out[coin.symbol]?.amount ?? 0n), nth: out[coin.symbol]?.count ?? 0 }));
    return { earned: total(earned), owed };
  }

  async function of(code: string): Promise<Earned> {
    const [{ earned, owed }, open] = await Promise.all([owedTo(code), store.open(code)]);
    return {
      earned,
      ready: owed.reduce((sum, o) => (o.amount >= minSendAmount(o.coin) ? sum + o.amount : sum), 0n),
      coming: open.reduce((sum, p) => sum + p.amount, 0n),
    };
  }

  /** Send payouts once more that nobody knows the end of yet. Gives back what arrived. */
  async function finish(by: Payer, open: readonly PayoutRow[]): Promise<bigint> {
    let paid = 0n;
    for (const p of open) {
      const became = await by.send(JSON.parse(p.signed) as SignedPayout);
      if (became !== "sent") await store.settle(p.id, became);
      if (became === "paid") paid += p.amount;
    }
    return paid;
  }

  /** Settle what was sent before, then pay what is owed on top of it. Gives back what arrived. */
  async function pay(by: Payer, code: string, to: string, from: bigint): Promise<bigint> {
    let paid = await finish(by, await store.open(code));
    for (const { coin, amount, nth } of (await owedTo(code)).owed) {
      if (amount < from || amount < minSendAmount(coin)) continue;
      let signed: SignedPayout | null;
      try {
        signed = await by.sign(coin, amount, to);
        if (!signed) throw new Error("the inviters' wallet is short right now");
      } catch (e) {
        // Nothing was sent, and it is owed as before. The other dollar can still be paid.
        note(`paying ${coin.symbol}`, e);
        continue;
      }
      const id = `${code}:${coin.symbol}:${nth}`;
      const { digest, bytes, signature } = signed;
      // Written down before it leaves. If that id is taken, another request is paying this very money.
      if (!(await store.addPayout({ id, code, coin: coin.symbol, amount: signed.amount, digest, signed: JSON.stringify({ digest, bytes, signature }), state: "sent", createdAtMs: now() }))) continue;
      const became = await by.send(signed);
      if (became !== "sent") await store.settle(id, became);
      if (became === "paid") paid += signed.amount;
    }
    return paid;
  }

  return {
    async of(code) {
      await catchUpSoon();
      return of(code);
    },
    async collect(code, to) {
      if (!payer) return null;
      await catchUpSoon();
      const paid = await pay(payer, code, to, 0n);
      return { ...(await of(code)), paid };
    },
    async passOn() {
      await catchUp();
      if (!payer) return;
      await finish(payer, await store.openForAnyone());
      await pay(payer, REEF, reef, PASS_ON_FROM);
    },
  };
}
