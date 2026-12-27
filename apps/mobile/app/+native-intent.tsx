import { claimLink } from "@umbra/core";
import { screenFor } from "@/lib/scanned";

/**
 * Web addresses of ReeF's that the phone hands to this app (app.json,
 * `intentFilters`), as this app's own screens: a money link, and a request to
 * be paid. Must never throw: an address that can't be read opens as it is.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const screen = screenFor(path);
    if (screen) return screen;
    // A money link with something missing: its own screen says so.
    const url = new URL(path);
    if (/^https?:$/.test(url.protocol) && url.pathname.startsWith(`${claimLink.CLAIM_PATH}/`)) return `${url.pathname}${url.hash}`;
  } catch {
    /* not a web address */
  }
  return path;
}
