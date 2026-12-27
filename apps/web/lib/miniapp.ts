/**
 * ReeF mini apps: the rules both the server and the browser go by.
 *
 * A mini app is a web page somewhere else. It says what it is in a manifest at
 * `/.well-known/reef-miniapp.json` on its own web address, and talks to ReeF
 * through window messages (public/miniapp/sdk.js; the host side is
 * components/miniapp-host.tsx). The spec people build against is
 * docs/miniapps.md: keep the three in step.
 */
import { ANSWER_MS, fetchWithin } from "@umbra/core";
import directory from "./miniapps.json";

export const MINIAPP_PROTOCOL = 1;
export const MANIFEST_PATH = "/.well-known/reef-miniapp.json";

export type MiniAppNetwork = "mainnet" | "testnet";

/** A manifest once read and checked. Every link in it is absolute and on the app's own address. */
export interface MiniApp {
  /** the app's web address, e.g. https://app.example.com: its identity */
  origin: string;
  name: string;
  description: string;
  /** the page ReeF opens */
  homeUrl: string;
  iconUrl: string | null;
  category: string | null;
  networks: MiniAppNetwork[];
  developer: string | null;
}

export class ManifestError extends Error {}

const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** A development address on this computer: allowed over plain http. */
export function isLocalOrigin(origin: string): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
}

/**
 * The web address a mini app lives at, from whatever was typed or listed
 * (a bare host, a full link). Https only, except on this computer.
 */
export function miniAppOrigin(input: string): string {
  const raw = input.trim();
  if (!raw) throw new ManifestError("Enter the app's web address.");
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new ManifestError("That isn't a web address.");
  }
  if (url.username || url.password) throw new ManifestError("That isn't a web address ReeF can open.");
  if (url.protocol !== "https:" && !isLocalOrigin(url.origin)) throw new ManifestError("Mini apps must be served over https.");
  return url.origin;
}

/** A link from a manifest, made absolute. It has to stay on the app's own address. */
function ownLink(value: unknown, origin: string, what: string, required: boolean): string | null {
  const raw = text(value, 2048);
  if (!raw) {
    if (required) throw new ManifestError(`The manifest has no ${what}.`);
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    throw new ManifestError(`The manifest's ${what} isn't a link.`);
  }
  if (url.origin !== origin) throw new ManifestError(`The manifest's ${what} points at another web address.`);
  return url.href;
}

/** Check a manifest fetched from `origin` and turn it into a MiniApp, or say what is wrong with it. */
export function parseManifest(json: unknown, origin: string): MiniApp {
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new ManifestError("The manifest isn't a JSON object.");
  const m = json as Record<string, unknown>;
  if (String(m.version) !== String(MINIAPP_PROTOCOL)) throw new ManifestError(`This ReeF reads version ${MINIAPP_PROTOCOL} manifests.`);
  const name = text(m.name, 40);
  if (!name) throw new ManifestError("The manifest has no name.");
  const networks = (Array.isArray(m.networks) ? m.networks : ["mainnet"]).filter((n): n is MiniAppNetwork => n === "mainnet" || n === "testnet");
  if (!networks.length) throw new ManifestError("The manifest names no network ReeF knows (mainnet, testnet).");
  const developer = m.developer && typeof m.developer === "object" ? text((m.developer as Record<string, unknown>).name, 60) : null;
  return {
    origin,
    name,
    description: text(m.description, 200) ?? "",
    homeUrl: ownLink(m.homeUrl, origin, "homeUrl", true)!,
    iconUrl: ownLink(m.iconUrl, origin, "iconUrl", false),
    category: text(m.category, 24)?.toLowerCase() ?? null,
    networks,
    developer,
  };
}

/** Read an app's manifest through this site's server (an app's own server needn't allow other sites to fetch it). */
export async function fetchMiniApp(origin: string): Promise<MiniApp> {
  const res = await fetchWithin(ANSWER_MS, `/api/miniapp/manifest?origin=${encodeURIComponent(origin)}`);
  const body = (await res.json().catch(() => null)) as { app?: MiniApp; error?: string } | null;
  if (!res.ok || !body?.app) throw new ManifestError(body?.error ?? "Couldn't read that app's manifest.");
  return body.app;
}

/** The apps ReeF lists. Anyone's app opens by its address; being listed is a pull request to miniapps.json. */
export const listedMiniApps: string[] = directory.apps;

/** Where an app runs inside ReeF. */
export const runUrl = (origin: string) => `/apps/run?app=${encodeURIComponent(origin)}`;
