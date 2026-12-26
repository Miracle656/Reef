"use client";

/**
 * Browsers inside other apps. Tap a link in Instagram, Facebook or TikTok and
 * the page opens in a browser of theirs, where passkeys mostly don't work: on
 * an iPhone only the app's own web addresses may use them, and on Android they
 * are off unless the app asked for them. Some still SAY they support passkeys
 * and then refuse in a few milliseconds, so the app's name is looked at first.
 *
 * WhatsApp opens links in the phone's own browser, so it isn't here.
 */

const APPS: readonly [RegExp, string][] = [
  [/Barcelona/, "Threads"],
  [/Instagram/, "Instagram"],
  [/MessengerForiOS|MESSENGER|Orca-Android/, "Messenger"],
  [/FBAN|FBAV|FB_IAB|FBIOS/, "Facebook"],
  [/musical_ly|trill_|BytedanceWebview|TikTok/i, "TikTok"],
  [/Snapchat/, "Snapchat"],
  [/LinkedInApp/, "LinkedIn"],
  [/Twitter/, "X"],
  [/\bLine\//, "LINE"],
  [/MicroMessenger/, "WeChat"],
  // Not inside an app, but its pages run on Opera's servers and it has no passkeys.
  [/Opera Mini|OPiOS/, "Opera Mini"],
];

export interface InAppBrowser {
  /** whose browser this is */
  app: string;
  phone: "ios" | "android" | "other";
}

/** The app whose browser this page is in, or null in a browser of its own. */
export function inAppBrowser(): InAppBrowser | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent;
  const phone = /iPhone|iPad|iPod/.test(ua) ? "ios" : /Android/.test(ua) ? "android" : "other";
  const named = APPS.find(([mark]) => mark.test(ua))?.[1];
  if (named) return { app: named, phone };
  const w = window as { TelegramWebview?: unknown; TelegramWebviewProxy?: unknown };
  if (w.TelegramWebview || w.TelegramWebviewProxy) return { app: "Telegram", phone };
  return null;
}

/**
 * A link that hands this very page to the phone's real browser, or null where
 * there is none. The part after `#` goes along: it may be the key to someone's
 * money. None of these is promised to work (each app decides), so whoever shows
 * the button also says how to do it by hand and offers to copy the link.
 */
export function openOutside(here: InAppBrowser, address: string): { label: string; href: string } | null {
  if (!/^https:\/\//.test(address)) return null;
  const bare = address.slice("https://".length);
  // Android reads the LAST `#` as the start of its own part, so the page's own survives.
  if (here.phone === "android") return { label: "Open in Chrome", href: `intent://${bare}#Intent;scheme=https;package=com.android.chrome;end` };
  if (here.phone === "ios") {
    if (here.app === "Instagram" || here.app === "Threads") return { label: "Open in Safari", href: `instagram://extbrowser/?url=${encodeURIComponent(address)}` };
    return { label: "Open in Safari", href: `x-safari-https://${bare}` };
  }
  return null;
}

/** How to get out by hand, in the words the app's own menu uses. */
export const wayOut = (here: InAppBrowser): string =>
  here.app === "Opera Mini"
    ? "Copy the link and open it in Chrome."
    : here.phone === "ios"
      ? `Or tap the dots or the share sign in ${here.app}'s corner and choose "Open in browser".`
      : `Or tap the three dots in ${here.app}'s corner and choose "Open in Chrome" or "Open in browser".`;
