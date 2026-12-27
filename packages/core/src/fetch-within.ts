/** How long a server has to answer, all of it, before the app stops waiting. */
export const ANSWER_MS = 30_000;
/** The same when ours has to ask a payment company first, several things one after another. Ours is cut off after a minute itself. */
export const PAYOUT_MS = 65_000;

/**
 * `fetch`, given up on after `ms`. Neither a phone nor a browser ever gives up
 * by itself, so a server that takes the call and then says nothing, or stops
 * halfway through its answer, would keep a person waiting for good. It fails
 * the way a dropped connection does (a TypeError), so whoever tells "no answer"
 * from "the answer was no" is right. `by` is the `fetch` to use when it isn't
 * the one that is there anyway.
 */
export async function fetchWithin(ms: number, url: string | URL | Request, init: RequestInit = {}, by: typeof globalThis.fetch = fetch): Promise<Response> {
  const stop = new AbortController();
  let late: TypeError | null = null;
  // It runs on while the answer is being read, which then fails with the same words. After that, stopping does nothing.
  const timer = setTimeout(() => {
    late = new TypeError(`No answer in ${Math.round(ms / 1000)} seconds`);
    stop.abort(late);
  }, ms);
  // A script that is done otherwise isn't kept open by it.
  (timer as { unref?: () => void }).unref?.();
  const theirs = init.signal;
  if (theirs?.aborted) stop.abort(theirs.reason);
  else theirs?.addEventListener("abort", () => stop.abort(theirs.reason), { once: true });
  try {
    return await by(url, { ...init, signal: stop.signal });
  } catch (e) {
    clearTimeout(timer);
    throw late ?? e;
  }
}
