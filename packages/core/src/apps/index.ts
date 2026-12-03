/**
 * Apps: the directory of Sui apps and the reviews people leave on them
 * (client-safe). This is ATLANTIS's discovery and reviews, built into ReeF.
 *
 * Nothing is registered anywhere before it can be reviewed. An app is named by
 * something it already has: its web address if it is a mini app (`web:<host>`),
 * its DefiLlama listing if it comes from the directory (`llama:<slug>`).
 *
 * A review is a message signed by the reviewer's wallet and kept by the server,
 * the way likes are (D-2): no object per review on the chain. "Used this app"
 * is not something the reviewer or the server asserts. It is read from the
 * chain: has this address sent a transaction that calls the app's contracts?
 */
import { z } from "zod";
import { normalizeSuiAddress } from "@mysten/sui/utils";

/** `web:<host>` (a mini app, by its site) or `llama:<slug>` (a directory listing). */
export const AppIdSchema = z.string().regex(/^(web:[a-z0-9]([a-z0-9.-]{0,98}[a-z0-9])?(:\d{1,5})?|llama:[a-z0-9]([a-z0-9.-]{0,98}[a-z0-9])?)$/, "not an app id");

/** The id of the mini app served from `origin` (`https://app.example.com`). */
export function appIdForOrigin(origin: string): string {
  return AppIdSchema.parse(`web:${new URL(origin).host.toLowerCase()}`);
}

/** The site a `web:` id names, or null for any other id. Local hosts are http, everything else https. */
export function originForAppId(id: string): string | null {
  if (!id.startsWith("web:") || !AppIdSchema.safeParse(id).success) return null;
  const host = id.slice(4);
  const name = host.replace(/:\d+$/, "");
  const local = name === "localhost" || name === "127.0.0.1" || name.endsWith(".localhost");
  return `${local ? "http" : "https"}://${host}`;
}

export const REVIEW_MAX_TEXT = 500;
/** A signed review is taken only this long after it was signed. */
export const REVIEW_FRESH_MS = 5 * 60_000;

const Owner = z
  .string()
  .regex(/^0x[0-9a-fA-F]{1,64}$/)
  .transform((a) => normalizeSuiAddress(a));
const Timestamp = z.number().int().positive();

export const ReviewMessageSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("review"),
    app: AppIdSchema,
    owner: Owner,
    rating: z.number().int().min(1).max(5),
    text: z.string().max(REVIEW_MAX_TEXT),
    timestamp: Timestamp,
  }),
  z.object({ action: z.literal("remove"), app: AppIdSchema, owner: Owner, timestamp: Timestamp }),
]);
export type ReviewMessage = z.infer<typeof ReviewMessageSchema>;

export const SignedReviewSchema = z.object({
  message: ReviewMessageSchema,
  /** base64 personal-message signature by `message.owner` over {@link canonicalReviewBytes} */
  signature: z.string().min(1).max(4096),
});
export type SignedReview = z.infer<typeof SignedReviewSchema>;

/**
 * The exact bytes the wallet signs: a fixed tag and a JSON array with every
 * field in a fixed order, so one signature can't be read as a different review.
 */
export function canonicalReviewBytes(m: ReviewMessage): Uint8Array {
  const fields = m.action === "review" ? [m.action, m.app, m.owner, m.rating, m.text, m.timestamp] : [m.action, m.app, m.owner, m.timestamp];
  return new TextEncoder().encode(`reef:app-review:1\n${JSON.stringify(fields)}`);
}

export interface AppReview {
  app: string;
  owner: string;
  rating: number;
  text: string;
  /** the chain shows this address calling the app's contracts */
  used: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AppRating {
  app: string;
  count: number;
  /** 1 to 5, one decimal; 0 when there are no reviews */
  average: number;
  /** how many of the reviews are from wallets that used the app */
  usedCount: number;
}

export const averageRating = (sum: number, count: number): number => (count > 0 ? Math.round((sum / count) * 10) / 10 : 0);

// ---------------------------------------------------------------------------
// The directory
// ---------------------------------------------------------------------------

export const APP_CATEGORIES = ["Trading", "Lending", "Staking", "Yield", "Derivatives", "Stablecoins", "Prediction", "Bridge", "RWA", "Launchpad", "Games", "Other"] as const;
export type AppCategory = (typeof APP_CATEGORIES)[number];

export interface DirectoryApp {
  /** `llama:<slug>` */
  id: string;
  name: string;
  description: string;
  iconUrl: string | null;
  /** the app's own site */
  url: string;
  category: AppCategory;
  /** dollars held in the app on Sui, as DefiLlama counts them */
  tvlUsd: number;
  twitter: string | null;
}

const LLAMA_CATEGORY: Record<string, AppCategory> = {
  Dexs: "Trading",
  "DEX Aggregator": "Trading",
  Lending: "Lending",
  "Liquid Staking": "Staking",
  "Liquid Restaking": "Staking",
  Restaking: "Staking",
  Yield: "Yield",
  "Yield Aggregator": "Yield",
  Farm: "Yield",
  "Leveraged Farming": "Yield",
  "Liquidity Manager": "Yield",
  "Options Vault": "Yield",
  "Basis Trading": "Yield",
  "Onchain Capital Allocator": "Yield",
  "Risk Curators": "Yield",
  Derivatives: "Derivatives",
  Options: "Derivatives",
  CDP: "Stablecoins",
  "Algo-Stables": "Stablecoins",
  "Prediction Market": "Prediction",
  Bridge: "Bridge",
  "Cross Chain Bridge": "Bridge",
  RWA: "RWA",
  "RWA Lending": "RWA",
  Launchpad: "Launchpad",
  "Luck Games": "Games",
  "Yield Lottery": "Games",
  Gaming: "Games",
};

const httpsUrl = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
};

/**
 * DefiLlama's protocol list (`api.llama.fi/protocols`) cut down to the apps on
 * Sui, biggest first. Exchanges that merely hold SUI for customers are left
 * out: they aren't Sui apps. Anything malformed is skipped, never guessed at.
 */
export function directoryFromLlama(json: unknown): DirectoryApp[] {
  if (!Array.isArray(json)) throw new Error("DefiLlama's protocol list isn't a list");
  const out: DirectoryApp[] = [];
  const seen = new Set<string>();
  for (const p of json as Record<string, unknown>[]) {
    if (!p || typeof p !== "object") continue;
    if (!Array.isArray(p.chains) || !p.chains.includes("Sui")) continue;
    if (p.category === "CEX") continue;
    const id = `llama:${String(p.slug ?? "").toLowerCase()}`;
    const url = httpsUrl(p.url);
    const name = typeof p.name === "string" ? p.name.trim().slice(0, 60) : "";
    if (!AppIdSchema.safeParse(id).success || seen.has(id) || !url || !name) continue;
    seen.add(id);
    const tvl = Number((p.chainTvls as Record<string, unknown> | undefined)?.Sui ?? 0);
    const logo = httpsUrl(p.logo);
    const twitter = typeof p.twitter === "string" && /^[A-Za-z0-9_]{1,15}$/.test(p.twitter) ? p.twitter : null;
    out.push({
      id,
      name,
      description: typeof p.description === "string" ? p.description.trim().slice(0, 400) : "",
      iconUrl: logo && new URL(logo).host === "icons.llamao.fi" ? logo : null,
      url,
      category: LLAMA_CATEGORY[String(p.category)] ?? "Other",
      tvlUsd: Number.isFinite(tvl) && tvl > 0 ? Math.round(tvl) : 0,
      twitter,
    });
  }
  return out.sort((a, b) => b.tvlUsd - a.tvlUsd || a.name.localeCompare(b.name));
}

/**
 * May a page at `by` (an origin, `https://intodreef.xyz`) show this site in a
 * frame, going by the headers the site answered with? The browser enforces
 * these; this only saves offering a frame that would come up blank. A
 * `frame-ancestors` rule decides when there is one (browsers then ignore
 * X-Frame-Options); otherwise any X-Frame-Options means no.
 */
export function canBeFramed(headers: { xFrameOptions?: string | null; csp?: string | null }, by: string): boolean {
  let ruled = false;
  // Several policies arrive joined by commas, and every one of them must allow it.
  for (const policy of (headers.csp ?? "").split(",")) {
    for (const directive of policy.split(";")) {
      const [name, ...sources] = directive.trim().split(/\s+/);
      if (name?.toLowerCase() !== "frame-ancestors") continue;
      ruled = true;
      const ok = sources.some((src) => {
        const s = src.toLowerCase().replace(/\/+$/, "");
        return s === "*" || s === "https:" || s === by.toLowerCase();
      });
      if (!ok) return false;
    }
  }
  if (ruled) return true;
  return !(headers.xFrameOptions ?? "").trim();
}

/** `1234567` -> `"$1.2M"`. Empty when there is nothing to show. */
export function formatTvl(usd: number): string {
  if (!(usd >= 1000)) return "";
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(usd >= 1e10 ? 0 : 1)}B`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(usd >= 1e7 ? 0 : 1)}M`;
  return `$${Math.round(usd / 1e3)}K`;
}

/**
 * The mainnet contracts of the apps we can check use of: any one version of
 * each package (the server finds the rest). Each was read from the chain and
 * its modules matched to the app (2026-12-03). An app that isn't here simply
 * never shows "Used this app"; nothing is ever claimed without the chain.
 */
export const KNOWN_PACKAGES: Readonly<Record<string, readonly string[]>> = {
  "llama:suilend": ["0xf95b06141ed4a174f239417323bde3f209b972f5930d8521ea38a52aff3a6ddf"],
  "llama:cetus-clmm": ["0x1eabed72c53feb3805120a081dc15963c204dc8d091542592abaf7a35689b2fb"],
  "llama:bluefin-spot": ["0x3492c874c1e3b3e2984e8c41b589e642d4d0a5d6459e5a9cfc2d52fd7c89c267"],
  "llama:scallop-lend": ["0xefe8b36d5b2e43728cc323298626b83177803521d195cfb11e15b910e892fddf"],
  "llama:deepbook-v3": ["0x2c8d603bc51326b8c13cef9dd07031a408a48dddb541963357661df5d3204809"],
};

// what ReeF does with a transaction another app asks it to sign (shared by the web host and the phone's browser)
export * from "./request";
