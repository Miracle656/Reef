import { claimLink, payRequest } from "@umbra/core";

/**
 * The screen of this app that a scanned or pasted web address opens, when it is
 * one of ReeF's: a money link, or a request to be paid. Null for anything else.
 * Nothing in it is trusted here, the site it names included: the screen reads
 * it and checks it, as it does when the phone hands one over
 * (app/+native-intent.tsx).
 */
export function screenFor(text: string): string | null {
  const link = claimLink.linkFromText(text);
  if (link) return `${claimLink.CLAIM_PATH}/${link.id}${link.fragment}`;
  const v = text.trim();
  if (v.length > 2_000 || !/^https?:\/\//i.test(v)) return null;
  try {
    const url = new URL(v);
    if (url.pathname.replace(/\/+$/, "") !== payRequest.PAY_PATH) return null;
    // Encoded twice because expo-router decodes twice: a note with an "&" in it would come apart.
    return `/pay?q=${encodeURIComponent(encodeURIComponent(url.search.slice(1)))}`;
  } catch {
    return null;
  }
}
