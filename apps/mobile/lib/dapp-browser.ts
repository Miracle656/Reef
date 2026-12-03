import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { REEF_SDK_SOURCE } from "./reef-sdk-source";

/**
 * The in-app browser's side of the mini app protocol (repo CLAUDE.md D-21).
 *
 * On the web an app must add ReeF's script itself. Here the app puts that same
 * script into whatever page it is showing, so any Sui app finds "ReeF" in its
 * wallet list with nothing done on its side. The page talks to the app over
 * the web view's bridge instead of to a parent frame; everything else is the
 * protocol as written in docs/miniapps.md.
 */

export const PROTOCOL = 1;

/** A token for one browser screen. Requests must carry it, and only the page's top frame is given it. */
export const newBridgeToken = () => Crypto.randomUUID();

/**
 * What to run in a page before its own scripts: hand the SDK its token, then
 * the SDK itself. The SDK takes the token and removes it from the page. Frames
 * inside the page are never given this, so an advert in a frame can't ask the
 * wallet for anything.
 */
export const injectedScript = (token: string) => `window.__REEF_NATIVE__=${JSON.stringify({ token })};\n${REEF_SDK_SOURCE}\n;true;`;

/** Script that hands the page one protocol message (an answer or an event). */
export function deliverScript(message: unknown): string {
  // JSON inside a JS string inside the script: nothing in the message can end up as code.
  return `window.__reefNativeReceive&&window.__reefNativeReceive(${JSON.stringify(JSON.stringify(message))});true;`;
}

export interface BridgeRequest {
  id: number;
  method: string;
  params: Record<string, unknown>;
}

/** Read what a page posted. Null for anything that isn't a request carrying this screen's token. */
export function parseRequest(data: string, token: string): BridgeRequest | null {
  if (data.length > 600 * 1024) return null;
  let m: unknown;
  try {
    m = JSON.parse(data);
  } catch {
    return null;
  }
  if (!m || typeof m !== "object") return null;
  const r = m as { reef?: unknown; id?: unknown; method?: unknown; params?: unknown; token?: unknown };
  if (r.reef !== PROTOCOL || r.token !== token || typeof r.id !== "number" || typeof r.method !== "string") return null;
  return { id: r.id, method: r.method, params: r.params && typeof r.params === "object" ? (r.params as Record<string, unknown>) : {} };
}

/** `https://app.example.com` for a page's address; null for anything that isn't an https page on a named host. */
export function pageOrigin(url: string | null | undefined): string | null {
  try {
    const u = new URL(url ?? "");
    if (u.protocol !== "https:" || !u.hostname.includes(".")) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** What someone typed in the address bar, as an https address. Null when it isn't one. */
export function typedAddress(typed: string): string | null {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  return pageOrigin(withScheme) ? new URL(withScheme).toString() : null;
}

// ---- which sites a wallet has connected to (this phone only)
const key = (address: string) => `reef.dapps.${address.toLowerCase()}`;

export async function readConnected(address: string): Promise<string[]> {
  try {
    const list = JSON.parse((await SecureStore.getItemAsync(key(address))) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function writeConnected(address: string, origins: string[]): Promise<void> {
  await SecureStore.setItemAsync(key(address), JSON.stringify(origins.slice(-100))).catch(() => undefined);
}
