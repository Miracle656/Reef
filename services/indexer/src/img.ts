import { Hono } from "hono";
import type { IndexerEnv } from "./config";

/**
 * Image proxy. Walrus' aggregator serves blobs with no Content-Type, and mobile
 * clients may not have direct internet to Walrus — but they can always reach the
 * indexer. So the server fetches the blob and re-serves it with a sniffed image
 * Content-Type that React Native's <Image> will decode.
 */
function sniff(b: Uint8Array): string {
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b[0] === 0x47 && b[1] === 0x49) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return "image/webp";
  return "image/jpeg"; // jpeg (ff d8) + default
}

/** The most the app posts (apps/web/lib/picture.ts). The store holds strangers' files too, of any size. */
const MOST_BYTES = 10 * 1024 * 1024;
/** How long one of the store's servers is waited for. */
const WAIT_MS = 10_000;

/** A picture, or null as soon as it is more than one can be. */
async function read(r: Response): Promise<Uint8Array | null> {
  if (Number(r.headers.get("content-length") ?? 0) > MOST_BYTES || !r.body) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of r.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > MOST_BYTES) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

export function imgRoutes(env: IndexerEnv): Hono {
  const app = new Hono();
  const aggregators = env.umbra.walrus.aggregators;

  app.get("/img/:blobId", async (c) => {
    const blobId = c.req.param("blobId");
    if (!/^[\w-]{1,80}$/.test(blobId)) return c.text("blob not found", 404);
    for (const base of aggregators) {
      try {
        const r = await fetch(`${base.replace(/\/$/, "")}/${blobId}`, { signal: AbortSignal.timeout(WAIT_MS) });
        if (!r.ok) continue;
        const buf = await read(r);
        if (!buf) break;
        return c.body(new Uint8Array(buf), 200, {
          "Content-Type": sniff(buf),
          "Cache-Control": "public, max-age=31536000, immutable",
        });
      } catch {
        // try next aggregator
      }
    }
    return c.text("blob not found", 404);
  });

  return app;
}
