import { trpcServer } from "@hono/trpc-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { IndexerEnv } from "./config";
import { deepbookRoutes } from "./deepbook";
import { faucetRoutes } from "./faucet";
import { imgRoutes } from "./img";
import { sponsorRoutes } from "./sponsor";
import { suinsRoutes } from "./suins";
import { appRouter } from "./trpc/router";
import { createContext } from "./trpc/trpc";

/**
 * The whole API as one Hono app. It runs on its own (src/index.ts, with the
 * poller beside it) or mounted inside the web app at `basePath`
 * (apps/web/app/api/social), where there is no long-running process.
 */
export function createServer(env: IndexerEnv, opts: { basePath?: string } = {}): Hono {
  const base = (opts.basePath ?? "").replace(/\/+$/, "");
  const app = base ? new Hono().basePath(base) : new Hono();

  // Allow the web (and Expo) clients to call the API/sponsor cross-origin.
  app.use("*", cors());

  // `sponsor` tells the apps whether posting can work at all: without a sponsor key nobody's gas is paid.
  app.get("/health", (c) => c.json({ status: "ok", network: env.umbra.network, sponsor: env.enokiApiKey ? "enoki" : env.selfSponsorKey ? "self" : null }));

  app.use(
    "/trpc/*",
    trpcServer({
      endpoint: `${base}/trpc`,
      router: appRouter,
      createContext: () => createContext(),
      onError: ({ path, error }) => {
        if (error.code === "INTERNAL_SERVER_ERROR") console.error(`[feed] ${path}:`, error.message);
      },
    }),
  );

  app.route("/", imgRoutes(env));
  app.route("/", deepbookRoutes(env));
  app.route("/", sponsorRoutes(env));
  app.route("/", suinsRoutes(env));
  app.route("/", faucetRoutes(env));

  return app;
}
