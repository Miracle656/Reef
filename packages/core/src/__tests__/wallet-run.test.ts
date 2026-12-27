import { afterEach, describe, expect, it, vi } from "vitest";
import { Transaction, TransactionDataBuilder } from "@mysten/sui/transactions";
import { wallet } from "../index";

type Client = Parameters<typeof wallet.runSigned>[0];

const ME = "0x" + "a".repeat(64);
const YOU = "0x" + "b".repeat(64);
const USDC = wallet.walletConfig("mainnet").coins.find((c) => c.symbol === "USDC")!;

let made = 0;
/** Bytes nothing else in this file uses: what was lost is remembered between tests, as it is between screens. */
const newBytes = () => new Uint8Array([7, ++made, made >> 8]);
const digestOf = (bytes: Uint8Array) => TransactionDataBuilder.getDigestFromBytes(bytes);

/** Where an app writes down what was lost: outlives everything the app holds in its memory. */
function notebook() {
  let text: string | null = null;
  return { read: () => text, write: (t: string) => void (text = t) };
}

/** The network's answer about a transaction. */
const ran = (digest: string, success = true) => {
  const t = { digest, effects: { bcs: new Uint8Array([9]), status: { success, error: success ? null : { message: "MoveAbort 12" } }, gasUsed: { computationCost: "0", storageCost: "0", storageRebate: "0", nonRefundableStorageFee: "0" } }, balanceChanges: [{ coinType: USDC.type, address: YOU, amount: "5000000" }] };
  return success ? { $kind: "Transaction", Transaction: t } : { $kind: "FailedTransaction", FailedTransaction: t };
};
const dropped = () => Promise.reject(new Error("fetch failed"));
const neverSeen = () => Promise.reject(Object.assign(new Error("Transaction not found"), { reason: "notFound" }));

function network(p: { name?: string; execute?: (bytes: Uint8Array, signal?: AbortSignal) => Promise<unknown>; look?: (digest: string) => Promise<unknown> }) {
  const execute = vi.fn(p.execute ?? ((bytes: Uint8Array) => Promise.resolve(ran(digestOf(bytes)))));
  const look = vi.fn(p.look ?? neverSeen);
  const client = {
    core: {
      network: p.name ?? "mainnet",
      executeTransaction: ({ transaction, signal }: { transaction: Uint8Array; signal?: AbortSignal }) => execute(transaction, signal),
      getTransaction: ({ digest }: { digest: string }) => look(digest),
      waitForTransaction: () => Promise.resolve({}),
    },
  } as unknown as Client;
  return { client, execute, look };
}
const prompt = () => vi.fn(async () => "signature");
const words = (what?: string) => ({ failed: "It failed. Nothing moved.", what, everyMs: 1 });

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  // Settle whatever a test left lost: the network never saw any of it.
  await wallet.runSigned(network({}).client, newBytes(), prompt(), words());
});

describe("running what was signed", () => {
  it("says what the network did", async () => {
    const bytes = newBytes();
    const { client, look } = network({});
    const done = await wallet.runSigned(client, bytes, prompt(), words());
    expect(done).toEqual({ digest: digestOf(bytes), balanceChanges: [{ coinType: USDC.type, address: YOU, amount: "5000000" }], gasUsed: { computationCost: "0", storageCost: "0", storageRebate: "0" }, effects: new Uint8Array([9]) });
    expect(look).not.toHaveBeenCalled();
  });

  it("says so when the network runs it and it fails", async () => {
    const { client } = network({ execute: (b) => Promise.resolve(ran(digestOf(b), false)) });
    const e = await wallet.runSigned(client, newBytes(), prompt(), words()).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(wallet.FailedError);
    expect(e).toMatchObject({ message: "It failed. Nothing moved.", reason: "MoveAbort 12" });
  });

  it("sends nothing when the prompt is closed", async () => {
    const { client, execute } = network({});
    const closed = new Error("closed");
    await expect(wallet.runSigned(client, newBytes(), () => Promise.reject(closed), words())).rejects.toBe(closed);
    expect(execute).not.toHaveBeenCalled();
  });

  it("repeats the network's own reason when it refuses, soon", async () => {
    const { client, look } = network({ execute: () => Promise.reject(new Error("Invalid withdraw reservation: MoveAbort")) });
    await expect(wallet.runSigned(client, newBytes(), prompt(), words())).rejects.toThrow("Invalid withdraw reservation");
    expect(look).toHaveBeenCalledTimes(3);
    // Refused is not lost: the next one isn't held up by it.
    const after = network({});
    await wallet.runSigned(after.client, newBytes(), prompt(), words());
    expect(after.look).not.toHaveBeenCalled();
  });
});

describe("when the answer gets lost", () => {
  it("is a success if the network has it", async () => {
    const bytes = newBytes();
    let asked = 0;
    const { client } = network({ execute: dropped, look: (d) => (++asked < 4 ? neverSeen() : Promise.resolve(ran(d))) });
    expect((await wallet.runSigned(client, bytes, prompt(), words())).digest).toBe(digestOf(bytes));
  });

  it("is a failure if the network ran it and it failed", async () => {
    const { client } = network({ execute: dropped, look: (d) => Promise.resolve(ran(d, false)) });
    await expect(wallet.runSigned(client, newBytes(), prompt(), words())).rejects.toThrow("It failed. Nothing moved.");
  });

  it("says that nothing was sent when the network never saw it, and which bytes to try again", async () => {
    const bytes = newBytes();
    const { client, look } = network({ execute: dropped });
    const e = await wallet.runSigned(client, bytes, prompt(), words()).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(wallet.NotArrivedError);
    expect(e).toMatchObject({ digest: digestOf(bytes) });
    expect([wallet.mayArrive(bytes), wallet.mayArrive(newBytes())]).toEqual([digestOf(bytes), null]);
    expect((e as Error).message).toContain("nothing was sent");
    expect(look).toHaveBeenCalledTimes(10);
  });

  it("calls the request back when the time is up, so it can't arrive later", async () => {
    vi.useFakeTimers();
    let asked: AbortSignal | undefined;
    const { client } = network({ execute: (_, signal) => new Promise(() => void (asked = signal)), look: (d) => Promise.resolve(ran(d)) });
    const done = wallet.runSigned(client, newBytes(), prompt(), words());
    await vi.advanceTimersByTimeAsync(29_000);
    expect(asked?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(asked?.aborted).toBe(true);
    await done;
  });

  it("asks what became of it when the network doesn't answer at all", async () => {
    vi.useFakeTimers();
    const bytes = newBytes();
    const { client } = network({ execute: () => new Promise(() => undefined), look: (d) => Promise.resolve(ran(d)) });
    const done = wallet.runSigned(client, bytes, prompt(), words());
    await vi.advanceTimersByTimeAsync(31_000);
    expect((await done).digest).toBe(digestOf(bytes));
  });

  /** Sent, and neither the answer nor a look at it gets through. */
  async function lose(what?: string) {
    const bytes = newBytes();
    const { client } = network({ execute: dropped, look: dropped });
    const e = await wallet.runSigned(client, bytes, prompt(), words(what)).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(wallet.MaybeSentError);
    expect(e).toMatchObject({ digest: digestOf(bytes) });
    expect((e as Error).message).toContain("may have gone through");
    return bytes;
  }

  it("an order is never paid twice: the first try is the answer", async () => {
    const first = await lose("cashout:1");
    const { client, execute } = network({ look: (d) => Promise.resolve(ran(d)) });
    const sign = prompt();
    // Built afresh, so other bytes.
    const done = await wallet.runSigned(client, newBytes(), sign, words("cashout:1"));
    expect(done.digest).toBe(digestOf(first));
    expect(sign).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("something else is held back once, with the reason, and then runs", async () => {
    const first = await lose();
    const { client, execute } = network({ look: (d) => Promise.resolve(ran(d)) });
    const next = newBytes();
    const sign = prompt();
    const e = await wallet.runSigned(client, next, sign, words()).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(wallet.WentThroughError);
    expect((e as Error).message).toContain("did go through after all");
    expect(e).toMatchObject({ digest: digestOf(first) });
    expect(sign).not.toHaveBeenCalled();
    expect((await wallet.runSigned(client, next, sign, words())).digest).toBe(digestOf(next));
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("nothing else is signed while its fate can't be asked, but the very same bytes may be sent again", async () => {
    const first = await lose("cashout:2");
    const sign = prompt();
    const away = network({ look: dropped });
    await expect(wallet.runSigned(away.client, newBytes(), sign, words("cashout:2"))).rejects.toThrow("still can't tell");
    expect(sign).not.toHaveBeenCalled();
    expect((await wallet.runSigned(away.client, first, sign, words("cashout:2"))).digest).toBe(digestOf(first));
    expect(sign).toHaveBeenCalledTimes(1);
    // Settled now: another one isn't held up by it.
    const { client, look } = network({});
    await wallet.runSigned(client, newBytes(), sign, words());
    expect(look).not.toHaveBeenCalled();
  });

  it("keeps the very same bytes for the next try, whatever a prompt closed on them says", async () => {
    const bytes = await lose("order:4");
    const close = () => Promise.reject(new Error("closed"));
    // The network can't be asked, and then has never seen it: it may still turn up.
    for (const client of [network({ look: dropped }).client, network({}).client]) {
      await expect(wallet.runSigned(client, bytes, close, words("order:4"))).rejects.toThrow("closed");
      expect(wallet.mayArrive(bytes)).toBe(digestOf(bytes));
    }
    await wallet.runSigned(network({}).client, bytes, prompt(), words("order:4"));
    expect(wallet.mayArrive(bytes)).toBeNull();
  });

  it("doesn't have them signed again when they ran and failed", async () => {
    const bytes = await lose();
    const sign = prompt();
    await expect(wallet.runSigned(network({ look: (d) => Promise.resolve(ran(d, false)) }).client, bytes, sign, words())).rejects.toBeInstanceOf(wallet.FailedError);
    expect(sign).not.toHaveBeenCalled();
    expect(wallet.mayArrive(bytes)).toBeNull();
  });

  it("one lost on another network is no business of this one", async () => {
    await lose();
    const { client, look } = network({ name: "testnet" });
    await wallet.runSigned(client, newBytes(), prompt(), words());
    expect(look).not.toHaveBeenCalled();
  });

  it("one the network never saw doesn't stand in the way", async () => {
    await lose("cashout:3");
    const { client } = network({});
    const next = newBytes();
    expect((await wallet.runSigned(client, next, prompt(), words("cashout:3"))).digest).toBe(digestOf(next));
  });
});

describe("when the app is closed on it", () => {
  afterEach(() => {
    wallet.forgetLost();
    wallet.keepLostIn(null);
  });

  it("still knows of it when it is opened again, and pays an order once", async () => {
    const kept = notebook();
    wallet.keepLostIn(kept);
    const first = newBytes();
    // Closed while it waits for the answer: nothing after this ever runs.
    void wallet.runSigned(network({ execute: () => new Promise(() => undefined) }).client, first, prompt(), words("order:1"));
    await vi.waitFor(() => expect(kept.read()).toContain(digestOf(first)));

    // Opened again, with nothing in its memory.
    vi.resetModules();
    const { wallet: again } = await import("../index");
    again.keepLostIn(kept);
    const sign = prompt();
    const { client, execute } = network({ look: (d) => Promise.resolve(ran(d)) });
    expect((await again.runSigned(client, newBytes(), sign, words("order:1"))).digest).toBe(digestOf(first));
    expect(sign).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(kept.read()).toBe("{}");
  });

  it("writes nothing down for a prompt that was closed, and leaves nothing behind when it went well or was refused", async () => {
    const kept = notebook();
    const write = vi.spyOn(kept, "write");
    wallet.keepLostIn(kept);
    await wallet.runSigned(network({}).client, newBytes(), () => Promise.reject(new Error("closed")), words()).catch(() => undefined);
    expect(write).not.toHaveBeenCalled();
    await wallet.runSigned(network({}).client, newBytes(), prompt(), words());
    expect(kept.read()).toBe("{}");
    await wallet.runSigned(network({ execute: () => Promise.reject(new Error("Invalid withdraw reservation")) }).client, newBytes(), prompt(), words()).catch(() => undefined);
    expect(kept.read()).toBe("{}");
  });

  it("isn't held up by one that is still being sent", async () => {
    wallet.keepLostIn(notebook());
    let answer: (v: unknown) => void = () => undefined;
    const slow = newBytes();
    const first = wallet.runSigned(network({ execute: () => new Promise((r) => (answer = r)) }).client, slow, prompt(), words());
    const { client, look } = network({});
    await wallet.runSigned(client, newBytes(), prompt(), words());
    expect(look).not.toHaveBeenCalled();
    answer(ran(digestOf(slow)));
    expect((await first).digest).toBe(digestOf(slow));
  });

  it("isn't stopped by something in there that makes no sense", async () => {
    for (const odd of ['{"a":null,"b":7}', "[1]", "7", "nonsense"]) {
      wallet.keepLostIn({ read: () => odd, write: () => undefined });
      expect((await wallet.runSigned(network({}).client, newBytes(), prompt(), words())).digest).toBeTruthy();
    }
  });

  it("works where nothing can be kept", async () => {
    const no = () => {
      throw new Error("blocked");
    };
    wallet.keepLostIn({ read: no, write: no });
    expect((await wallet.runSigned(network({}).client, newBytes(), prompt(), words())).digest).toBeTruthy();
  });

  it("forgets when it is told to", async () => {
    const kept = notebook();
    wallet.keepLostIn(kept);
    await wallet.runSigned(network({ execute: dropped, look: dropped }).client, newBytes(), prompt(), words()).catch(() => undefined);
    expect(kept.read()).not.toBe("{}");
    wallet.forgetLost();
    const { client, look } = network({});
    await wallet.runSigned(client, newBytes(), prompt(), words());
    expect(look).not.toHaveBeenCalled();
  });
});

describe("something that is only good until a moment", () => {
  it("isn't sent when it was confirmed too late, or asked about", async () => {
    vi.useFakeTimers();
    const { client, execute } = network({});
    const slow = () => new Promise<string>((r) => setTimeout(() => r("signature"), 60_000));
    const late = wallet.runSigned(client, newBytes(), slow, { ...words(), until: Date.now() + 50_000 }).catch((x: unknown) => x);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await late).toBeInstanceOf(wallet.TooLateError);
    const sign = prompt();
    await expect(wallet.runSigned(client, newBytes(), sign, { ...words(), until: Date.now() - 1 })).rejects.toBeInstanceOf(wallet.TooLateError);
    expect(sign).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("is sent in time", async () => {
    const { client, execute } = network({});
    await wallet.runSigned(client, newBytes(), prompt(), { ...words(), until: Date.now() + 60_000 });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("never says that nothing was sent while an earlier try of it can't be asked about", async () => {
    const bytes = newBytes();
    const away = network({ execute: dropped, look: dropped });
    await wallet.runSigned(away.client, bytes, prompt(), words()).catch(() => undefined);
    await expect(wallet.runSigned(away.client, bytes, prompt(), { ...words(), until: Date.now() - 1 })).rejects.toBeInstanceOf(wallet.MaybeSentError);
  });

  it("is the answer all the same when the earlier try had gone through", async () => {
    const bytes = newBytes();
    await wallet.runSigned(network({ execute: dropped, look: dropped }).client, bytes, prompt(), words("cashout:9")).catch(() => undefined);
    const { client } = network({ look: (d) => Promise.resolve(ran(d)) });
    expect((await wallet.runSigned(client, bytes, prompt(), { ...words("cashout:9"), until: Date.now() - 1 })).digest).toBe(digestOf(bytes));
  });
});

describe("building a transfer", () => {
  const p = { sender: ME, coin: USDC, amount: 20_000_000n, recipient: YOU };
  const free = { core: { simulateTransaction: () => Promise.resolve(ran("x")), getReferenceGasPrice: () => Promise.resolve({ referenceGasPrice: "1000" }) } } as unknown as Client;
  const crumbs = "Gasless transfer must send the entire address balance or leave at least 10000";

  it("pays the ordinary fee when a free one would leave crumbs", async () => {
    const prices: unknown[] = [];
    vi.spyOn(Transaction.prototype, "build").mockImplementation(async function (this: Transaction) {
      prices.push(this.getData().gasData.price);
      if (prices.length === 1) throw new Error(crumbs);
      return new Uint8Array([1]);
    });
    expect(await wallet.buildTransfer(free, p)).toMatchObject({ bytes: new Uint8Array([1]), gasless: false });
    expect(prices.map(String)).toEqual(["null", "1000"]);
  });

  it("gives the first reason when there is no SUI for a fee either", async () => {
    vi.spyOn(Transaction.prototype, "build").mockRejectedValueOnce(new Error(crumbs)).mockRejectedValueOnce(new Error("No valid gas coins"));
    const e = await wallet.buildTransfer(free, p).catch((x: unknown) => x);
    expect(wallet.isCrumbsError(e)).toBe(true);
  });

  it("doesn't try again for any other reason", async () => {
    const build = vi.spyOn(Transaction.prototype, "build").mockRejectedValue(new Error("fetch failed"));
    await expect(wallet.buildTransfer(free, p)).rejects.toThrow("fetch failed");
    expect(build).toHaveBeenCalledTimes(1);
  });

  it("throws what the network said when the trial run fails", async () => {
    vi.spyOn(Transaction.prototype, "build").mockResolvedValue(new Uint8Array([1]));
    const refusing = { core: { simulateTransaction: () => Promise.resolve({ $kind: "FailedTransaction", FailedTransaction: { effects: { status: { success: false, error: { message: "Frozen" } } } } }) } } as unknown as Client;
    await expect(wallet.buildTransfer(refusing, p)).rejects.toThrow("Frozen");
  });
});
