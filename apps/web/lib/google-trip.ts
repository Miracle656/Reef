/**
 * "Is this email yours?", asked of Google. Add money needs it when the payment
 * partner already has the email somebody typed (`onramp.EmailProof` in
 * @umbra/core says why, and the server there decides).
 *
 * It is a trip: the whole page leaves for Google and comes back through
 * /auth/native. Not a pop-up, which phones block or open behind the page. What
 * was typed waits in this tab meanwhile (sessionStorage) and goes to nobody:
 * Google gets the email and a code. It waits until the question is behind them,
 * so that a reload, or picking another account on Google's own page, finds it
 * again; then Add money takes it out (`dropTrip`).
 */
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { onramp } from "@umbra/core";

/** Where Google sends people back to. It is the one address on the list of the client that asks (`GOOGLE_CLIENT` in lib/server/onramp.ts). */
const RETURN_TO = "https://intodreef.xyz/auth/native";
/** Nothing but these answers comes back there: the phone app's sign-in has always come back to another address. */
export const RETURN_HOST = new URL(RETURN_TO).hostname;
/** What the server gives in place of a client in a rehearsal, which has no Google in it. */
export const REHEARSAL = "rehearsal";

/** Google's own pages can take a while: a password, a second phone. */
const TRIP_MS = 30 * 60_000;
/** The server takes an answer for this long. */
const ANSWER_MS = 10 * 60_000;
const KEPT = "reef:add:trip";
/** What `state` starts with, so the return page can tell this answer from any other. */
const MARK = "add.";

/** What was typed before leaving, to carry on with. */
export interface Trip {
  owner: string;
  amount: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  /** see `another` in the message this ends up in */
  another: boolean;
  /** their NIN was turned down as used, so there is no sense in asking for it again */
  ninUsed: boolean;
}
type Answer = "yes" | "no" | "none";
interface Kept {
  trip: Trip;
  state: string;
  salt: string;
  atMs: number;
  answer: Answer;
  token?: string;
  answeredAtMs?: number;
}
/** Somebody who is back. `none`: they came back by themselves, without going through with it, or too long ago. */
export interface Back {
  trip: Trip;
  answer: Answer;
  proof: onramp.EmailProof | null;
}

const random = (): string => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");

function read(): Kept | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") as Kept | null;
    return kept && Date.now() - kept.atMs < TRIP_MS ? kept : null;
  } catch {
    return null;
  }
}

/** False where the browser keeps nothing (blocked site data, some private windows). */
function write(kept: Kept): boolean {
  try {
    sessionStorage.setItem(KEPT, JSON.stringify(kept));
    return true;
  } catch {
    return false;
  }
}

/** Leave for Google. `choose` makes Google ask which account: the one it took by itself wasn't the one. */
export async function leaveForGoogle(client: string, trip: Trip, choose: boolean): Promise<void> {
  const state = MARK + random();
  const salt = random();
  const nonce = await onramp.emailProofNonce(normalizeSuiAddress(trip.owner), salt);
  if (!write({ trip, state, salt, atMs: Date.now(), answer: "none" })) {
    throw new Error("This browser can't keep your place while you're at Google. Open ReeF in another one, or use a different email.");
  }
  if (client === REHEARSAL) {
    const part = (v: unknown) => btoa(JSON.stringify(v)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    window.location.assign(`/auth/native#${new URLSearchParams({ state, id_token: `${part({ alg: "none" })}.${part({ email: trip.email, nonce })}.` })}`);
    return;
  }
  const ask = new URLSearchParams({ client_id: client, redirect_uri: RETURN_TO, response_type: "id_token", scope: "openid email", nonce, state, login_hint: trip.email });
  if (choose) ask.set("prompt", "select_account");
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${ask}`);
}

/** Whether what Google sent back belongs here. Anybody can write a link with any `state`, but not change the nonce in a signed answer. */
export const isTrip = (said: URLSearchParams): boolean => Boolean(said.get("state")?.startsWith(MARK) || onramp.readUnproven(said.get("id_token") ?? "").nonce?.startsWith(onramp.EMAIL_PROOF_NONCE));

/** The return page: put Google's answer with the trip it belongs to. False when no trip of this tab is waiting, and the answer is dropped. */
export function keepAnswer(said: URLSearchParams): boolean {
  const kept = read();
  if (!kept) return false;
  // Another trip's answer. Theirs is still to come, so they go back to where they are.
  if (kept.state !== said.get("state")) return true;
  const token = said.get("id_token");
  // (Where it can't be kept, it is as if they had come back by themselves.)
  write({ ...kept, answer: token ? "yes" : "no", token: token ?? undefined, answeredAtMs: Date.now() });
  return true;
}

/** The server turned the answer down. Their place is kept, and the same trip can still bring another: on Google's own page, say, with the right account. */
export function dropAnswer(): void {
  const kept = read();
  if (kept) write({ ...kept, answer: "none", token: undefined, answeredAtMs: undefined });
}

/** Add money, as it opens: what somebody who is back left here. */
export function waitingTrip(): Back | null {
  const kept = read();
  if (!kept) return null;
  const late = Date.now() - (kept.answeredAtMs ?? 0) > ANSWER_MS;
  if (kept.answer === "none" || late) return { trip: kept.trip, answer: "none", proof: null };
  return { trip: kept.trip, answer: kept.answer, proof: kept.answer === "yes" && kept.token ? { token: kept.token, salt: kept.salt } : null };
}

/** Nothing waits any more, and nothing typed is left in this tab. */
export function dropTrip(): void {
  try {
    sessionStorage.removeItem(KEPT);
  } catch {
    /* storage is off, so nothing was kept either */
  }
}
