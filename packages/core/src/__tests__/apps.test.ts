import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import * as core from "../index";
import { apps } from "../index";
import {
  APP_REVIEW_DDL,
  AppReviewError,
  createAppReviewService,
  createMemoryAppReviewStore,
  createSqlAppReviewStore,
  createUsageChecker,
  type AppReviewStore,
  type SqlQuery,
} from "../server";

const A = "0x" + "a".repeat(64);
const B = "0x" + "b".repeat(64);
const APP = "llama:suilend";
const T0 = 1_800_000_000_000;

describe("app ids", () => {
  it("names a mini app by its host and a listing by its slug", () => {
    expect(apps.appIdForOrigin("https://App.Example.com")).toBe("web:app.example.com");
    expect(apps.originForAppId("web:app.example.com")).toBe("https://app.example.com");
    expect(apps.originForAppId("web:localhost:3177")).toBe("http://localhost:3177");
    expect(apps.originForAppId("llama:suilend")).toBeNull();
  });
  it("refuses anything else", () => {
    for (const bad of ["", "suilend", "web:", "web:a b", "llama:Sui", "web:x/y", "other:x", "llama:" + "a".repeat(101)]) {
      expect(apps.AppIdSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe("what is signed", () => {
  const base = { action: "review" as const, app: APP, owner: A, rating: 4, text: "good", timestamp: T0 };
  const bytes = (m: apps.ReviewMessage) => new TextDecoder().decode(apps.canonicalReviewBytes(m));
  it("changes with every field", () => {
    const all = [base, { ...base, rating: 5 }, { ...base, text: "good!" }, { ...base, app: "llama:navi-lending" }, { ...base, owner: B }, { ...base, timestamp: T0 + 1 }].map(bytes);
    expect(new Set(all).size).toBe(all.length);
    expect(bytes({ action: "remove", app: APP, owner: A, timestamp: T0 })).not.toBe(bytes(base));
  });
  it("can't be bent by text that looks like other fields", () => {
    expect(bytes({ ...base, rating: 1, text: `",5,"x` })).not.toBe(bytes({ ...base, rating: 5, text: "x" }));
  });
  it("limits rating and length", () => {
    expect(apps.ReviewMessageSchema.safeParse({ ...base, rating: 6 }).success).toBe(false);
    expect(apps.ReviewMessageSchema.safeParse({ ...base, rating: 0 }).success).toBe(false);
    expect(apps.ReviewMessageSchema.safeParse({ ...base, rating: 4.5 }).success).toBe(false);
    expect(apps.ReviewMessageSchema.safeParse({ ...base, text: "x".repeat(501) }).success).toBe(false);
  });
});

describe("the directory", () => {
  const llama = [
    { slug: "suilend", name: "Suilend", url: "https://www.suilend.fi", logo: "https://icons.llamao.fi/icons/protocols/suilend", category: "Lending", chains: ["Sui"], chainTvls: { Sui: 99_139_908.4 }, twitter: "suilendprotocol", description: "Lend" },
    { slug: "cetus-clmm", name: "Cetus CLMM", url: "https://www.cetus.zone", logo: "https://evil.example/x.png", category: "Dexs", chains: ["Sui", "Aptos"], chainTvls: { Sui: 15_934_452, Aptos: 5 } },
    { slug: "binance-cex", name: "Binance CEX", url: "https://www.binance.com", category: "CEX", chains: ["Sui"], chainTvls: { Sui: 4e8 } },
    { slug: "uniswap", name: "Uniswap", url: "https://uniswap.org", category: "Dexs", chains: ["Ethereum"], chainTvls: { Ethereum: 1e9 } },
    { slug: "bad-url", name: "Bad", url: "javascript:alert(1)", category: "Dexs", chains: ["Sui"] },
    { slug: "new-kind", name: "New", url: "https://new.example", category: "Something New", chains: ["Sui"], twitter: "not a handle!" },
    null,
  ];
  it("keeps the apps on Sui, biggest first, and drops exchanges and bad entries", () => {
    const list = apps.directoryFromLlama(llama);
    expect(list.map((a) => a.id)).toEqual(["llama:suilend", "llama:cetus-clmm", "llama:new-kind"]);
    expect(list[0]).toMatchObject({ category: "Lending", tvlUsd: 99_139_908, twitter: "suilendprotocol", iconUrl: "https://icons.llamao.fi/icons/protocols/suilend" });
    expect(list[1]).toMatchObject({ category: "Trading", tvlUsd: 15_934_452, iconUrl: null });
    expect(list[2]).toMatchObject({ category: "Other", tvlUsd: 0, twitter: null });
  });
  it("formats what an app holds", () => {
    expect(apps.formatTvl(99_139_908)).toBe("$99M");
    expect(apps.formatTvl(1_234_567)).toBe("$1.2M");
    expect(apps.formatTvl(45_600)).toBe("$46K");
    expect(apps.formatTvl(12)).toBe("");
  });
  it("knows contracts only for apps that are app ids", () => {
    for (const [id, pkgs] of Object.entries(apps.KNOWN_PACKAGES)) {
      expect(apps.AppIdSchema.safeParse(id).success).toBe(true);
      for (const p of pkgs) expect(p).toMatch(/^0x[0-9a-f]{64}$/);
    }
  });
});

describe("can a site be shown in a frame", () => {
  const REEF = "https://intodreef.xyz";
  const can = (xFrameOptions: string | null, csp: string | null) => apps.canBeFramed({ xFrameOptions, csp }, REEF);
  it("yes when the site sets no rule", () => {
    expect(can(null, null)).toBe(true);
    expect(can("", "default-src 'self'; img-src *")).toBe(true);
  });
  it("no when X-Frame-Options is set", () => {
    expect(can("DENY", null)).toBe(false);
    expect(can("SAMEORIGIN", "default-src 'self'")).toBe(false);
  });
  it("frame-ancestors decides when it is there", () => {
    expect(can(null, "frame-ancestors 'self'")).toBe(false);
    expect(can(null, "frame-ancestors 'none'")).toBe(false);
    expect(can(null, "default-src 'self'; frame-ancestors 'self' https://sui.m-safe.io")).toBe(false);
    expect(can("DENY", "frame-ancestors 'self' https://intodreef.xyz")).toBe(true);
    expect(can(null, "FRAME-ANCESTORS https://IntoDReeF.xyz/")).toBe(true);
    expect(can(null, "frame-ancestors *")).toBe(true);
    expect(can(null, "frame-ancestors https:")).toBe(true);
    expect(can(null, "frame-ancestors https://intodreef.xyz.evil.example")).toBe(false);
  });
  it("needs every policy to agree", () => {
    expect(can(null, "frame-ancestors *, frame-ancestors 'none'")).toBe(false);
    expect(can(null, "frame-ancestors *, default-src 'self'")).toBe(true);
  });
});

const review = (over: Partial<apps.AppReview> = {}): apps.AppReview => ({ app: APP, owner: A, rating: 4, text: "good", used: false, createdAtMs: T0, updatedAtMs: T0, ...over });

function storeSuite(name: string, make: () => Promise<AppReviewStore>) {
  describe(`review store (${name})`, () => {
    let store: AppReviewStore;
    beforeAll(async () => {
      store = await make();
      await store.init();
      await store.init(); // twice is fine
    });
    it("keeps one review per wallet per app", async () => {
      await store.upsert(review());
      await store.upsert(review({ rating: 2, text: `it's "bad"; DROP TABLE`, used: true, createdAtMs: T0 + 50, updatedAtMs: T0 + 50 }));
      const got = await store.get(APP, A);
      expect(got).toEqual(review({ rating: 2, text: `it's "bad"; DROP TABLE`, used: true, createdAtMs: T0, updatedAtMs: T0 + 50 }));
      expect(await store.get(APP, B)).toBeNull();
    });
    it("lists newest first and adds up", async () => {
      await store.upsert(review({ owner: B, rating: 5, createdAtMs: T0 + 90, updatedAtMs: T0 + 90 }));
      await store.upsert(review({ app: "web:app.example.com", owner: B, rating: 1, createdAtMs: T0 + 95, updatedAtMs: T0 + 95 }));
      expect((await store.list(APP, 10)).map((r) => r.owner)).toEqual([B, A]);
      expect((await store.list(APP, 1)).length).toBe(1);
      expect(await store.sumsFor(APP)).toEqual({ app: APP, count: 2, sum: 7, usedCount: 1 });
      expect(await store.sumsFor("llama:nothing")).toEqual({ app: "llama:nothing", count: 0, sum: 0, usedCount: 0 });
      expect(await store.sums(10)).toEqual([
        { app: APP, count: 2, sum: 7, usedCount: 1 },
        { app: "web:app.example.com", count: 1, sum: 1, usedCount: 0 },
      ]);
      expect(await store.countSince(B, T0 + 91)).toBe(1);
      expect(await store.countSince(B, T0)).toBe(2);
    });
    it("removes", async () => {
      await store.remove(APP, B);
      expect(await store.get(APP, B)).toBeNull();
      expect((await store.sumsFor(APP)).count).toBe(1);
    });
  });
}

storeSuite("memory", async () => createMemoryAppReviewStore());
storeSuite("postgres", async () => {
  const db = new PGlite();
  const query: SqlQuery = async (text, params) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  expect(APP_REVIEW_DDL.length).toBeGreaterThan(0);
  return createSqlAppReviewStore(query);
});

describe("review rules", () => {
  // A stand-in for a wallet signature: "signed" means the signature names the owner and the exact bytes.
  const sign = (m: apps.ReviewMessage, by = m.owner) => ({ message: m, signature: `${by}|${new TextDecoder().decode(apps.canonicalReviewBytes(m))}` });
  const setup = (over: { used?: boolean | null | "throws"; dailyLimit?: number } = {}) => {
    let clock = T0;
    const service = createAppReviewService({
      store: createMemoryAppReviewStore(),
      verifyOwner: async (owner, bytes, signature) => signature === `${owner}|${new TextDecoder().decode(bytes)}`,
      hasUsed: async () => {
        if (over.used === "throws") throw new Error("chain is down");
        return over.used === undefined ? false : over.used;
      },
      now: () => clock,
      dailyLimit: over.dailyLimit,
    });
    return { service, tick: (ms: number) => (clock += ms), at: () => clock };
  };
  const msg = (over: Partial<Extract<apps.ReviewMessage, { action: "review" }>> = {}) => ({ action: "review" as const, app: APP, owner: A, rating: 4, text: " solid ", timestamp: T0, ...over });
  const code = async (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof AppReviewError ? e.code : `threw ${e}`));

  it("takes a signed review and rates the app", async () => {
    const { service } = setup({ used: true });
    const out = await service.submit(sign(msg()));
    expect(out.rating).toEqual({ app: APP, count: 1, average: 4, usedCount: 1 });
    expect(out.reviews).toEqual([{ app: APP, owner: A, rating: 4, text: "solid", used: true, createdAtMs: T0, updatedAtMs: T0 }]);
    expect(await service.ratings()).toEqual([out.rating]);
  });

  it("refuses a review signed by someone else, or changed after signing", async () => {
    const { service } = setup();
    expect(await code(service.submit(sign(msg(), B)))).toBe("bad_signature");
    expect(await code(service.submit({ ...sign(msg()), message: msg({ rating: 5 }) }))).toBe("bad_signature");
    expect(await code(service.submit({ message: msg() }))).toBe("bad_request");
    expect(await code(service.submit({ message: { ...msg(), app: "nope" }, signature: "x" }))).toBe("bad_request");
    expect((await service.forApp(APP)).reviews).toEqual([]);
  });

  it("refuses a review signed long ago, and one replayed", async () => {
    const { service, tick } = setup();
    expect(await code(service.submit(sign(msg({ timestamp: T0 - 6 * 60_000 }))))).toBe("stale");
    const second = sign(msg({ rating: 1, timestamp: T0 + 1000 }));
    const first = sign(msg());
    tick(1000);
    await service.submit(second);
    // the older signed message can't put the old rating back
    expect(await code(service.submit(first))).toBe("stale");
    expect(await code(service.submit(second))).toBe("stale");
    expect((await service.forApp(APP)).reviews[0]!.rating).toBe(1);
  });

  it("replaces a wallet's review and keeps when it was first written", async () => {
    const { service, tick } = setup();
    await service.submit(sign(msg()));
    await service.submit(sign(msg({ owner: B, rating: 5 })));
    tick(60_000);
    const out = await service.submit(sign(msg({ rating: 2, text: "changed my mind", timestamp: T0 + 60_000 })));
    expect(out.rating).toMatchObject({ count: 2, average: 3.5 });
    expect(out.reviews[0]).toMatchObject({ owner: A, rating: 2, createdAtMs: T0, updatedAtMs: T0 + 60_000 });
  });

  it("removes only the signer's own review", async () => {
    const { service, tick } = setup();
    await service.submit(sign(msg()));
    await service.submit(sign(msg({ owner: B })));
    tick(1000);
    const remove = { action: "remove" as const, app: APP, owner: A, timestamp: T0 + 1000 };
    expect(await code(service.submit(sign(remove, B)))).toBe("bad_signature");
    const out = await service.submit(sign(remove));
    expect(out.reviews.map((r) => r.owner)).toEqual([B]);
  });

  it("keeps the review when the chain can't be asked, without the badge", async () => {
    const { service } = setup({ used: "throws" });
    expect((await service.submit(sign(msg()))).reviews[0]!.used).toBe(false);
    const unknown = setup({ used: null });
    expect((await unknown.service.submit(sign(msg()))).reviews[0]!.used).toBe(false);
  });

  it("stops a wallet writing reviews all day", async () => {
    const { service } = setup({ dailyLimit: 2 });
    await service.submit(sign(msg({ app: "llama:one" })));
    await service.submit(sign(msg({ app: "llama:two" })));
    expect(await code(service.submit(sign(msg({ app: "llama:three" }))))).toBe("too_many");
    // another wallet is unaffected
    expect(await code(service.submit(sign(msg({ app: "llama:three", owner: B }))))).toBe("ok");
  });
});

describe("used this app", () => {
  const V = (n: number) => "0x" + n.toString(16).padStart(64, "0");
  const fake = (usedVersion: number | null, versionCount: number) => {
    const calls: string[] = [];
    const fetch = (async (_url: unknown, init?: { body?: unknown }) => {
      const { query, variables } = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, string> };
      calls.push(query);
      if (query.includes("packageVersions")) {
        return Response.json({ data: { packageVersions: { nodes: Array.from({ length: versionCount }, (_, i) => ({ address: V(i + 1) })) } } });
      }
      const data: Record<string, unknown> = {};
      for (const [, alias, pkg] of query.matchAll(/(p\d+): transactions\(last: 1, filter: \{ sentAddress: \$s, function: "(0x[0-9a-f]+)"/g)) {
        data[alias!] = { nodes: usedVersion !== null && pkg === V(usedVersion) && variables.s === A ? [{ digest: "d" }] : [] };
      }
      return Response.json({ data });
    }) as unknown as typeof globalThis.fetch;
    return { calls, check: createUsageChecker({ network: "mainnet", packages: { [APP]: [V(1)] }, fetch }) };
  };

  it("is true when any version of the app's contracts was called by the wallet", async () => {
    const { check } = fake(26, 26);
    expect(await check(APP, A)).toBe(true);
    expect(await check(APP, B)).toBe(false);
  });
  it("asks in batches the service allows, and remembers the versions", async () => {
    const { check, calls } = fake(null, 45);
    expect(await check(APP, A)).toBe(false);
    const lookups = calls.filter((q) => !q.includes("packageVersions"));
    expect(lookups.length).toBe(3);
    for (const q of lookups) expect((q.match(/transactions\(/g) ?? []).length).toBeLessThanOrEqual(20);
    await check(APP, B);
    expect(calls.filter((q) => q.includes("packageVersions")).length).toBe(1);
  });
  it("says it doesn't know for an app with no contracts on file", async () => {
    const { check, calls } = fake(1, 1);
    expect(await check("llama:unknown", A)).toBeNull();
    expect(calls.length).toBe(0);
  });
  it("throws when the service reports an error, so nothing is claimed", async () => {
    const fetch = (async () => Response.json({ errors: [{ message: "busy" }] })) as unknown as typeof globalThis.fetch;
    const check = createUsageChecker({ network: "mainnet", packages: { [APP]: [V(1)] }, fetch });
    await expect(check(APP, A)).rejects.toThrow("busy");
  });
});

describe("ReeF's own confirmations", () => {
  const at = { owner: A, timestamp: T0 };
  const own: Record<string, Uint8Array> = {
    canonicalCashoutSessionBytes: core.cashout.canonicalCashoutSessionBytes("mainnet", A, T0),
    canonicalCashoutBytes: core.cashout.canonicalCashoutBytes({ action: "list", ...at }),
    canonicalOnrampSessionBytes: core.onramp.canonicalOnrampSessionBytes("mainnet", A, T0),
    canonicalShopBytes: core.shop.canonicalShopBytes({ ...at, handle: "ada", name: "Ada", about: "", coin: "USDC", items: [], readers: [] }),
    canonicalReviewBytes: apps.canonicalReviewBytes({ action: "remove", app: APP, ...at }),
    canonicalInviteBytes: core.invite.canonicalInviteBytes({ ...at, code: "11111111111" }),
    canonicalReactionSessionBytes: core.canonicalReactionSessionBytes(A, B, T0),
    canonicalReactionBytes: core.canonicalReactionBytes({ kind: "like", postId: B, reactor: A, value: 1, timestamp: T0 }),
    canonicalStatusBytes: core.canonicalStatusBytes({ ...at, type: "text", content: "hi" } as Parameters<typeof core.canonicalStatusBytes>[0]),
    canonicalStatusDeleteBytes: core.canonicalStatusDeleteBytes({ ...at, statusId: "1" } as Parameters<typeof core.canonicalStatusDeleteBytes>[0]),
    canonicalWalletLinkBytes: core.canonicalWalletLinkBytes({ ...at, linked: B } as Parameters<typeof core.canonicalWalletLinkBytes>[0]),
    canonicalPasskeyRecordBytes: core.canonicalPasskeyRecordBytes({ ...at, action: "add", passkey: B, publicKey: "k", credentialId: "c", label: "" } as Parameters<typeof core.canonicalPasskeyRecordBytes>[0]),
  };
  it("are recognised, every one there is", () => {
    for (const [name, bytes] of Object.entries(own)) expect(apps.isReefMessage(bytes), name).toBe(true);
    const all = [core, core.cashout, core.onramp, core.shop, core.apps, core.invite].flatMap((m) => Object.keys(m)).filter((n) => /^canonical.*Bytes$/.test(n));
    // A new one belongs in the list above.
    expect(Object.keys(own).sort()).toEqual([...new Set(all)].sort());
  });
  it("aren't hidden by what an app writes around them", () => {
    const said = (text: string) => apps.isReefMessage(new TextEncoder().encode(text));
    for (const text of [`Sign in to the game\n\n\nreef:cashout:session:mainnet:${A}:${T0}`, `\r\n  reef:shop:1\n[]`, `x\rREEF:onramp:session`]) expect(said(text), text).toBe(true);
    for (const text of ["Welcome to Cetus. Sign in with 0xabc at 12:00", "I love reef: it's a wallet", "coral-reef:1", "umbrella: 1", ""]) expect(said(text), text).toBe(false);
  });
});

describe("what an app may never ask the wallet to sign", async () => {
  const { Transaction } = await import("@mysten/sui/transactions");
  const call = (target: string) => {
    const tx = new Transaction();
    tx.moveCall({ target });
    return tx;
  };
  const viaJson = async (tx: InstanceType<typeof Transaction>) => Transaction.from(await tx.toJSON());

  it("refuses a spending allowance over the wallet, however the package is written", async () => {
    for (const target of ["0x2::allowance::new", `0x${"0".repeat(63)}2::allowance::new`, "0x2::allowance::propose_for_app", "0x2::allowance::issue", "0x2::allowance::something_new"]) {
      expect(apps.refusedAppCall(await viaJson(call(target))), target).toMatch(/spending allowance/);
    }
  });
  it("refuses any change to who signs for the wallet", async () => {
    for (const fn of ["enable", "add", "remove", "replace_all"]) {
      expect(apps.refusedAppCall(await viaJson(call(`0x2::address_alias::${fn}`))), fn).toMatch(/which keys sign/);
    }
  });
  it("finds it among ordinary steps", async () => {
    const tx = new Transaction();
    const [coin] = tx.splitCoins(tx.gas, [1]);
    tx.transferObjects([coin], A);
    tx.moveCall({ target: `${B}::game::play` });
    tx.moveCall({ target: "0x2::allowance::new" });
    expect(apps.refusedAppCall(await viaJson(tx))).not.toBeNull();
  });
  it("lets through spending and ending an allowance, and everything else", async () => {
    for (const target of ["0x2::allowance::balance_spend", "0x2::allowance::revoke", "0x2::coin::send_funds", `${B}::allowance::new`, `${B}::address_alias::add`]) {
      expect(apps.refusedAppCall(await viaJson(call(target))), target).toBeNull();
    }
  });
  describe("when the app says someone else pays the fee", () => {
    const coin = { objectId: `0x${"9".repeat(64)}`, version: "1", digest: "11111111111111111111111111111111" };
    const sponsored = (build: (tx: InstanceType<typeof Transaction>) => void) => {
      const tx = new Transaction();
      build(tx);
      tx.setSender(A);
      tx.setGasOwner(B);
      tx.setGasPayment([coin]);
      tx.setGasBudget(1_000_000);
      tx.setGasPrice(1000);
      return tx;
    };
    const asked: [string, string, string][] = [];
    const attempt = async (tx: InstanceType<typeof Transaction>, dealtWith: (n: string, from: string, to: string) => Promise<boolean> = async () => false) =>
      apps.prepareAppTransaction({
        transaction: await tx.toJSON(),
        chain: "sui:mainnet",
        networks: ["mainnet"],
        address: A,
        execute: false,
        clientFor: () => {
          throw new Error("reached the network");
        },
        explain: String,
        dealtWith: (...q) => (asked.push(q), dealtWith(...q)),
      });

    it("won't let the app spend the payer's coin: it could be the wallet's own claim link", async () => {
      const whole = sponsored((tx) => tx.transferObjects([tx.gas], tx.pure.address(A)));
      await expect(attempt(whole)).rejects.toThrow(/spends the money that is meant to pay the fee/);
      const some = sponsored((tx) => {
        const [c] = tx.splitCoins(tx.gas, [5]);
        tx.transferObjects([c], tx.pure.address(A));
      });
      await expect(attempt(some)).rejects.toThrow(/spends the money that is meant to pay the fee/);
      const hidden = sponsored((tx) => tx.moveCall({ target: `${B}::x::y`, arguments: [tx.object("0x6"), tx.gas] }));
      await expect(attempt(hidden)).rejects.toThrow(/spends the money that is meant to pay the fee/);
    });

    it("won't let the app take from the payer's balance", async () => {
      const tx = sponsored((t) => t.moveCall({ target: "0x2::balance::redeem_funds", typeArguments: ["0x2::sui::SUI"], arguments: [t.withdrawal({ amount: 5, from: "sponsor" })] }));
      await expect(attempt(tx)).rejects.toThrow(/takes money from whoever pays the fee/);
      const own = sponsored((t) => t.moveCall({ target: "0x2::balance::redeem_funds", typeArguments: ["0x2::sui::SUI"], arguments: [t.withdrawal({ amount: 5 })] }));
      await expect(attempt(own)).rejects.not.toThrow(/takes money/);
    });

    it("refuses a payer this wallet has sent money to, and one it can't check", async () => {
      const tx = sponsored((t) => t.moveCall({ target: `${B}::game::play` }));
      await expect(attempt(tx, async () => true)).rejects.toThrow(/an address your wallet has sent money to/);
      await expect(attempt(tx, async () => Promise.reject(new Error("busy")))).rejects.toThrow(/couldn't check who pays/);
      expect(asked.at(-1)).toEqual(["mainnet", A, B]);
      // an honest sponsor gets as far as being tried out
      await expect(attempt(tx)).rejects.toThrow(/reached the network/);
    });
  });

  it("is refused before anything is tried on the network", async () => {
    const reach = () => {
      throw new Error("the network was reached");
    };
    const attempt = apps.prepareAppTransaction({
      transaction: await call("0x2::allowance::new").toJSON(),
      chain: "sui:mainnet",
      networks: ["mainnet"],
      address: A,
      execute: true,
      clientFor: reach,
      explain: String,
    });
    await expect(attempt).rejects.toMatchObject({ code: "invalid_request", message: expect.stringMatching(/spending allowance/) });
  });
});
