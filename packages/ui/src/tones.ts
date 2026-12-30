/**
 * One colour for each thing you can do with money here. It is the same on the
 * landing page, on the wallet's tile, on the page it opens, in its pop-up and in
 * the phone app, so the colour says where you are. Everything written on one is
 * ink (`.on-tint` in the web's globals.css), in light and in dark.
 */
export const TONE = {
  home: "#74b8ff",
  send: "#93abff",
  receive: "#74e6c3",
  swap: "#74d3e6",
  cashout: "#ff9d70",
  add: "#c8b9ff",
  earn: "#93e2a4",
  link: "#f8abc9",
  invite: "#ff8f86",
  shop: "#ffd166",
  activity: "#e3c9a4",
  profile: "#b9c8f5",
  feed: "#e9a6f0",
  safe: "#a5e6b2",
  quantum: "#d3e96b",
  plain: "#d9d3c6",
} as const;

export type Tone = keyof typeof TONE;

const PAPER = "#f6f5f1";
const PICKS = [TONE.home, TONE.receive, TONE.cashout, TONE.add, TONE.earn, TONE.link, TONE.shop, TONE.send, TONE.swap, PAPER];

/** The four colours an address picks for its own picture (components/wallet-mark.tsx). */
export function coloursOf(address: string): string[] {
  const at = (i: number) => parseInt(address.slice(2 + i * 2, 4 + i * 2), 16) || 0;
  const left = [...PICKS];
  return [0, 1, 2, 3].map((i) => left.splice(at(i) % left.length, 1)[0]!);
}

/** Somebody's own colour: the first in their picture that is one. What they post, and their page, is on it. */
export const toneOf = (address: string): string => coloursOf(address).find((c) => c !== PAPER)!;
