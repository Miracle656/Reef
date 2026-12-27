import { claimLink, payRequest } from "@umbra/core";

/**
 * Web addresses of ReeF's that the phone hands to this app (app.json,
 * `intentFilters`), as this app's own screens: a money link, and a request to
 * be paid. Must never throw: an address that can't be read opens as it is.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const url = new URL(path);
    if (url.protocol !== "https:" && url.protocol !== "http:") return path;
    if (url.pathname === payRequest.PAY_PATH) return `/pay?q=${encodeURIComponent(url.search.slice(1))}`;
    if (url.pathname.startsWith(`${claimLink.CLAIM_PATH}/`)) return `${url.pathname}${url.hash}`;
  } catch {
    /* not a web address */
  }
  return path;
}
