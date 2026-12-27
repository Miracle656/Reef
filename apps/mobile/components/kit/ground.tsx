import { createContext, useContext, useMemo, type ReactNode } from "react";
import { TONE, type Tone } from "@umbra/ui/tones";
import { useWalletTheme } from "@/lib/wallet-theme";

/**
 * What something is written on: the page's own ground, light or dark, or one of
 * ReeF's colours. Everything in this folder asks `useGround()` for its colours,
 * so the same button, field or line of text is right on both. On a colour it is
 * always ink, in light and in dark (`.on-tint` on the web).
 */
export interface Ground {
  ink: string;
  soft: string;
  faint: string;
  /** behind a pill, a chip, a quiet button */
  muted: string;
  border: string;
  /** a field to type in, and a card */
  field: string;
  danger: string;
  /** written on ink */
  onInk: string;
  /** the colour itself, when it is one */
  tint: string | null;
  /** what the ground is painted with */
  paint: string;
}

const INK = "#15151a";
const PAPER = "#f6f5f1";

const LIGHT: Ground = { ink: INK, soft: "#3a3a42", faint: "#6f6f7a", muted: "#d9d3c6", border: "rgba(21,21,26,0.12)", field: PAPER, danger: "#b3261e", onInk: PAPER, tint: null, paint: "#e7e4dc" };
const DARK: Ground = { ink: "#f3f3f5", soft: "#b4b4bf", faint: "#8b8b97", muted: "#24242a", border: "rgba(255,255,255,0.13)", field: "#1c1c20", danger: "#ff8a80", onInk: INK, tint: null, paint: "#000000" };
const onColour = (tint: string): Ground => ({ ink: INK, soft: "#2b2b32", faint: "rgba(21,21,26,0.68)", muted: "rgba(21,21,26,0.10)", border: "rgba(21,21,26,0.16)", field: PAPER, danger: "#86150b", onInk: PAPER, tint, paint: tint });

const Here = createContext<Ground | null>(null);

/** One of ReeF's own colours by name, or any other as it is. */
export const paintOf = (tone: Tone | (string & {})): string => TONE[tone as Tone] ?? tone;

export function useGround(): Ground {
  const page = useWalletTheme().dark ? DARK : LIGHT;
  return useContext(Here) ?? page;
}

/** What is inside is written on this colour. The colour itself is painted by whoever uses this. */
export function OnTone({ tone, children }: { tone: Tone | (string & {}); children: ReactNode }) {
  const ground = useMemo(() => onColour(paintOf(tone)), [tone]);
  return <Here.Provider value={ground}>{children}</Here.Provider>;
}

/** What is inside is written in one ink on a paint of its own: the inside of a money link's card, which can be light ink on navy. */
export function OnPaint({ paint, ink, children }: { paint: string; ink: string; children: ReactNode }) {
  const ground = useMemo((): Ground => ({ ink, soft: ink, faint: ink, muted: `${ink}1f`, border: `${ink}70`, field: `${ink}14`, danger: ink, onInk: paint, tint: paint, paint }), [paint, ink]);
  return <Here.Provider value={ground}>{children}</Here.Provider>;
}

/** Back on the page's own ground, inside something that stands on a colour. */
export function OnPage({ children }: { children: ReactNode }) {
  return <Here.Provider value={null}>{children}</Here.Provider>;
}
