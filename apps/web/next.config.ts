import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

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
  // Which build this is, fixed at build time (lib/build.ts): the About page compares it with the newest.
  env: {
    NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev",
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  // Mini apps on other sites load the SDK from here (docs/miniapps.md).
  async headers() {
    return [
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
