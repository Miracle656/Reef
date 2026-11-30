/**
 * Zod schemas shared between `@umbra/core`, the indexer, and the apps.
 *
 * Two layers:
 *  - `*EventSchema` — the raw `parsedJson` shape emitted on-chain (Move u64 ->
 *    string, addresses/IDs -> "0x..", Option<String> -> string|null).
 *  - domain schemas (`Profile`, `Post`, ...) — camelCase, what the feed API returns.
 */
import { z } from "zod";

const SuiAddress = z.string().regex(/^0x[0-9a-fA-F]+$/, "expected 0x-prefixed hex");
const U64String = z.string().regex(/^\d+$/, "expected u64 as decimal string");

// ---- on-chain event payloads (parsedJson) ----------------------------------

export const ProfileCreatedEventSchema = z.object({
  profile_id: SuiAddress,
  owner: SuiAddress,
  handle: z.string(),
  display_name: z.string(),
  bio: z.string(),
  avatar_blob_id: z.string().nullable(),
  suins_name: z.string().nullable(),
  created_at_ms: U64String,
});

export const ProfileUpdatedEventSchema = z.object({
  profile_id: SuiAddress,
  owner: SuiAddress,
  handle: z.string(),
  display_name: z.string(),
  bio: z.string(),
  avatar_blob_id: z.string().nullable(),
  updated_at_ms: U64String,
});

export const PostCreatedEventSchema = z.object({
  post_id: SuiAddress,
  author: SuiAddress,
  text: z.string(),
  media: z.array(z.string()),
  reply_to: SuiAddress.nullable(),
  created_at_ms: U64String,
});

export const PostEditedEventSchema = z.object({
  post_id: SuiAddress,
  author: SuiAddress,
  text: z.string(),
  media: z.array(z.string()),
  updated_at_ms: U64String,
});

export const PostDeletedEventSchema = z.object({
  post_id: SuiAddress,
  author: SuiAddress,
});

export const FollowedEventSchema = z.object({
  follower: SuiAddress,
  followee: SuiAddress,
  created_at_ms: U64String,
});

export const UnfollowedEventSchema = z.object({
  follower: SuiAddress,
  followee: SuiAddress,
});

export type ProfileCreatedEvent = z.infer<typeof ProfileCreatedEventSchema>;
export type ProfileUpdatedEvent = z.infer<typeof ProfileUpdatedEventSchema>;
export type PostCreatedEvent = z.infer<typeof PostCreatedEventSchema>;
export type PostEditedEvent = z.infer<typeof PostEditedEventSchema>;
export type PostDeletedEvent = z.infer<typeof PostDeletedEventSchema>;
export type FollowedEvent = z.infer<typeof FollowedEventSchema>;
export type UnfollowedEvent = z.infer<typeof UnfollowedEventSchema>;

// ---- domain models (feed API responses) ------------------------------------

export const ProfileSchema = z.object({
  id: SuiAddress,
  owner: SuiAddress,
  handle: z.string(),
  displayName: z.string(),
  bio: z.string(),
  avatarBlobId: z.string().nullable(),
  suinsName: z.string().nullable(),
  createdAtMs: z.number().int(),
  updatedAtMs: z.number().int(),
  followersCount: z.number().int().nonnegative().default(0),
  followingCount: z.number().int().nonnegative().default(0),
});

export const PostSchema = z.object({
  id: SuiAddress,
  author: SuiAddress,
  text: z.string(),
  media: z.array(z.string()),
  replyTo: SuiAddress.nullable(),
  createdAtMs: z.number().int(),
  updatedAtMs: z.number().int(),
  deleted: z.boolean().default(false),
  likeCount: z.number().int().nonnegative().default(0),
  replyCount: z.number().int().nonnegative().default(0),
});

export type Profile = z.infer<typeof ProfileSchema>;
export type Post = z.infer<typeof PostSchema>;

// ---- off-chain signed reactions (verified + aggregated by the indexer) ------

export const ReactionKindSchema = z.enum(["like", "repost", "bookmark"]);

/** Payload the client signs (deterministic JSON) for an off-chain reaction. */
export const ReactionMessageSchema = z.object({
  kind: ReactionKindSchema,
  postId: SuiAddress,
  reactor: SuiAddress,
  /** unix ms; bounds replay and lets the indexer keep the latest intent */
  timestamp: z.number().int(),
  /** "1" to add, "0" to remove */
  value: z.union([z.literal(0), z.literal(1)]),
});

/**
 * A device's standing permission to react for an account. A passkey shows a
 * prompt for every signature, and nobody wants a fingerprint prompt per like,
 * so the account signs this once (`grant`) to name a key that lives in the
 * browser, and that key signs the likes until `expiresAt`. The key can do
 * nothing else: it is not the account's key, so it can't post, follow or move
 * money, and the grant's text says so in words.
 */
export const ReactionSessionSchema = z.object({
  /** the Sui address of the device's reaction key */
  key: SuiAddress,
  /** unix ms; at most REACTION_SESSION_MAX_MS from when it was made */
  expiresAt: z.number().int(),
  /** the account's personal-message signature over canonicalReactionSessionBytes */
  grant: z.string(),
});

export const SignedReactionSchema = z.object({
  message: ReactionMessageSchema,
  /**
   * base64 Sui personal-message signature over canonicalReactionBytes(message):
   * by the reactor's own key, or, when `session` is given, by the session's key.
   */
  signature: z.string(),
  session: ReactionSessionSchema.optional(),
});

export type ReactionMessage = z.infer<typeof ReactionMessageSchema>;
export type SignedReaction = z.infer<typeof SignedReactionSchema>;
export type ReactionSession = z.infer<typeof ReactionSessionSchema>;

/** The longest a reaction session may run: 30 days. */
export const REACTION_SESSION_MAX_MS = 30 * 24 * 60 * 60 * 1000;

/** What an account signs to let a device's key react for it. Readable on purpose: it is shown in some wallets. */
export function canonicalReactionSessionBytes(owner: string, key: string, expiresAt: number): Uint8Array {
  return new TextEncoder().encode(
    `ReeF: let this device like and react to posts as ${owner} until ${new Date(expiresAt).toISOString()}. ` +
      `It can't post, follow or move money.
reef:reaction-session:${owner}:${key}:${expiresAt}`,
  );
}

/** Canonical bytes a client signs for a reaction (stable key order). */
export function canonicalReactionBytes(m: ReactionMessage): Uint8Array {
  const canonical = `umbra:reaction:${m.kind}:${m.postId}:${m.reactor}:${m.value}:${m.timestamp}`;
  return new TextEncoder().encode(canonical);
}

// ---- stories / status (24h ephemeral, signature-verified, indexer-hosted) ---

/** Payload the client signs to post a story. Media is a public Walrus blob. */
export const StatusMessageSchema = z.object({
  owner: SuiAddress,
  type: z.enum(["text", "image"]),
  content: z.string().max(280),
  mediaBlobId: z.string().max(120).nullish(),
  /** background color for text stories, e.g. "#0a84ff" */
  bg: z.string().max(24).nullish(),
  timestamp: z.number().int(),
});

export const SignedStatusSchema = z.object({
  message: StatusMessageSchema,
  /** base64 Sui personal-message signature over canonicalStatusBytes(message) */
  signature: z.string(),
});

export type StatusMessage = z.infer<typeof StatusMessageSchema>;
export type SignedStatus = z.infer<typeof SignedStatusSchema>;

/** Canonical bytes for a story post (content last — it's free text). */
export function canonicalStatusBytes(m: StatusMessage): Uint8Array {
  const canonical = `umbra:status:${m.owner}:${m.type}:${m.mediaBlobId ?? ""}:${m.bg ?? ""}:${m.timestamp}:${m.content}`;
  return new TextEncoder().encode(canonical);
}

/** Payload the client signs to delete one of their stories. */
export const StatusDeleteMessageSchema = z.object({
  owner: SuiAddress,
  statusId: z.string().max(64),
  timestamp: z.number().int(),
});

export const SignedStatusDeleteSchema = z.object({
  message: StatusDeleteMessageSchema,
  signature: z.string(),
});

export type StatusDeleteMessage = z.infer<typeof StatusDeleteMessageSchema>;
export type SignedStatusDelete = z.infer<typeof SignedStatusDeleteSchema>;

export function canonicalStatusDeleteBytes(m: StatusDeleteMessage): Uint8Array {
  return new TextEncoder().encode(`umbra:status-delete:${m.owner}:${m.statusId}:${m.timestamp}`);
}

// ---- wallet linking (verified addresses, Farcaster-style) ------------------

/**
 * Bind an external (funded) wallet to a zkLogin social account. The EXTERNAL
 * wallet signs this, proving control of `linked` + intent to link it to `owner`
 * (the social/zkLogin address). The indexer verifies the signature.
 */
export const WalletLinkMessageSchema = z.object({
  /** zkLogin / social address the wallet is being linked to */
  owner: SuiAddress,
  /** external wallet being linked (the signer) */
  linked: SuiAddress,
  timestamp: z.number().int(),
});

export const SignedWalletLinkSchema = z.object({
  message: WalletLinkMessageSchema,
  /** base64 personal-message signature by `linked` over canonicalWalletLinkBytes */
  signature: z.string(),
});

export type WalletLinkMessage = z.infer<typeof WalletLinkMessageSchema>;
export type SignedWalletLink = z.infer<typeof SignedWalletLinkSchema>;

export function canonicalWalletLinkBytes(m: WalletLinkMessage): Uint8Array {
  return new TextEncoder().encode(`umbra:link:${m.owner}:${m.linked}:${m.timestamp}`);
}

// ---- recovery passkeys (#10) -------------------------------------------------

/**
 * Record (or forget) a recovery passkey for an account. The on-chain
 * `AddressAliases` set decides who can sign; this stores what the chain doesn't:
 * the WebAuthn credential id + public key a new device needs, and a label.
 * Signed by `owner` (or one of its aliases), so nobody else can add or remove
 * records for an account.
 */
export const PasskeyRecordMessageSchema = z.object({
  action: z.enum(["add", "remove"]),
  /** the account the passkey can sign for (the zkLogin address) */
  owner: SuiAddress,
  /** the passkey's own Sui address (must match `publicKey`) */
  passkey: SuiAddress,
  /** base64 compressed secp256r1 public key (33 bytes) */
  publicKey: z.string().max(64),
  /** base64url WebAuthn credential id */
  credentialId: z.string().max(1024),
  label: z.string().max(64),
  timestamp: z.number().int(),
});

export const SignedPasskeyRecordSchema = z.object({
  message: PasskeyRecordMessageSchema,
  /** base64 personal-message signature by `owner` (or an alias) over canonicalPasskeyRecordBytes */
  signature: z.string(),
});

export type PasskeyRecordMessage = z.infer<typeof PasskeyRecordMessageSchema>;
export type SignedPasskeyRecord = z.infer<typeof SignedPasskeyRecordSchema>;

export function canonicalPasskeyRecordBytes(m: PasskeyRecordMessage): Uint8Array {
  return new TextEncoder().encode(
    `reef:passkey:${m.action}:${m.owner}:${m.passkey}:${m.publicKey}:${m.credentialId}:${m.timestamp}:${m.label}`,
  );
}
