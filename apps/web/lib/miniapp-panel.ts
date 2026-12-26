"use client";

/**
 * Which mini app is open in the side panel, and which ones this browser has
 * opened before ("Your apps"). The panel sits beside whatever page is showing
 * and stays open while the person moves around ReeF.
 */
import { useSyncExternalStore } from "react";
import { listedMiniApps } from "./miniapp";

const RECENT_KEY = "reef:miniapp:recent";
const MAX_RECENT = 12;

/** A listed app's own site, shown in a frame as it is: it isn't a mini app, so ReeF's wallet isn't in it. */
export interface FramedSite {
  /** the app's id in the directory (`llama:<slug>`) */
  id: string;
  name: string;
  iconUrl: string | null;
  /** the address to show, already checked to allow a frame (/api/apps/frame) */
  url: string;
}

interface PanelState {
  /** the open mini app's web address, or null */
  origin: string | null;
  /** or a listed app's site, open in a plain frame */
  site?: FramedSite;
  /** tucked away at the bottom of the screen, still running */
  minimized: boolean;
}

let state: PanelState = { origin: null, minimized: false };
const listeners = new Set<() => void>();
const set = (next: PanelState) => {
  state = next;
  for (const fn of listeners) fn();
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

let recentCache: { raw: string; list: string[] } = { raw: "", list: [] };
/** Opened before, newest first, then the listed apps not yet opened. The same array until it changes. */
function yourApps(): string[] {
  const recent = readRecent();
  const all = [...recent, ...listedMiniApps.filter((o) => !recent.includes(o))];
  const raw = all.join("\n");
  if (raw !== recentCache.raw) recentCache = { raw, list: all };
  return recentCache.list;
}

export function openMiniApp(origin: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([origin, ...readRecent().filter((o) => o !== origin)].slice(0, MAX_RECENT)));
  } catch {
    /* not remembered: it still opens */
  }
  set({ origin, minimized: false });
}
/** Open a listed app's own site in the panel. Not remembered in "Your apps": those are mini apps. */
export const openSite = (site: FramedSite) => set({ origin: null, site, minimized: false });
export const closeMiniApp = () => set({ origin: null, minimized: false });
export const minimizeMiniApp = (minimized: boolean) => set({ ...state, minimized });

const closed: PanelState = { origin: null, minimized: false };
export const useMiniAppPanel = () => useSyncExternalStore(subscribe, () => state, () => closed);

const none: string[] = [];

// ---- listed apps opened from here -----------------------------------------------------

const VISITED_KEY = "reef:apps:visited";
let visitedCache: { raw: string; list: string[] } = { raw: "", list: [] };
function visited(): string[] {
  let raw = "[]";
  try {
    raw = localStorage.getItem(VISITED_KEY) ?? "[]";
  } catch {
    /* storage is blocked: nothing is remembered */
  }
  if (raw !== visitedCache.raw) {
    let list: string[] = [];
    try {
      const v = JSON.parse(raw) as unknown;
      if (Array.isArray(v)) list = v.filter((x): x is string => typeof x === "string");
    } catch {
      /* junk in it */
    }
    visitedCache = { raw, list };
  }
  return visitedCache.list;
}
/** Remember that this person opened a listed app (`llama:<slug>`). Kept in this browser only. */
export function noteVisit(id: string) {
  try {
    localStorage.setItem(VISITED_KEY, JSON.stringify([id, ...visited().filter((x) => x !== id)].slice(0, MAX_RECENT)));
  } catch {
    /* not remembered */
  }
  for (const fn of listeners) fn();
}
/** The listed apps opened before, newest first. */
export const useVisited = () => useSyncExternalStore(subscribe, visited, () => none);

/** The apps to show in "Your apps". Only the listed ones while the page renders on the server. */
export const useYourApps = () => useSyncExternalStore(subscribe, yourApps, () => (listedMiniApps.length ? listedMiniApps : none));
