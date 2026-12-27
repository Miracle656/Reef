import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { submitSelfSponsored } from "../auth/sponsor-client";
import { WALRUS_TESTNET } from "../config";
import { fetchWithin } from "../fetch-within";
import { createSuiClient } from "../sui/client";
import { uploadBlob } from "../walrus/index";

/** A server that takes the call and never says a word. */
const silent = (_url: string, init?: RequestInit) =>
  new Promise<Response>((_, reject) => {
    const stop = () => reject(new DOMException("Aborted", "AbortError"));
    if (init?.signal?.aborted) stop();
    init?.signal?.addEventListener("abort", stop);
  });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fetchWithin", () => {
  it("gives up on a server that never answers, as if the connection had dropped", async () => {
    vi.stubGlobal("fetch", vi.fn(silent));
    const got = fetchWithin(5_000, "https://a.test").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await got).toBeInstanceOf(TypeError);
  });

  it("passes on an answer, and a refusal, as they are", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 403 })));
    expect((await fetchWithin(5_000, "https://a.test")).status).toBe(403);
    const down = new TypeError("fetch failed");
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(down)));
    await expect(fetchWithin(5_000, "https://a.test")).rejects.toBe(down);
  });
});

describe("an answer that stops halfway", () => {
  /** A body whose end never comes, unless it is called off. */
  const half = async (_url: string, init?: RequestInit) =>
    new Response(new ReadableStream({ start: (c) => void (c.enqueue(new TextEncoder().encode('{"a":')), init?.signal?.addEventListener("abort", () => c.error(new DOMException("Aborted", "AbortError")))) }));

  it("is given up on as well", async () => {
    vi.stubGlobal("fetch", vi.fn(half));
    const res = await fetchWithin(5_000, "https://a.test");
    const body = res.json().catch(() => "gave up");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await body).toBe("gave up");
  });

  it("fails in the same words as one that never began", async () => {
    // Where the reason for calling off is passed on, which is every browser of the last few years.
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) =>
      new Response(new ReadableStream({ start: (c) => init?.signal?.addEventListener("abort", () => c.error(init.signal!.reason)) }))));
    const body = (await fetchWithin(5_000, "https://a.test")).text().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await body).toEqual(new TypeError("No answer in 5 seconds"));
  });
});

describe("whoever asked", () => {
  it("can call it off, and that isn't taken for a server that says nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(silent));
    const mine = new AbortController();
    const got = fetchWithin(5_000, "https://a.test", { signal: mine.signal }).catch((e: unknown) => e);
    mine.abort();
    expect(await got).toMatchObject({ name: "AbortError" });
    expect(await fetchWithin(5_000, "https://a.test", { signal: mine.signal }).catch((e: unknown) => e)).toBeTruthy();
  });

  it("can bring a fetch of its own", async () => {
    const own = vi.fn(async () => new Response("mine"));
    expect(await (await fetchWithin(5_000, "https://a.test", {}, own as unknown as typeof fetch)).text()).toBe("mine");
  });
});

describe("the network's node", () => {
  it("is given up on too when it says nothing", async () => {
    vi.stubGlobal("fetch", vi.fn((_url: string, init?: RequestInit) => silent(_url, init)));
    const client = createSuiClient({ network: "testnet", fullnodeUrl: "https://node.test" });
    const got = client.core.getReferenceGasPrice().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(String((await got) as Error)).toContain("No answer in 30 seconds");
  });
});

describe("a server that says nothing", () => {
  it("costs a photo one try: the next store takes it", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      calls.push(url);
      return calls.length === 1 ? silent(url, init) : Promise.resolve(Response.json({ alreadyCertified: { blobId: "blob" } }));
    }));
    const walrus = { ...WALRUS_TESTNET, publishers: ["https://one.test", "https://two.test"] };
    const got = uploadBlob(walrus, new Uint8Array([1]));
    await vi.advanceTimersByTimeAsync(120_000);
    expect((await got).blobId).toBe("blob");
    expect(calls.map((u) => new URL(u).host)).toEqual(["one.test", "two.test"]);
  });

  it("ends the wait for a post that was signed, without calling it refused", async () => {
    vi.stubGlobal("fetch", vi.fn(silent));
    const got = submitSelfSponsored("https://s.test", { txBytes: "AA==", signature: "AA==" }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(await got).toBeInstanceOf(TypeError);
  });
});
