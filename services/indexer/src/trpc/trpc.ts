import { initTRPC } from "@trpc/server";
import { prisma } from "../db";

// `type` (not `interface`) so it gets an implicit index signature and satisfies
// the @hono/trpc-server adapter's `Record<string, unknown>` context constraint.
export type Context = {
  prisma: typeof prisma;
};

export function createContext(): Context {
  return { prisma };
}

// What broke inside (it can name the database's address) is for the server's log, not for whoever asked.
const t = initTRPC.context<Context>().create({
  errorFormatter: ({ shape, error }) => (error.code === "INTERNAL_SERVER_ERROR" ? { ...shape, message: "The feed's server couldn't do that.", data: { ...shape.data, stack: undefined } } : shape),
});

export const router = t.router;
export const publicProcedure = t.procedure;
