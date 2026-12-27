import { useSyncExternalStore } from "react";

/**
 * The opening of the app, as its screens see it. The phone's own launch picture
 * is ReeF's mark on blue; components/splash.tsx takes it over without a jump and
 * carries the mark to its place on the first screen. Welcome says where that is
 * for somebody with no wallet here: on the walrus's coin.
 */

/** The middle of a mark on the screen, and how large it is there. */
export interface Spot {
  x: number;
  y: number;
  size: number;
}

/** shut: the launch picture is all there is. opening: its mark is on its way. open: it has landed. */
type Phase = "shut" | "opening" | "open";

/** How long the mark is on its way, in milliseconds. */
export const LANDS = 700;

let phase: Phase = "shut";
let spot: Spot | null = null;
const heard = new Set<() => void>();
const tell = () => heard.forEach((f) => f());
const listen = (f: () => void) => {
  heard.add(f);
  return () => void heard.delete(f);
};

export const setPhase = (to: Phase) => {
  phase = to;
  tell();
};
export const usePhase = () => useSyncExternalStore(listen, () => phase);

export const setSpot = (to: Spot | null) => {
  if (to && spot && to.x === spot.x && to.y === spot.y && to.size === spot.size) return;
  spot = to;
  tell();
};
export const useSpot = () => useSyncExternalStore(listen, () => spot);
