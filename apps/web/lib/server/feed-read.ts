import { posesAsReef } from "@umbra/core/names";
import { socialApiUrl } from "@/lib/social-api";

/** What a link preview needs of a post, and of a person. */
export type SharedPost = { id: string; author: string; text: string; media: string[] };
export type SharedPerson = { owner: string; handle: string; displayName: string | null; bio: string | null; avatarBlobId: string | null };

/** What one preview asks for: when that has to be over, and whether something went without an answer. */
export type Asking = { signal: AbortSignal; missed: boolean };
export const asking = (ms: number): Asking => ({ signal: AbortSignal.timeout(ms), missed: false });
/** The longest a preview's words wait for each answer. */
const WAIT_MS = 6_000;
type Kept = Pick<RequestInit, "cache" | "next">;

/** Ask the feed's server something for a link preview. Null when it has no answer: the preview then says less, and the page is never held up for long. */
async function ask<T>(name: string, input: unknown, kept: Kept, of = asking(WAIT_MS)): Promise<T | null> {
  try {
    const r = await fetch(`${socialApiUrl()}/trpc/${name}?input=${encodeURIComponent(JSON.stringify(input))}`, { ...kept, signal: of.signal });
    if (!r.ok) throw new Error(`The feed's server answered ${r.status}`);
    return ((await r.json()) as { result?: { data?: T | null } }).result?.data ?? null;
  } catch {
    of.missed = true;
    return null;
  }
}

/** Null for one that was taken down, too. Asked for afresh each time: an answer that was kept is given once more, however old it is, before it is asked for again. */
export const sharedPost = (id: string, of?: Asking) => ask<SharedPost>("post", { id }, { cache: "no-store" }, of);

/** What a card may call somebody. One who calls themselves ReeF's own help desk goes by their handle, and where that says it too by nothing at all: a post of theirs is by "Someone". */
const named = (p: SharedPerson | null) => (!p || posesAsReef(p.handle) ? null : posesAsReef(p.displayName ?? "") ? { ...p, displayName: null } : p);

const A_WHILE: Kept = { next: { revalidate: 300 } };
export const personCalled = (handle: string, of?: Asking) => ask<SharedPerson>("profileByHandle", { handle: handle.toLowerCase() }, A_WHILE, of).then(named);
export const personAt = (address: string, of?: Asking) => ask<SharedPerson>("profileByAddress", { address }, A_WHILE, of).then(named);

/** A stored picture as it is, or null. The feed's server says "not there" whatever went wrong at the store, so any answer without a picture counts as none. */
export async function storedPicture(blobId: string | null | undefined, of: Asking): Promise<Buffer | null> {
  if (!blobId || !/^[\w-]{1,80}$/.test(blobId)) return null;
  try {
    const r = await fetch(`${socialApiUrl()}/img/${blobId}`, { signal: of.signal });
    if (r.ok) return Buffer.from(await r.arrayBuffer());
    of.missed = true;
    return null;
  } catch {
    of.missed = true;
    return null;
  }
}
