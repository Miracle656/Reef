import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";
import { READERS } from "./lib/readers";

/**
 * A claim link's page holds the key to someone's money in its address, so it
 * may talk to this site and to Sui's nodes and to nobody else: a script that
 * found its way in would have nowhere to send the key. No other site may frame
 * it, or be told where a visitor came from.
 *
 * These rules last as long as the document does, so that page leaves by full
 * page loads (plain links), never through the router. Development needs eval
 * and a live socket, so there only the framing rule applies.
 */
const CLAIM_PAGE_RULES =
  process.env.NODE_ENV === "production"
    ? [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self' https://fullnode.mainnet.sui.io https://fullnode.testnet.sui.io",
        "object-src 'none'",
        "frame-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
      ].join("; ")
    : "frame-ancestors 'none'";

const nextConfig: NextConfig = {
  // Monorepo root (silences the multi-lockfile workspace-root warning).
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  // Workspace packages ship raw TypeScript; let Next transpile them.
  transpilePackages: ["@umbra/core", "@umbra/ui", "@umbra/indexer"],
  // The feed's API (app/api/social) reads Postgres through Prisma, whose engine is a binary beside
  // the generated client at the workspace root: make sure it travels with that function.
  outputFileTracingIncludes: {
    "/api/social/[[...path]]": ["../../node_modules/.prisma/client/**", "../../node_modules/@prisma/client/**"],
  },
  // Who gets a page's title and picture in its head and not after it: Next's own list, which a list here replaces, and the chat apps it leaves out.
  htmlLimitedBots: new RegExp(`${HTML_LIMITED_BOT_UA_RE.source}|${READERS.source}`, "i"),
  // Which build this is, fixed at build time (lib/build.ts): the About page compares it with the newest.
  env: {
    NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev",
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  async headers() {
    return [
      // Nobody else's page may show ReeF in a frame and trick a tap out of someone. The sample mini apps are meant to be framed.
      { source: "/((?!miniapp/|c/).*)", headers: [{ key: "content-security-policy", value: "frame-ancestors 'self'" }] },
      {
        source: "/c/:path*",
        headers: [
          { key: "referrer-policy", value: "no-referrer" },
          { key: "content-security-policy", value: CLAIM_PAGE_RULES },
          { key: "x-frame-options", value: "DENY" },
        ],
      },
      // Mini apps on other sites load the SDK from here (docs/miniapps.md).
      {
        source: "/miniapp/sdk.:ext",
        headers: [
          { key: "access-control-allow-origin", value: "*" },
          { key: "cache-control", value: "public, max-age=300, stale-while-revalidate=86400" },
        ],
      },
    ];
  },
  images: {
    // Walrus aggregators serve user media.
    remotePatterns: [{ protocol: "https", hostname: "*.walrus.space" }],
  },
  webpack: (config) => {
    // axios (via @mysten/deepbook-v3) pulls Node-only HTTP proxy agents the
    // browser never needs, and whose hoisted version (agent-base@6) conflicts
    // with Metro's agent-base@7 at the monorepo root. We make no proxied
    // requests, so stub them out to avoid the resolution clash.
    config.resolve.alias = {
      ...config.resolve.alias,
      "agent-base": false,
      "https-proxy-agent": false,
      "http-proxy-agent": false,
    };
    return config;
  },
};

export default nextConfig;
