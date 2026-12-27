import { describe, expect, it } from "vitest";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { canonicalReactionBytes, canonicalReactionSessionBytes, REACTION_SESSION_MAX_MS, type ReactionMessage, type SignedReaction } from "@umbra/core";
import type { PrismaClient } from "@prisma/client";
import { applyReaction, verifyReaction } from "../reactions";

const NOW = 1_800_000_000_000;
const POST = "0x" + "f".repeat(64);

/** The owner check without a chain: the signature must be the owner's own key's. */
const verifyOwner = async (owner: string, bytes: Uint8Array, signature: string) => {
  try {
    return (await verifyPersonalMessageSignature(bytes, signature)).toSuiAddress() === owner;
  } catch {
    return false;
  }
};

async function setUp(opts: { expiresAt?: number } = {}) {
  const owner = new Ed25519Keypair();
  const device = new Ed25519Keypair();
  const expiresAt = opts.expiresAt ?? NOW + REACTION_SESSION_MAX_MS;
  const grant = (await owner.signPersonalMessage(canonicalReactionSessionBytes(owner.toSuiAddress(), device.toSuiAddress(), expiresAt))).signature;
  const message: ReactionMessage = { kind: "like", postId: POST, reactor: owner.toSuiAddress(), timestamp: NOW, value: 1 };
  const byDevice = (await device.signPersonalMessage(canonicalReactionBytes(message))).signature;
  const session = { key: device.toSuiAddress(), expiresAt, grant };
  return { owner, device, message, byDevice, session };
}
const check = (signed: SignedReaction, now = NOW) => verifyReaction(signed, { now, verifyOwner });

describe("who may like as an account", () => {
  it("the account's own key, with no session", async () => {
    const { owner, message } = await setUp();
    const signature = (await owner.signPersonalMessage(canonicalReactionBytes(message))).signature;
    expect(await check({ message, signature })).toBe(true);
  });

  it("a device key the account granted a session to", async () => {
    const { message, byDevice, session } = await setUp();
    expect(await check({ message, signature: byDevice, session })).toBe(true);
  });

  it("not a device key without the grant, and not a stranger's key with it", async () => {
    const { message, byDevice, session } = await setUp();
    expect(await check({ message, signature: byDevice })).toBe(false);
    const stranger = new Ed25519Keypair();
    const byStranger = (await stranger.signPersonalMessage(canonicalReactionBytes(message))).signature;
    expect(await check({ message, signature: byStranger, session })).toBe(false);
  });

  it("not with a grant signed by someone else, or made out to another key or date", async () => {
    const { message, byDevice, session, device } = await setUp();
    const other = new Ed25519Keypair();
    const forged = (await other.signPersonalMessage(canonicalReactionSessionBytes(message.reactor, device.toSuiAddress(), session.expiresAt))).signature;
    expect(await check({ message, signature: byDevice, session: { ...session, grant: forged } })).toBe(false);
    expect(await check({ message, signature: byDevice, session: { ...session, key: other.toSuiAddress() } })).toBe(false);
    expect(await check({ message, signature: byDevice, session: { ...session, expiresAt: session.expiresAt + 1 } })).toBe(false);
  });

  it("not as a different account than the one that granted it", async () => {
    const { message, byDevice, session, device } = await setUp();
    const victim = new Ed25519Keypair().toSuiAddress();
    const asVictim = { ...message, reactor: victim };
    const signature = (await device.signPersonalMessage(canonicalReactionBytes(asVictim))).signature;
    expect(await check({ message: asVictim, signature, session })).toBe(false);
    expect(await check({ message: asVictim, signature: byDevice, session })).toBe(false);
  });

  it("not once the session has run out, and not one made to last too long", async () => {
    const { message, byDevice, session } = await setUp();
    expect(await check({ message, signature: byDevice, session }, session.expiresAt + 1)).toBe(false);
    const long = await setUp({ expiresAt: NOW + REACTION_SESSION_MAX_MS * 2 });
    expect(await check({ message: long.message, signature: long.byDevice, session: long.session })).toBe(false);
  });
});

describe("when a like was given", () => {
  it("is never later than now, whatever the device's clock says", async () => {
    const { owner, message } = await setUp();
    const kept: bigint[] = [];
    const prisma = { reaction: { upsert: async (row: { create: { timestamp: bigint }; update: { timestamp: bigint } }) => kept.push(row.create.timestamp, row.update.timestamp) } } as unknown as PrismaClient;
    for (const timestamp of [NOW + 8 * 60_000, NOW - 8 * 60_000]) {
      const at = { ...message, timestamp };
      const signature = (await owner.signPersonalMessage(canonicalReactionBytes(at))).signature;
      expect(await applyReaction(prisma, { message: at, signature }, { now: NOW, verifyOwner })).toBe(true);
    }
    expect(kept.map(Number)).toEqual([NOW, NOW, NOW - 8 * 60_000, NOW - 8 * 60_000]);
  });
});
