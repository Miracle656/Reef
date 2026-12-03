import * as SecureStore from "expo-secure-store";
import type { ReactionSession } from "@umbra/core";

/**
 * Where this phone keeps the key a passkey allowed to like, repost and
 * bookmark for 30 days (see lib/gasless.ts). On its own so that signing out
 * (lib/auth.tsx) can forget it without importing the signing code.
 */
export interface StoredReactionSession extends ReactionSession {
  /** the phone's key (`suiprivkey…`). It can only react: see ReactionSessionSchema in core. */
  secret: string;
}

const sessionKey = (owner: string) => `reef.reaction-session.${owner.toLowerCase()}`;
/** Don't hand out a session about to run out mid-scroll. */
const NEARLY_OVER_MS = 60 * 60 * 1000;
const inMemory = new Map<string, StoredReactionSession>();

export async function readReactionSession(owner: string): Promise<StoredReactionSession | null> {
  let found = inMemory.get(owner) ?? null;
  if (!found) {
    try {
      const raw = await SecureStore.getItemAsync(sessionKey(owner));
      const parsed = raw ? (JSON.parse(raw) as Partial<StoredReactionSession>) : null;
      if (parsed && typeof parsed.secret === "string" && typeof parsed.key === "string" && typeof parsed.grant === "string" && typeof parsed.expiresAt === "number") {
        found = parsed as StoredReactionSession;
        inMemory.set(owner, found);
      }
    } catch {
      /* nothing kept, or junk: start a new session */
    }
  }
  return found && found.expiresAt - Date.now() > NEARLY_OVER_MS ? found : null;
}

export async function writeReactionSession(owner: string, session: StoredReactionSession): Promise<void> {
  inMemory.set(owner, session);
  await SecureStore.setItemAsync(sessionKey(owner), JSON.stringify(session)).catch(() => undefined);
}

/** Signing out forgets the wallet's reaction key. */
export async function forgetReactionSession(owner: string | null | undefined): Promise<void> {
  inMemory.clear();
  if (owner) await SecureStore.deleteItemAsync(sessionKey(owner)).catch(() => undefined);
}
