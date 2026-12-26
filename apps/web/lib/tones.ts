/**
 * One colour for each thing you can do with money here. It is the same on the
 * landing page, on the wallet's tile, on the page it opens and in its pop-up,
 * so the colour says where you are. Everything written on one is ink
 * (`.on-tint` in globals.css), in light and in dark.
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
  shop: "#ffd166",
  activity: "#e3c9a4",
  profile: "#b9c8f5",
  safe: "#a5e6b2",
  quantum: "#d3e96b",
  plain: "#d9d3c6",
} as const;

export type Tone = keyof typeof TONE;
