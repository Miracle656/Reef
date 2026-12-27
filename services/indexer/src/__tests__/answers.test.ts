import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { expect, it, vi } from "vitest";

// No client of the real database is made here, so nothing can reach one.
vi.mock("../db", () => ({ prisma: {} }));

const ask = async (name: string, input: unknown, prisma: unknown) => {
  const { appRouter } = await import("../trpc/router");
  const req = new Request(`http://feed.test/trpc/${name}?input=${encodeURIComponent(JSON.stringify(input))}`);
  const res = await fetchRequestHandler({ endpoint: "/trpc", req, router: appRouter, createContext: () => ({ prisma }) as never });
  return { status: res.status, body: await res.text() };
};

it("what broke inside isn't told to whoever asked, and a wrong question still is", async () => {
  const down = () => Promise.reject(new Error("Can't reach database server at `db.internal.example:6543`"));
  const broke = await ask("profileByHandle", { handle: "ada" }, { profile: { findUnique: down } });
  expect(broke.status).toBe(500);
  expect(broke.body).toContain("couldn't do that");
  expect(broke.body).not.toMatch(/db\.internal|6543|database|stack|\.ts:/);

  const wrong = await ask("post", { id: "not an address" }, {});
  expect(wrong.status).toBe(400);
  expect(wrong.body).toContain("BAD_REQUEST");
});

it("a search puts whoever is called exactly that first, even past the limit", async () => {
  const person = (handle: string) => ({ id: `id-${handle}`, owner: "0x2", handle, displayName: handle, bio: "", avatarBlobId: null, suinsName: null, createdAtMs: 1n, updatedAtMs: 1n });
  const names = ["abi_ade", "ade", "adebayo"];
  const search = (limit: number, found: string[]) =>
    ask("searchProfiles", { q: "@ADE", limit }, { profile: { findUnique: async ({ where }: { where: { handle: string } }) => (names.includes(where.handle) ? person(where.handle) : null), findMany: async () => found.map(person) } });
  const handles = async (r: Awaited<ReturnType<typeof ask>>) => (JSON.parse(r.body).result.data as { handle: string }[]).map((p) => p.handle);
  expect(await handles(await search(3, names))).toEqual(["ade", "abi_ade", "adebayo"]);
  expect(await handles(await search(1, ["abi_ade"]))).toEqual(["ade"]);
});

it("a post that was taken down isn't handed out any more", async () => {
  const row = { id: "0x1", author: "0x2", text: "what it said", media: ["blob1"], replyTo: null, createdAtMs: 1n, updatedAtMs: 2n, deleted: true };
  const prisma = (deleted: boolean) => ({ post: { findUnique: async () => ({ ...row, deleted }), count: async () => 0 }, reaction: { count: async () => 0 } });
  const gone = await ask("post", { id: "0x1" }, prisma(true));
  expect(gone.status).toBe(200);
  expect(JSON.parse(gone.body).result.data).toBeNull();
  expect(gone.body).not.toMatch(/what it said|blob1/);

  const there = await ask("post", { id: "0x1" }, prisma(false));
  expect(JSON.parse(there.body).result.data).toMatchObject({ text: "what it said", media: ["blob1"], deleted: false });
});
