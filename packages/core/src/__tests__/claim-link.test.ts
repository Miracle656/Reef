import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import type { ClientWithCoreApi } from "@mysten/sui/client";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import { fromBase58, fromBase64, toBase58, toHex } from "@mysten/sui/utils";
import { activity, claimLink, passkey, wallet } from "../index";
import { createMemoryShortLinkStore, createSqlShortLinkStore, type ShortLinkStore } from "../server";
import history from "./fixtures/claim-link-devnet.json";
import { SoftAuthenticator } from "./helpers/soft-authenticator";

const { coins } = wallet.walletConfig("mainnet");
const USDC = coins.find((c) => c.symbol === "USDC")!;
const USDSUI = coins.find((c) => c.symbol === "USDSUI")!;
const SUI = coins.find((c) => c.symbol === "SUI")!;

const SECRET = Uint8Array.from({ length: 16 }, (_, i) => i + 1);
const OTHER_SECRET = Uint8Array.from({ length: 16 }, (_, i) => 200 - i);
const PLAIN: claimLink.LinkLook = { card: "cash", surprise: false };
const RECIPIENT = `0x${"c".repeat(64)}`;

let authenticator: SoftAuthenticator;
let sender: passkey.PasskeyWallet;
let senderKey: Uint8Array;
let stranger: passkey.PasskeyWallet;

beforeAll(async () => {
  authenticator = new SoftAuthenticator();
  sender = await passkey.createPasskey(authenticator);
  stranger = await passkey.createPasskey(authenticator);
  senderKey = claimLink.senderKeyOf(sender);
});

const linkKeyOf = (secret: Uint8Array) => claimLink.linkKeypair(secret).getPublicKey().toRawBytes();
const longestId = 92;
const make = (words?: claimLink.LinkWords, look = PLAIN, secret = SECRET) => new URL(claimLink.claimUrl("https://intodreef.xyz/", { secret, senderKey, look, words }));
const idOf = (url: URL) => url.pathname.split("/").pop()!;
const problem = (work: () => unknown): string => {
  try {
    work();
    return "opened";
  } catch (e) {
    return e instanceof claimLink.ClaimLinkError ? e.problem : `threw ${String(e)}`;
  }
};
const balance = (coin: wallet.WalletCoin, total: bigint): wallet.WalletBalance => ({ coin, total, inCoins: 0n, inAddressBalance: total });

describe("claim links: keys and address", () => {
  it("makes the same key and address from the same secret, for ever", () => {
    // If either of these changes, links already sent stop opening. Never update them to make a test pass.
    expect(toHex(linkKeyOf(SECRET))).toBe("52ff8f171c2efc486d680ee894e1629660080f8b1a5bb02c9a41f7d7cc3521de");
    const fixedSender = Uint8Array.from([2, ...Array.from({ length: 32 }, (_, i) => i)]);
    expect(claimLink.linkAddress({ linkKey: linkKeyOf(SECRET), senderKey: fixedSender })).toBe("0xd38659922d9aae550319d3d17df4f27b073659693a42328d382023db7dc94b24");
  });

  it("gives every link and every sender an address of its own", () => {
    const mine = claimLink.linkAddress({ linkKey: linkKeyOf(SECRET), senderKey });
    expect(claimLink.linkAddress({ linkKey: linkKeyOf(OTHER_SECRET), senderKey })).not.toBe(mine);
    expect(claimLink.linkAddress({ linkKey: linkKeyOf(SECRET), senderKey: claimLink.senderKeyOf(stranger) })).not.toBe(mine);
    expect(mine).not.toBe(sender.address);
  });

  it("draws a new 128-bit secret each time", () => {
    const seen = new Set(Array.from({ length: 50 }, () => toHex(claimLink.newLinkSecret())));
    expect(seen.size).toBe(50);
    expect(claimLink.newLinkSecret()).toHaveLength(16);
  });

  it("knows which wallet can take the money back", () => {
    expect(claimLink.senderAddress({ senderKey })).toBe(sender.address);
  });
});

describe("claim links: the web address", () => {
  it("comes back whole", () => {
    const url = make({ from: "Miracle", note: "Happy birthday, enjoy it" }, { card: "birthday", surprise: true });
    expect(url.origin + url.pathname).toMatch(/^https:\/\/intodreef\.xyz\/c\/[1-9A-HJ-NP-Za-km-z]{90,92}$/);
    // nothing for a chat app to mangle: letters, digits, one #
    expect(url.search).toBe("");
    expect(url.hash).toMatch(/^#[0-9A-Za-z]+$/);
    const opened = claimLink.openLink(idOf(url), url.hash);
    expect(opened).toMatchObject({ look: { card: "birthday", surprise: true }, from: "Miracle", note: "Happy birthday, enjoy it", sender: sender.address, address: claimLink.linkAddress({ linkKey: linkKeyOf(SECRET), senderKey }) });
    expect(opened.secret).toEqual(SECRET);
  });

  it("stays short when there is nothing to say", () => {
    const url = make();
    expect(url.href.length).toBeLessThan(150);
    expect(claimLink.openLink(idOf(url), url.hash)).toMatchObject({ look: PLAIN, from: null, note: null });
  });

  it("never grows past what iMessage and Signal still see as a link", () => {
    const fits = { from: "Miracle", note: "Happy birthday! Lunch is on me this week, get something nice. Looking forward to Friday." };
    expect(make(fits).href.length).toBeLessThanOrEqual(claimLink.URL_MAX);
    expect(claimLink.wordsRoom(fits)).toBeGreaterThanOrEqual(0);
    // Yoruba's marks take two or three bytes a letter: the form says so instead of making a link that breaks.
    const long = { from: "Adébáyọ̀ Ọlátúnjí", note: "Ẹ kú ọjọ́ ìbí o, ọlọ́run á ṣọ́ yín fún wa, ẹ máa gbádùn ọjọ́ yìí gidi gan-an, ìfẹ́ púpọ̀ láti ilé" };
    expect(claimLink.wordsRoom(long)).toBeLessThan(0);
    expect(() => claimLink.checkWords(long)).toThrow(/too long for some chat apps/);
    // the room left is worked out for the longest link there can be
    expect(idOf(make()).length).toBeLessThanOrEqual(longestId);
    const worst = "https://intodreef.xyz/c/".length + longestId + 1 + 24;
    expect(claimLink.wordsRoom({ from: null, note: null })).toBe(claimLink.URL_MAX - worst);
  });

  it("keeps the secret and the words behind the #, where no server sees them", () => {
    const url = make({ from: "Miracle", note: "rent for January" }, { card: "love", surprise: true });
    const sent = url.origin + url.pathname + url.search;
    const secretText = url.hash.slice(1).split("0")[0]!;
    expect(sent).not.toContain(secretText);
    expect(sent).not.toMatch(/Miracle|rent/);
    // nor any other spelling of the secret: the public half holds public keys only
    expect(toHex(fromBase58(idOf(url)))).not.toContain(toHex(SECRET));
  });

  it("carries any script, and emoji", () => {
    const words = { from: "Adébáyọ̀", note: "Ẹ kú ọjọ́ ìbí 🎉 生日快乐" };
    const url = make(words);
    expect(claimLink.openLink(idOf(url), url.hash)).toMatchObject(words);
  });

  it("puts up with what chat apps do to the end of a link", () => {
    const url = make({ from: "Ada", note: "hi" });
    for (const tail of [".", ",", ")", "&utm_source=x", " ", "\n", "…"]) expect(claimLink.openLink(idOf(url), url.hash + tail).secret).toEqual(SECRET);
    expect(claimLink.openLink(idOf(url), url.hash.slice(1)).secret).toEqual(SECRET);
  });

  it("says what is wrong with a link that can't be opened", () => {
    const url = make({ from: "Ada", note: "hi" });
    const id = idOf(url);
    expect(problem(() => claimLink.openLink(id, ""))).toBe("no-key");
    expect(problem(() => claimLink.openLink(id, "#"))).toBe("no-key");
    expect(problem(() => claimLink.openLink(id, "#!!"))).toBe("damaged");
    expect(problem(() => claimLink.openLink(id.slice(0, -1), url.hash))).toMatch(/damaged|mismatch|newer/);
    expect(problem(() => claimLink.openLink(id.slice(0, 40), url.hash))).toBe("damaged");
    expect(problem(() => claimLink.openLink("", url.hash))).toBe("damaged");
    expect(problem(() => claimLink.openLink(id.toLowerCase(), url.hash))).toMatch(/damaged|mismatch|newer/);
    // the key part cut short
    expect(problem(() => claimLink.openLink(id, url.hash.slice(0, 12)))).toMatch(/damaged|mismatch|newer/);
    // one link's front with another's back
    expect(problem(() => claimLink.openLink(id, make(undefined, PLAIN, OTHER_SECRET).hash))).toBe("mismatch");
    // from the future
    const bytes = fromBase58(id);
    expect(problem(() => claimLink.openLink(toBase58(Uint8Array.from([2, ...bytes.slice(1)])), url.hash))).toBe("newer");
    expect(problem(() => claimLink.openLink(id, `#${toBase58(Uint8Array.from([2, ...SECRET]))}`))).toBe("newer");
  });

  it("still opens the money when only the words are damaged", () => {
    const url = make({ from: "Ada", note: "a longer note that gets cut off somewhere" });
    const cut = url.hash.slice(0, -6);
    expect(claimLink.openLink(idOf(url), cut).secret).toEqual(SECRET);
    const [key] = url.hash.split("0");
    expect(claimLink.openLink(idOf(url), `${key}0${"z".repeat(900)}`)).toMatchObject({ from: null, note: null });
  });

  it("refuses contact details in the words, and hides them if someone writes a link by hand", () => {
    for (const note of ["claim more at evil.com", "https://evil.example", "call +234 803 123 4567", "t.me/winner", "www.x", "go to reef-claim.xyz/now", "0803-123-4567", "0803.123.4567", "0 8 0 3 1 2 3 4 5 6 7", "telegram: @reef_help", "add @winner on ig", "to 0x5c9a8b7d6e"]) {
      expect(() => claimLink.checkWords({ from: null, note }), note).toThrow(/web address or a phone number/);
    }
    for (const note of ["Send your BVN first", "reply with the OTP", "what is your PIN", "forward this to 10 groups", "share with 20 people to unlock", "give me your account details", "Send 2 SUI to get 200 back", "pay $5 now and receive the rest"]) {
      expect(() => claimLink.checkWords({ from: null, note }), note).toThrow(/can't ask for money, a PIN/);
    }
    expect(() => claimLink.checkWords({ from: "support.claims", note: null })).toThrow(/without a web address/);
    for (const note of ["For the 2 of us. Enjoy!", "adaeze.sui says hi", "₦20,000 for fuel", "See you at 10:30 on 12/01", "50% now, 50% later", "Mr. Bello", "Table 12. Bring 3 friends", "Looking forward to it", "share with your sister", "for your account", "I'll send the rest on Monday", "Get yourself something nice", "Send me a photo when you get it", "25/12/2026 at 10:30", "meet @ 5"]) {
      expect(claimLink.checkWords({ from: null, note }).note, note).toBe(note);
    }
    // written past our own form
    const text = new TextEncoder();
    const forge = (from: string, note: string) => {
      const [f, n] = [text.encode(from), text.encode(note)];
      return claimLink.openLink(idOf(make()), `${make().hash.slice(1)}0${toBase58(Uint8Array.from([f.length, ...f, ...n]))}`);
    };
    expect(forge("Ada", "Visit evil.com to unlock")).toMatchObject({ from: "Ada", note: null });
    expect(forge("ReeF", "a gift")).toMatchObject({ from: null, note: "a gift" });
    expect(forge("Ada", "Send your BVN")).toMatchObject({ from: "Ada", note: null });
  });

  it("won't sign a link with ReeF's name, or an authority's", () => {
    for (const from of ["ReeF", "reef team", "RéeF", "Reeef", "The Reef", "Binance", "Customer Care", "Official giveaway", "Sui Foundation", "OPay", "Palm Pay", "First Bank", "GTBank", "Federal Government", "CBN", "WhatsApp"]) {
      expect(() => claimLink.checkWords({ from, note: null }), from).toThrow(/your own name/);
    }
    // spelled with gaps, other alphabets or digits
    for (const from of ["R e e F", "R.e.e.F", "ReeF Team", "Rееf", "R33F", "Re\u00adeF", "ʀᴇᴇꜰ", "ReeFSupport", "ReefWallet", "intodreef", "ɌeeF", "O P a y", "0pay", "Pаlmpay", "First  Bank", "B1nance"]) {
      expect(() => claimLink.checkWords({ from, note: null }), from).toThrow(/your own name/);
    }
    // real people's names that contain one
    for (const from of ["Shareef", "Aref", "Sheref", "Kareef B.", "J. Opayemi", "U. Banks-Bello", "Mary-Ann", "D'Banj", "Òpéyẹmí", "Cbnia", "Anne 2"]) expect(claimLink.checkWords({ from, note: null }).from, from).toBe(from);
    for (const from of ["Miracle", "Sharif", "Officer Bola", "Aunty Reefat", "Suleiman", "Adminu", "Mum & Dad", "Uba Sani", "Banke", "Winner", "Grant", "Glory", "Kuda", "Suilola", "Refilwe", "Refiloe"]) expect(claimLink.checkWords({ from, note: null }).from, from).toBe(from);
  });

  it("makes words safe to show", () => {
    expect(claimLink.checkWords({ from: "  Ada‮​obi  ", note: "line one\nline two\u0007" })).toEqual({ from: "Ada obi", note: "line one line two" });
    expect(claimLink.checkWords({ from: "", note: "   " })).toEqual({ from: null, note: null });
    // plain letters are cut to the limits, and at both limits they still fit
    const full = claimLink.checkWords({ from: "x".repeat(99), note: "y".repeat(300) });
    expect([full.from!.length, full.note!.length]).toEqual([claimLink.FROM_MAX, claimLink.NOTE_MAX]);
    expect(make(full).href.length).toBeLessThanOrEqual(claimLink.URL_MAX);
  });

  it("keeps the look with the public half, where the preview can see it", () => {
    for (const { slug } of claimLink.CARDS) for (const surprise of [false, true]) expect(claimLink.decodeLinkId(idOf(make(undefined, { card: slug, surprise }))).look).toEqual({ card: slug, surprise });
    // the look changes the picture, never the address
    const at = (look: claimLink.LinkLook) => claimLink.linkAddress(claimLink.decodeLinkId(idOf(make(undefined, look))));
    expect(at({ card: "party", surprise: true })).toBe(at(PLAIN));
  });

  it("never reuses or moves a card's code, and shows the plain card for one it doesn't know", () => {
    expect(claimLink.CARDS.map((c) => [c.slug, c.code])).toEqual([["cash", 0], ["birthday", 1], ["thanks", 2], ["congrats", 3], ["love", 4], ["party", 5], ["food", 6], ["newyear", 7]]);
    const bytes = fromBase58(idOf(make()));
    bytes[1] = 63;
    expect(claimLink.decodeLinkId(toBase58(bytes)).look).toEqual(PLAIN);
    expect(claimLink.cardFor("../../etc").slug).toBe("cash");
  });

  it("recognises a link pasted or scanned, and nothing else", () => {
    const url = make({ from: "Ada", note: null }, { card: "party", surprise: false });
    expect(claimLink.linkFromText(` ${url.href}\n`)).toEqual({ id: idOf(url), fragment: url.hash });
    // a tracking query hung in front of the #, and a # that a mail scanner spelled out
    expect(claimLink.linkFromText(url.href.replace("#", "?igsh=abc123#"))).toEqual({ id: idOf(url), fragment: url.hash });
    expect(claimLink.linkFromText(url.href.replace("#", "%23"))).toEqual({ id: idOf(url), fragment: url.hash });
    for (const no of ["", "hello", sender.address, "https://intodreef.xyz/wallet/pay?to=0x1", "https://intodreef.xyz/c/short#x", "javascript:alert(1)"]) expect(claimLink.linkFromText(no)).toBeNull();
  });
});

describe("claim links: amounts", () => {
  it("reads money the way a person says it", () => {
    expect(claimLink.moneyText([{ coin: USDC, amount: 10_000_000n }])).toBe("$10.00");
    expect(claimLink.moneyText([{ coin: USDC, amount: 10_000_000n }, { coin: SUI, amount: 2_000_000_000n }])).toBe("$10.00 + 2 SUI");
    expect(claimLink.moneyText([{ coin: USDC, amount: 1_250_000n }, { coin: USDSUI, amount: 1_250_000n }])).toBe("$2.50");
    expect(claimLink.moneyText([{ coin: SUI, amount: 25_500_000_000n }])).toBe("25.5 SUI");
    expect(claimLink.moneyText([{ coin: USDC, amount: 12_345_678_999n }])).toBe("$12,345.67");
    expect(claimLink.moneyText([])).toBe("");
  });

  it("checks what goes in against what is there", () => {
    const have = [balance(USDC, 20_000_000n), balance(SUI, 1_000_000_000n)];
    const check = (parts: claimLink.LinkPart[]) => () => claimLink.checkParts(parts, have);
    expect(check([{ coin: USDC, amount: 10_000_000n }])).not.toThrow();
    expect(check([{ coin: USDC, amount: 20_000_000n }, { coin: SUI, amount: 900_000_000n }])).not.toThrow();
    expect(check([])).toThrow("Enter an amount");
    expect(check([{ coin: USDC, amount: 0n }])).toThrow("Enter an amount");
    expect(check([{ coin: USDC, amount: 9_999n }])).toThrow("smallest amount a link can hold is 0.01 USDC");
    expect(check([{ coin: SUI, amount: 9_999_999n }])).toThrow("0.01 SUI");
    expect(check([{ coin: USDC, amount: 20_000_001n }])).toThrow("You only have 20.00 USDC");
    expect(check([{ coin: USDSUI, amount: 1_000_000n }])).toThrow("You only have 0.00 USDSUI");
    expect(check([{ coin: SUI, amount: 990_000_000n }])).toThrow("0.98 SUI is the most");
    expect(check([{ coin: USDC, amount: 1_000_000n }, { coin: USDC, amount: 1_000_000n }])).toThrow("twice");
  });

  it("takes along the crumbs the network would refuse to leave behind", () => {
    const add = (amount: bigint, held: Partial<wallet.WalletBalance>) => {
      const have: wallet.WalletBalance = { coin: USDC, inAddressBalance: 0n, inCoins: 0n, ...held, total: (held.inAddressBalance ?? 0n) + (held.inCoins ?? 0n) };
      return claimLink.withCrumbs([{ coin: USDC, amount }], [have])[0]!.amount - amount;
    };
    // bots drop millionths of a dollar on people who pay: $20.000015 can't send exactly $20
    expect(add(20_000_000n, { inAddressBalance: 20_000_015n })).toBe(15n);
    expect(add(20_000_000n, { inAddressBalance: 20_009_999n })).toBe(9_999n);
    expect(add(20_000_000n, { inAddressBalance: 20_010_000n })).toBe(0n);
    expect(add(20_000_000n, { inAddressBalance: 20_000_000n })).toBe(0n);
    // it is the address balance that counts when it is enough, however much sits in coins
    expect(add(20_000_000n, { inAddressBalance: 20_000_015n, inCoins: 900_000_000n })).toBe(15n);
    expect(add(20_000_000n, { inAddressBalance: 5_000n, inCoins: 20_000_007n })).toBe(7n);
    expect(add(20_000_000n, { inAddressBalance: 10_000_003n, inCoins: 10_000_000n })).toBe(3n);
    // coins that pay their own way have no such rule
    expect(claimLink.withCrumbs([{ coin: SUI, amount: 1n }], [balance(SUI, 2n)])[0]!.amount).toBe(1n);
  });

  it("holds a link to a limit, dollars counted together", () => {
    const have = [balance(USDC, 900_000_000n), balance(USDSUI, 900_000_000n), balance(SUI, 500_000_000_000n)];
    const check = (parts: claimLink.LinkPart[]) => () => claimLink.checkParts(parts, have);
    expect(check([{ coin: USDC, amount: 500_000_000n }, { coin: SUI, amount: 100_000_000_000n }])).not.toThrow();
    expect(check([{ coin: USDC, amount: 500_000_001n }])).toThrow("up to $500 for now");
    expect(check([{ coin: USDC, amount: 300_000_000n }, { coin: USDSUI, amount: 200_000_001n }])).toThrow("up to $500 for now");
    expect(check([{ coin: SUI, amount: 100_000_000_001n }])).toThrow("up to 100 SUI for now");
  });
});

type Command = ReturnType<Transaction["getData"]>["commands"][number];
const text = (value: unknown) => JSON.stringify(value, (_, v: unknown) => (typeof v === "bigint" ? String(v) : v));
const names = (tx: Transaction) =>
  tx.getData().commands.map((c: Command) => (c.$kind === "MoveCall" ? `${c.MoveCall.module}::${c.MoveCall.function}` : c.$kind === "$Intent" ? `intent:${c.$Intent.name}` : c.$kind));

describe("claim links: making one", () => {
  const build = (parts: claimLink.LinkPart[], from = sender) => claimLink.buildLinkTx({ sender: from.address, linkKey: linkKeyOf(SECRET), senderKey, parts });

  it("pays the link's address and carries the link's public key, once, as the only spare input", () => {
    const tx = build([{ coin: USDC, amount: 10_000_000n }]);
    expect(names(tx)).toEqual(["intent:CoinWithBalance", "balance::send_funds"]);
    const { inputs, commands, sender: from } = tx.getData();
    expect(from).toBe(sender.address);
    const pure = inputs.flatMap((i, index) => (i.$kind === "Pure" ? [{ index, bytes: toHex(fromBase64(i.Pure.bytes)) }] : []));
    const used = new Set(text(commands).match(/"Input":(\d+)/g)?.map((m) => Number(m.slice(8))));
    const spare = pure.filter((p) => !used.has(p.index));
    expect(spare.map((p) => p.bytes)).toEqual([toHex(linkKeyOf(SECRET))]);
    expect(pure.filter((p) => used.has(p.index)).map((p) => `0x${p.bytes}`)).toEqual([claimLink.linkAddress({ linkKey: linkKeyOf(SECRET), senderKey })]);
    // and never the secret
    expect(text(tx.getData())).not.toContain(toHex(SECRET));
  });

  it("puts SUI in as a coin object of its own", () => {
    expect(names(build([{ coin: USDC, amount: 10_000_000n }, { coin: SUI, amount: 1_000_000_000n }]))).toEqual(["intent:CoinWithBalance", "balance::send_funds", "intent:CoinWithBalance", "TransferObjects"]);
  });

  it("refuses to make a link the sender couldn't take back", () => {
    expect(() => build([{ coin: USDC, amount: 10_000_000n }], stranger)).toThrow(/isn't this wallet's key/);
    expect(() => build([])).toThrow("Enter an amount");
    expect(() => build([{ coin: SUI, amount: 1n }])).toThrow("0.01 SUI");
  });
});

interface Held {
  inBalance?: bigint;
  objects?: bigint[];
}
/** A node that knows what one address holds. */
function node(held: Record<string, Held>, asked: string[] = []): ClientWithCoreApi {
  return {
    core: {
      async getBalance({ coinType }: { coinType: string }) {
        asked.push(coinType);
        const h = held[coinType] ?? {};
        const loose = (h.objects ?? []).reduce((a, b) => a + b, 0n);
        return { balance: { balance: String((h.inBalance ?? 0n) + loose), coinBalance: String(loose), addressBalance: String(h.inBalance ?? 0n) } };
      },
      async listCoins({ coinType, limit }: { coinType: string; limit: number }) {
        const all = (held[coinType]?.objects ?? []).map((b, i) => ({ objectId: `0x${(i + 1).toString(16).padStart(64, "0")}`, version: "1", digest: toBase58(new Uint8Array(32).fill(i + 1)), balance: String(b) }));
        return { objects: all.sort((a, b) => (BigInt(a.balance) < BigInt(b.balance) ? 1 : -1)).slice(0, limit), hasNextPage: all.length > limit, cursor: null };
      },
    },
  } as unknown as ClientWithCoreApi;
}
const LINK = `0x${"1".repeat(64)}`;
const inside = (held: Record<string, Held>) => claimLink.readLinkMoney(node(held), LINK, coins);
const parts = (m: claimLink.LinkMoney) => m.parts.map((p) => `${p.amount} ${p.coin.symbol}`);

describe("claim links: what is inside", () => {
  it("reads dollars from the address balance and SUI from its coin", async () => {
    const m = await inside({ [USDC.type]: { inBalance: 10_000_000n }, [SUI.type]: { objects: [2_000_000_000n] } });
    expect(parts(m)).toEqual(["10000000 USDC", "2000000000 SUI"]);
    expect(m.sui).toHaveLength(1);
    expect(m.dollars[0]).toMatchObject({ inBalance: 10_000_000n, objects: [] });
  });

  it("is empty when there is nothing, or only crumbs", async () => {
    expect(parts(await inside({}))).toEqual([]);
    expect(parts(await inside({ [USDC.type]: { inBalance: 9_999n }, [SUI.type]: { objects: [1n, 1n] } }))).toEqual([]);
  });

  it("isn't upset by a stranger's dust: a dollar link stays a dollar link", async () => {
    const m = await inside({ [USDC.type]: { inBalance: 10_000_000n }, [SUI.type]: { objects: [1n] } });
    expect(parts(m)).toEqual(["10000000 USDC"]);
    // no SUI taken along, so it still moves for free
    expect(m.sui).toEqual([]);
    expect(claimLink.buildClaimTx({ address: LINK, recipient: RECIPIENT, money: m }).getData().gasData.payment).toBeNull();
  });

  it("takes only the richest few coins, however many are thrown at it", async () => {
    const m = await inside({ [SUI.type]: { objects: [...Array.from({ length: 400 }, () => 1n), 5_000_000_000n] } });
    expect(m.sui).toHaveLength(16);
    expect(m.parts[0]!.amount).toBe(5_000_000_015n);
  });

  it("ignores SUI that isn't in a coin, which none of our links hold", async () => {
    expect(parts(await inside({ [SUI.type]: { inBalance: 5_000_000_000n } }))).toEqual([]);
  });

  it("asks only about the wallet's own coins", async () => {
    const asked: string[] = [];
    await claimLink.readLinkMoney(node({ "0xbad::scam::SCAM": { inBalance: 1n } }, asked), LINK, coins);
    expect(asked.sort()).toEqual(coins.map((c) => c.type).sort());
  });
});

describe("claim links: emptying one", () => {
  const claim = (money: claimLink.LinkMoney, recipient = RECIPIENT) => claimLink.buildClaimTx({ address: LINK, recipient, money });

  it("moves dollars with the two calls the network runs for free", async () => {
    const tx = claim(await inside({ [USDC.type]: { inBalance: 10_000_000n } }));
    expect(names(tx)).toEqual(["balance::redeem_funds", "balance::send_funds"]);
    const data = tx.getData();
    expect(data.sender).toBe(LINK);
    // exactly all of it, so nothing is left behind for the network to object to
    expect(data.inputs.find((i) => i.$kind === "FundsWithdrawal")).toMatchObject({ FundsWithdrawal: { reservation: { MaxAmountU64: "10000000" } } });
  });

  it("empties two kinds of dollars at once", async () => {
    const tx = claim(await inside({ [USDC.type]: { inBalance: 10_000_000n }, [USDSUI.type]: { inBalance: 5_000_000n } }));
    expect(names(tx)).toEqual(["balance::redeem_funds", "balance::send_funds", "balance::redeem_funds", "balance::send_funds"]);
  });

  it("can give up a cent so that dropped crumbs can't hold it up", async () => {
    const money = await inside({ [USDC.type]: { inBalance: 10_000_000n }, [USDSUI.type]: { inBalance: 15_000n } });
    const taken = claimLink
      .buildClaimTx({ address: LINK, recipient: RECIPIENT, money, leaveACent: true })
      .getData()
      .inputs.flatMap((i) => (i.$kind === "FundsWithdrawal" ? [i.FundsWithdrawal.reservation.MaxAmountU64] : []));
    // a balance too small to split is taken whole
    expect(taken).toEqual(["9990000", "15000"]);
  });

  it("can leave the SUI and take the dollars", async () => {
    const both = await inside({ [USDC.type]: { inBalance: 10_000_000n }, [SUI.type]: { objects: [2_000_000_000n] } });
    const m = claimLink.dollarsOnly(both);
    expect(parts(m)).toEqual(["10000000 USDC"]);
    expect(names(claim(m))).toEqual(["balance::redeem_funds", "balance::send_funds"]);
  });

  it("gathers loose dollars into the same payment", async () => {
    expect(names(claim(await inside({ [USDC.type]: { inBalance: 10_000_000n, objects: [5n, 3n] } })))).toEqual(["coin::redeem_funds", "MergeCoins", "coin::send_funds"]);
    expect(names(claim(await inside({ [USDC.type]: { objects: [10_000_000n] } })))).toEqual(["coin::send_funds"]);
  });

  it("hands over the whole SUI coin, which pays for the move", async () => {
    const m = await inside({ [USDC.type]: { inBalance: 10_000_000n }, [SUI.type]: { objects: [2_000_000_000n] } });
    const tx = claim(m);
    expect(names(tx)).toEqual(["balance::redeem_funds", "balance::send_funds", "TransferObjects"]);
    const data = tx.getData();
    expect(data.gasData.payment).toEqual(m.sui);
    expect(data.commands.at(-1)).toMatchObject({ TransferObjects: { objects: [{ GasCoin: true }] } });
  });

  it("refuses nonsense", async () => {
    const money = await inside({ [USDC.type]: { inBalance: 10_000_000n } });
    expect(() => claim(money, LINK)).toThrow(/link's own address/);
    expect(() => claim(money, "0x123")).toThrow(/full Sui address/);
    expect(() => claim({ parts: [], dollars: [], sui: [] })).toThrow(/nothing left/);
  });

  it("says what really arrives, after the fee", () => {
    const changes = [
      { coinType: USDC.type, address: RECIPIENT, amount: "10000000" },
      { coinType: `0x${"2".padStart(64, "0")}::sui::SUI`, address: RECIPIENT, amount: "1999900000" },
      { coinType: USDC.type, address: LINK, amount: "-10000000" },
      { coinType: "0xbad::scam::SCAM", address: RECIPIENT, amount: "5" },
    ];
    expect(claimLink.delivered(changes, RECIPIENT, coins).map((p) => `${p.amount} ${p.coin.symbol}`)).toEqual(["10000000 USDC", "1999900000 SUI"]);
  });
});

describe("claim links: who can sign", () => {
  const bytes = async () => {
    const tx = new Transaction();
    tx.setSender(claimLink.linkAddress({ linkKey: linkKeyOf(SECRET), senderKey }));
    tx.setGasPrice(0);
    tx.setGasBudget(0);
    tx.setGasPayment([]);
    tx.setExpiration({ None: true });
    tx.moveCall({ target: "0x2::balance::zero", typeArguments: [USDC.type] });
    return tx.build();
  };
  const keys = () => ({ linkKey: linkKeyOf(SECRET), senderKey });

  it("the link's key can, and so can the sender's passkey, each alone", async () => {
    const b = await bytes();
    const multisig = claimLink.linkMultisig(keys());
    expect(await multisig.verifyTransaction(b, await claimLink.signWithLink({ ...keys(), secret: SECRET }, b))).toBe(true);
    const asked = authenticator.asked.length;
    expect(await multisig.verifyTransaction(b, await claimLink.signWithSenderPasskey(sender, authenticator, keys(), b))).toBe(true);
    expect(authenticator.asked.length - asked).toBe(1);
  });

  it("nobody else can", async () => {
    const b = await bytes();
    await expect(claimLink.signWithLink({ ...keys(), secret: OTHER_SECRET }, b)).rejects.toThrow();
    await expect(claimLink.signWithSenderPasskey(stranger, authenticator, keys(), b)).rejects.toThrow(/didn't make this link/);
    const thief = await new Ed25519Keypair().signTransaction(b);
    expect(() => claimLink.linkMultisig(keys()).combinePartialSignatures([thief.signature])).toThrow();
  });

  it("asks for no prompt at all to claim", async () => {
    const asked = authenticator.asked.length;
    await claimLink.signWithLink({ ...keys(), secret: SECRET }, await bytes());
    expect(authenticator.asked.length).toBe(asked);
  });
});

describe("claim links: finding your own again", () => {
  // Sui's GraphQL service's own answers for links made, claimed and taken back on devnet by a software passkey.
  const MAKER = "0xa3787fa9bddffc294318295e4f8e22cbfa7da3f4c8a2257d43a5d7d94e220e69";
  const [madeRaw, returnedRaw, bothRaw] = ["BkCb6PLy", "GgYx6V92", "4jegeMBC"].map((d) => (history as claimLink.RawSent[]).find((t) => t.digest.startsWith(d))!) as [claimLink.RawSent, claimLink.RawSent, claimLink.RawSent];
  const changed = (over: Partial<claimLink.RawSent>): claimLink.RawSent => ({ ...madeRaw, ...over });

  it("recognises a link from the chain, with nothing remembered", () => {
    expect(claimLink.foundLink(madeRaw, MAKER)).toMatchObject({ address: "0xf0ee5fc7c95f5de4990877c601d2ed6a48f322fe82f7dd5d314d96869c455d41", at: Date.parse("2026-12-26T12:33:03.880Z") });
    expect(claimLink.linkRole(madeRaw, MAKER)).toEqual({ role: "made", address: "0xf0ee5fc7c95f5de4990877c601d2ed6a48f322fe82f7dd5d314d96869c455d41", maker: MAKER });
    expect(claimLink.linkRole(bothRaw, MAKER)?.role).toBe("made");
  });

  it("tells a claim from taking your own money back, by whose passkey shares the address", () => {
    const back = claimLink.linkRole(returnedRaw, MAKER)!;
    expect(back).toMatchObject({ role: "returned", maker: MAKER, address: returnedRaw.sender!.address });
    // the same transaction in anybody else's history is a claim of a link MAKER made
    expect(claimLink.linkRole(returnedRaw, RECIPIENT)).toMatchObject({ role: "claimed", maker: MAKER });
  });

  it("isn't fooled by someone else's transaction, another kind of note, or a failure", () => {
    expect(claimLink.foundLink(madeRaw, RECIPIENT)).toBeNull();
    expect(claimLink.foundLink(changed({ effects: { status: "FAILURE" } }), MAKER)).toBeNull();
    expect(claimLink.foundLink(changed({ signatures: [] }), MAKER)).toBeNull();
    expect(claimLink.foundLink(changed({ signatures: [{ signatureBytes: "AAAA" }, { signatureBytes: null }] }), MAKER)).toBeNull();
    const nodes = madeRaw.kind!.inputs!.nodes!;
    expect(claimLink.foundLink(changed({ kind: { inputs: { nodes: [nodes[0]!, { __typename: "Pure", bytes: "AAAA" }] } } }), MAKER)).toBeNull();
    // the key is there but the money went somewhere else
    expect(claimLink.foundLink(changed({ kind: { inputs: { nodes: [{ ...nodes[0]!, json: RECIPIENT }, nodes[1]!] } } }), MAKER)).toBeNull();
    expect(claimLink.foundLink({ digest: "x" }, MAKER)).toBeNull();
    // a shared address that isn't a claim link, or a sender that isn't the signature's address
    expect(claimLink.linkThatSent({ ...returnedRaw, sender: { address: RECIPIENT } })).toBeNull();
    expect(claimLink.linkRole({ digest: "x" }, MAKER)).toBeNull();
  });

  it("marks those lines in the wallet's history", () => {
    const devnet = [{ ...SUI }];
    const items = (history as activity.RawActivity[]).map((t) => activity.activityFrom(t, MAKER, devnet)).filter((i) => i !== null);
    expect(items.filter((i) => i.link?.role === "made")).toHaveLength(6);
    expect(items.filter((i) => i.link?.role === "returned")).toHaveLength(1);
    expect(items.filter((i) => !i.link).map((i) => i.kind)).toEqual(["in", "in"].slice(0, items.filter((i) => !i.link).length));
    expect(items.find((i) => i.link?.role === "returned")).toMatchObject({ kind: "in", counterparty: returnedRaw.sender!.address });
  });

  const move = (sender: string, at: string, changes: [string, string, string][], status = "SUCCESS") => ({
    digest: at,
    sender: { address: sender },
    effects: { status, timestamp: at, balanceChanges: { nodes: changes.map(([address, amount, repr]) => ({ owner: { address }, amount, coinType: { repr } })) } },
  });

  it("tells the story: what went in, who took it, or that it came back", () => {
    const made = move(sender.address, "2026-12-26T10:00:00Z", [[sender.address, "-10000000", USDC.type], [LINK, "10000000", USDC.type], [LINK, "2000000000", "0x2::sui::SUI"]]);
    const claimed = move(LINK, "2026-12-26T11:00:00Z", [[LINK, "-10000000", USDC.type], [RECIPIENT, "10000000", USDC.type]]);
    const back = move(LINK, "2026-12-26T11:00:00Z", [[LINK, "-10000000", USDC.type], [sender.address, "10000000", USDC.type]]);
    const story = claimLink.linkStory(LINK, made, claimed, coins);
    expect(claimLink.moneyText(story.made!.parts)).toBe("$10.00 + 2 SUI");
    expect(story.made!.who).toBe(sender.address);
    expect(story.taken).toMatchObject({ who: RECIPIENT, at: Date.parse("2026-12-26T11:00:00Z") });
    expect(claimLink.linkState(false, story)).toBe("claimed");
    expect(claimLink.linkState(false, claimLink.linkStory(LINK, made, back, coins))).toBe("returned");
    // a link that names someone's passkey but was filled by another: going to that someone is a claim, not a return
    const forged = claimLink.linkStory(LINK, move(stranger.address, "2026-12-26T10:00:00Z", [[LINK, "10000000", USDC.type]]), back, coins);
    expect(claimLink.linkState(false, forged)).toBe("claimed");
  });

  it("believes the address over the history, and admits when it doesn't know", () => {
    const none = claimLink.linkStory(LINK, undefined, undefined, coins);
    expect(none).toEqual({ made: null, taken: null, left: [] });
    const has = (repr: string, totalBalance: string, coinBalance = "0") => ({ coinType: { repr }, totalBalance, coinBalance });
    const left = claimLink.linkStory(LINK, undefined, undefined, coins, [has(USDC.type, "10000000"), has(USDSUI.type, "9999"), has("0x2::sui::SUI", "9000000000", "4000000"), has("0xbad::x::X", "5")]).left;
    // crumbs, SUI that isn't in a coin and strangers' coins don't count as money waiting
    expect(claimLink.moneyText(left)).toBe("$10.00");
    expect(left).toHaveLength(1);
    expect(claimLink.linkState(true, none)).toBe("waiting");
    expect(claimLink.linkState(false, none)).toBe("unknown");
    expect(claimLink.linkState(false, undefined)).toBe("unknown");
    expect(claimLink.linkStory(LINK, move(sender.address, "x", [], "FAILURE"), null, coins).made).toBeNull();
  });

  it("asks the service for seven links at a time, three lookups each", async () => {
    const bodies: { query: string; variables: Record<string, string> }[] = [];
    const fake = (async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as { query: string; variables: Record<string, string> };
      bodies.push(body);
      return { ok: true, json: async () => ({ data: Object.fromEntries(Object.keys(body.variables).flatMap((_, i) => [[`in${i}`, { nodes: [] }], [`out${i}`, { nodes: [] }], [`has${i}`, null]])) }) };
    }) as unknown as typeof fetch;
    const addresses = Array.from({ length: 23 }, (_, i) => `0x${(i + 1).toString(16).padStart(64, "0")}`);
    const stories = await claimLink.readLinkStories({ network: "mainnet", coins }, addresses, { fetch: fake });
    expect(stories.size).toBe(23);
    expect(bodies.map((b) => Object.keys(b.variables).length - 1).sort()).toEqual([2, 7, 7, 7]);
    for (const b of bodies) expect((b.query.match(/transactions\(|multiGetBalances\(/g) ?? []).length).toBeLessThanOrEqual(21);
    expect(await claimLink.readLinkStories({ network: "mainnet", coins }, [], { fetch: fake })).toEqual(new Map());
  });
});

describe("the short form", () => {
  const words = { from: "Ada", note: "Lunch 🍲 on me" };
  const long = () => make(words);

  it("has a code that never changes", async () => {
    // Worked out apart from this code (SHA-256 and base58 in Python): links already sent carry codes like it.
    const id = claimLink.encodeLinkId({ linkKey: Uint8Array.from({ length: 32 }, (_, i) => i), senderKey: Uint8Array.from({ length: 33 }, (_, i) => i + 2) });
    expect(id).toBe("2iiHJfzzcXM9WVKUmQKWoT3uEzKbx7ZGzGhNbBBjdFMkrRyrbwxVbJgjUifnPXUuVmXgv6ShFprWSKcDyw6rBX13zPK");
    expect(await claimLink.shortCode(id)).toBe("X2o6J44Z39o");
    const code = await claimLink.shortCode(idOf(make()));
    expect(claimLink.isShortCode(code)).toBe(true);
    expect(await claimLink.shortCode(idOf(make(undefined, PLAIN, OTHER_SECRET)))).not.toBe(code);
    expect(claimLink.isShortCode(idOf(make()))).toBe(false);
    await expect(claimLink.shortCode("nonsense")).rejects.toThrow(claimLink.ClaimLinkError);
  });

  it("is short, and carries the secret and nothing else", async () => {
    const id = idOf(long());
    const url = claimLink.shortUrl("https://intodreef.xyz/", await claimLink.shortCode(id), SECRET);
    expect(url.length).toBeLessThanOrEqual(60);
    const halves = claimLink.linkFromText(url)!;
    expect(claimLink.isShortCode(halves.id)).toBe(true);
    expect(claimLink.openLink(id, halves.fragment)).toMatchObject({ secret: SECRET, from: null, note: null });
    expect(claimLink.linkFromText(url.replace("#", "%23"))).toEqual(halves);
  });

  it("locks the words with the secret, for this link only", async () => {
    const id = idOf(long());
    const sealed = (await claimLink.sealWords(SECRET, id, words))!;
    expect(sealed.length).toBeLessThanOrEqual(claimLink.SEALED_MAX);
    expect(await claimLink.unsealWords(SECRET, id, sealed)).toEqual(words);
    const none = { from: null, note: null };
    expect(await claimLink.unsealWords(OTHER_SECRET, id, sealed)).toEqual(none);
    expect(await claimLink.unsealWords(SECRET, idOf(make(undefined, PLAIN, OTHER_SECRET)), sealed)).toEqual(none);
    expect(await claimLink.unsealWords(SECRET, id, sealed.slice(0, -2))).toEqual(none);
    expect(await claimLink.unsealWords(SECRET, id, null)).toEqual(none);
    expect(await claimLink.sealWords(SECRET, id, none)).toBeNull();
  });

  it("holds the longest words a link may carry, and hides what a note mustn't say", async () => {
    const id = idOf(long());
    const sealed = (await claimLink.sealWords(SECRET, id, { from: "é".repeat(claimLink.FROM_MAX), note: "🍲".repeat(claimLink.NOTE_MAX) }))!;
    expect(sealed.length).toBeLessThanOrEqual(claimLink.SEALED_MAX);
    const scam = (await claimLink.sealWords(SECRET, id, { from: "GTBank", note: "Go to evil.com" }))!;
    expect(await claimLink.unsealWords(SECRET, id, scam)).toEqual({ from: null, note: null });
  });
});

const shortStores: [string, () => ShortLinkStore][] = [
  ["memory", createMemoryShortLinkStore],
  [
    "postgres",
    () => {
      const db = new PGlite();
      return createSqlShortLinkStore(async (text, params) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[]);
    },
  ],
];
describe.each(shortStores)("short code store (%s)", (_name, create) => {
  it("keeps the first row for a code, and survives a second start", { timeout: 30_000 }, async () => {
    const store = create();
    await store.init();
    await store.init();
    const row = { code: "abcdefghijk", linkId: "one", words: null, createdAtMs: 1_790_000_000_000 };
    expect(await store.get(row.code)).toBeNull();
    expect(await store.add(row)).toEqual(row);
    expect(await store.add({ ...row, linkId: "two", words: "x", createdAtMs: 5 })).toEqual(row);
    expect(await store.get(row.code)).toEqual(row);
  });
});
