/**
 * SERVER-ONLY. Reads Google's signed answer (an ID token) to one question: is
 * this email yours? Used when the payment partner already has the email somebody
 * typed, so that person can use the identity they have there (see `./service`).
 *
 * An answer counts only if Google signed it, for ReeF, for the wallet that asks,
 * in the last ten minutes. The email in it is compared and forgotten: nothing of
 * this is kept or logged, and it signs nobody in. The account is still the passkey.
 */
import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import { emailProofNonce, isGooglesMailbox, type EmailProof } from "./index";

export type ProvenEmail =
  | { ok: true; email: string }
  /** `again`: this answer doesn't hold (too old, another wallet's, not Google's). `not-google`: it holds, and Google can't speak for that mailbox. */
  | { ok: false; why: "again" | "not-google" };

/** Google's public keys. The library keeps them and fetches new ones when a signature names one it hasn't seen. */
const GOOGLE_KEYS = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
/** Google's own limit is an hour. The trip there and back takes a minute or two. */
const GOOD_FOR = "10 minutes";
const CLOCKS_APART = 60;

/** The library couldn't get Google's keys. That says nothing about the answer. */
const noKeys = (e: unknown): boolean => !(e instanceof errors.JOSEError) || e instanceof errors.JWKSTimeout || e.code === "ERR_JOSE_GENERIC";

export function createGoogleEmailCheck(opts: { clientId: string; keys?: JWTVerifyGetKey; now?: () => number }): (owner: string, proof: EmailProof) => Promise<ProvenEmail> {
  const keys = opts.keys ?? createRemoteJWKSet(new URL(GOOGLE_KEYS));
  const now = opts.now ?? Date.now;
  /** Throws only when Google's keys can't be read: then the answer is neither good nor bad. */
  return async (owner, { token, salt }) => {
    let said: JWTPayload;
    try {
      said = (await jwtVerify(token, keys, { issuer: ISSUERS, audience: opts.clientId, algorithms: ["RS256"], maxTokenAge: GOOD_FOR, clockTolerance: CLOCKS_APART, currentDate: new Date(now()), requiredClaims: ["exp", "nonce", "email"] })).payload;
    } catch (e) {
      if (noKeys(e)) throw e;
      return { ok: false, why: "again" };
    }
    const sure = said.email_verified === true || said.email_verified === "true";
    if (typeof said.email !== "string" || !sure || said.nonce !== (await emailProofNonce(owner, salt))) return { ok: false, why: "again" };
    const email = said.email.toLowerCase();
    return isGooglesMailbox(email, said.hd) ? { ok: true, email } : { ok: false, why: "not-google" };
  };
}
