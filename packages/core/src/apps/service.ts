/**
 * SERVER-ONLY. The rules for app reviews, with storage, signature checking and
 * the chain lookup injected so the whole flow is unit-tested.
 *
 *  - A review counts only if the wallet named in it signed it, minutes ago.
 *  - One review per wallet per app; writing again replaces it.
 *  - "Used this app" comes from the chain, looked up when the review is
 *    written. If the chain can't be asked, the review is kept without it.
 */
import { REVIEW_FRESH_MS, SignedReviewSchema, averageRating, canonicalReviewBytes, type AppRating, type AppReview } from "./index";
import type { AppRatingSums, AppReviewStore } from "./store";

export class AppReviewError extends Error {
  constructor(
    readonly code: "bad_request" | "stale" | "bad_signature" | "too_many",
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface AppReviewDeps {
  store: AppReviewStore;
  verifyOwner: (owner: string, bytes: Uint8Array, signature: string) => Promise<boolean>;
  /** Has `owner` used `app`, by the chain? `null` when it can't be known (no contracts on file, or the chain didn't answer). */
  hasUsed: (app: string, owner: string) => Promise<boolean | null>;
  now?: () => number;
  /** reviews one wallet may write or change in a day */
  dailyLimit?: number;
}

export interface AppReviewService {
  /** Write, replace or remove a review. Returns the app's reviews as they now stand. */
  submit(body: unknown): Promise<{ rating: AppRating; reviews: AppReview[] }>;
  forApp(app: string): Promise<{ rating: AppRating; reviews: AppReview[] }>;
  /** The rating of every app that has reviews. */
  ratings(): Promise<AppRating[]>;
}

const LIST_LIMIT = 100;
const toRating = (s: AppRatingSums): AppRating => ({ app: s.app, count: s.count, average: averageRating(s.sum, s.count), usedCount: s.usedCount });

export function createAppReviewService(deps: AppReviewDeps): AppReviewService {
  const { store, verifyOwner, hasUsed } = deps;
  const now = deps.now ?? Date.now;
  const dailyLimit = deps.dailyLimit ?? 30;

  async function forApp(app: string) {
    const [sums, reviews] = await Promise.all([store.sumsFor(app), store.list(app, LIST_LIMIT)]);
    return { rating: toRating(sums), reviews };
  }

  return {
    forApp,
    async ratings() {
      return (await store.sums(2000)).map(toRating);
    },
    async submit(body) {
      const parsed = SignedReviewSchema.safeParse(body);
      if (!parsed.success) throw new AppReviewError("bad_request", "That review couldn't be read.", 400);
      const { message: m, signature } = parsed.data;
      if (Math.abs(now() - m.timestamp) > REVIEW_FRESH_MS) throw new AppReviewError("stale", "That took too long. Try again.", 400);

      let ok = false;
      try {
        ok = await verifyOwner(m.owner, canonicalReviewBytes(m), signature);
      } catch {
        ok = false;
      }
      if (!ok) throw new AppReviewError("bad_signature", "The signature doesn't match this wallet.", 401);

      const old = await store.get(m.app, m.owner);
      // A signed message is used once: nothing at or before the last change is taken again.
      if (old && m.timestamp <= old.updatedAtMs) throw new AppReviewError("stale", "A newer review from this wallet is already here.", 409);

      if (m.action === "remove") {
        await store.remove(m.app, m.owner);
        return forApp(m.app);
      }

      if ((await store.countSince(m.owner, now() - 24 * 3600_000)) >= dailyLimit) {
        throw new AppReviewError("too_many", "That's a lot of reviews for one day. Try again tomorrow.", 429);
      }
      let used: boolean | null = null;
      try {
        used = await hasUsed(m.app, m.owner);
      } catch {
        used = null;
      }
      await store.upsert({
        app: m.app,
        owner: m.owner,
        rating: m.rating,
        text: m.text.trim(),
        // Couldn't ask the chain this time: keep what it said before.
        used: used ?? old?.used ?? false,
        createdAtMs: old?.createdAtMs ?? m.timestamp,
        updatedAtMs: m.timestamp,
      });
      return forApp(m.app);
    },
  };
}

// ---------------------------------------------------------------------------
// "Used this app", from the chain
// ---------------------------------------------------------------------------

export interface UsageCheckerOptions {
  network: "mainnet" | "testnet";
  /** app id -> any one version of each of its packages */
  packages: Readonly<Record<string, readonly string[]>>;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** Sui's GraphQL service refuses more than 21 lookups in one request. */
const LOOKUPS_PER_REQUEST = 20;
const VERSIONS_FRESH_MS = 3600_000;

/**
 * Asks Sui's public GraphQL service whether an address has ever sent a
 * transaction calling an app's contracts. An upgraded package has a new
 * address for each version, so every version is asked about.
 */
export function createUsageChecker(options: UsageCheckerOptions): (app: string, owner: string) => Promise<boolean | null> {
  const url = `https://graphql.${options.network}.sui.io/graphql`;
  const versions = new Map<string, { at: number; list: string[] }>();

  async function gql(query: string, variables: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await (options.fetch ?? fetch)(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
    });
    if (!res.ok) throw new Error(`GraphQL answered ${res.status}`);
    const json = (await res.json()) as { data?: Record<string, unknown>; errors?: { message?: string }[] };
    if (json.errors?.length || !json.data) throw new Error(json.errors?.[0]?.message ?? "GraphQL sent no data");
    return json.data;
  }

  async function allVersions(pkg: string): Promise<string[]> {
    const hit = versions.get(pkg);
    if (hit && Date.now() - hit.at < VERSIONS_FRESH_MS) return hit.list;
    const data = await gql(`query($a: SuiAddress!) { packageVersions(address: $a, last: 50) { nodes { address } } }`, { a: pkg });
    const nodes = (data.packageVersions as { nodes?: { address?: unknown }[] } | null)?.nodes ?? [];
    const list = [...new Set([pkg, ...nodes.map((n) => String(n.address)).filter((a) => /^0x[0-9a-f]{64}$/.test(a))])];
    versions.set(pkg, { at: Date.now(), list });
    return list;
  }

  return async (app, owner) => {
    const known = options.packages[app];
    if (!known?.length) return null;
    const all = (await Promise.all(known.map(allVersions))).flat();
    for (let i = 0; i < all.length; i += LOOKUPS_PER_REQUEST) {
      const part = all.slice(i, i + LOOKUPS_PER_REQUEST);
      // The package addresses come from the chain and are checked above to be plain hex.
      const fields = part.map((p, n) => `p${n}: transactions(last: 1, filter: { sentAddress: $s, function: "${p}" }) { nodes { digest } }`).join("\n");
      const data = await gql(`query($s: SuiAddress!) {\n${fields}\n}`, { s: owner });
      if (Object.values(data).some((v) => ((v as { nodes?: unknown[] } | null)?.nodes?.length ?? 0) > 0)) return true;
    }
    return false;
  };
}
