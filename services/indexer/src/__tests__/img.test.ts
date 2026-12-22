import { afterEach, describe, expect, it, vi } from "vitest";
import { imgRoutes } from "../img";
import type { IndexerEnv } from "../config";

const env = {
  umbra: { walrus: { aggregators: ["https://agg1.example", "https://agg2.example/"] } },
} as unknown as IndexerEnv;

function stubFetch(handler: (url: string) => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn((url: string) => handler(url)));
}

afterEach(() => vi.unstubAllGlobals());

describe("GET /img/:blobId", () => {
  it("serves the blob from the first aggregator that has it", async () => {
    stubFetch(async (url) =>
      url.startsWith("https://agg1")
        ? new Response("nope", { status: 404 })
        : new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { status: 200 }),
    );
    const res = await imgRoutes(env).request("/img/blob1");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
  });

  it("returns 410 media_expired when every aggregator says the blob is gone", async () => {
    stubFetch(async () => new Response("nope", { status: 404 }));
    const res = await imgRoutes(env).request("/img/expired1");
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({ error: "media_expired", blobId: "expired1" });
  });

  it("returns 502 media_unavailable on network errors, not expired", async () => {
    stubFetch(async () => {
      throw new Error("ECONNREFUSED");
    });
    const res = await imgRoutes(env).request("/img/blob1");
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "media_unavailable", blobId: "blob1" });
  });

  it("does not call it expired when one aggregator is down and another 404s", async () => {
    stubFetch(async (url) => {
      if (url.startsWith("https://agg1")) throw new Error("timeout");
      return new Response("nope", { status: 404 });
    });
    const res = await imgRoutes(env).request("/img/blob1");
    expect(res.status).toBe(502);
  });
});
