/** How ReeF shows other people's apps: a colour and a plain line for each, on the Apps page and on an app's own. The website and the phone app both draw from this. */

/** The kinds of app there are: `apps.AppCategory` in @umbra/core, written out because this package stands on nothing else. One that is missing here is a type error wherever it is looked up. */
export type AppKind = "Trading" | "Lending" | "Staking" | "Yield" | "Derivatives" | "Stablecoins" | "Prediction" | "Bridge" | "RWA" | "Launchpad" | "Games" | "Other";

/** Apps shown large, picked by hand, each with a line of our own that says only what the app does. `em` is how wide its name is, so it can fill the card. */
export const FEATURED: { id: string; name: string; line: string; tint: string; em: number }[] = [
  { id: "llama:suilend", name: "Suilend", line: "Lend what you hold, or borrow against it.", tint: "#8cb0ff", em: 2.84 },
  { id: "llama:magma", name: "Magma", line: "Swap one coin for another.", tint: "#ff8f5c", em: 2.94 },
  { id: "llama:cetus-clmm", name: "Cetus", line: "One of the first places to swap on Sui.", tint: "#5fe3b8", em: 2.1 },
  { id: "llama:haedal-protocol", name: "Haedal", line: "Stake SUI and keep using it.", tint: "#edc497", em: 2.67 },
  { id: "llama:bluefin-spot", name: "Bluefin", line: "Buy and sell coins, first time or pro.", tint: "#8fa9ff", em: 2.71 },
  { id: "llama:scallop-lend", name: "Scallop", line: "Lend your coins and earn interest.", tint: "#efb3a4", em: 2.75 },
];
/** What each kind of app is for, in plain words, and its colour. */
export const KIND: Record<AppKind, { name: string; line: string; tint: string }> = {
  Trading: { name: "Trading", line: "Swap one coin for another", tint: "#ffb796" },
  Lending: { name: "Lending", line: "Lend or borrow coins", tint: "#a9c1ff" },
  Staking: { name: "Staking", line: "Help run Sui and earn for it", tint: "#edc9a0" },
  Yield: { name: "Yield", line: "Deposit coins and aim to earn", tint: "#d5c4fb" },
  Derivatives: { name: "Derivatives", line: "Bet on price moves. High risk", tint: "#9fe3ce" },
  Stablecoins: { name: "Stablecoins", line: "Coins that hold a dollar", tint: "#f3d58a" },
  Prediction: { name: "Prediction", line: "Take a view on what happens", tint: "#a8dcf5" },
  Bridge: { name: "Bridge", line: "Move coins between networks", tint: "#a5e6b2" },
  RWA: { name: "Real world", line: "Funds and assets from outside crypto", tint: "#c3cdf6" },
  Launchpad: { name: "Launchpad", line: "New coins, early", tint: "#f6bfd3" },
  Games: { name: "Games", line: "Play", tint: "#d0e08c" },
  Other: { name: "Other", line: "Everything else", tint: "#dcc6ef" },
};

/** Colours picked to sit well with an app's own icon. Any other app takes its kind's. */
const TINT: Record<string, string> = {
  "llama:suilend": "#8cb0ff",
  "llama:fluid-lending": "#a9c8ff",
  "llama:navi-lending": "#5fdcc0",
  "llama:current-lending": "#86c9f7",
  "llama:avalon-sui-lending": "#d9d3c6",
  "llama:springsui": "#bfe6f2",
  "llama:ember": "#c3c8f2",
  "llama:bucket-protocol-v2": "#d3dae2",
};

type Listed = { id: string; category: AppKind };
/** A tile's colour on the Apps page. */
export const tileTint = (app: Listed) => TINT[app.id] ?? KIND[app.category].tint;
/** An app's own page keeps the colour it is featured in. */
export const pageTint = (app: Listed) => FEATURED.find((f) => f.id === app.id)?.tint ?? tileTint(app);
/** What it does, in our own words and not the app's. */
export const lineOf = (app: Listed) => FEATURED.find((f) => f.id === app.id)?.line ?? (app.category === "Other" ? "An app on Sui." : `${KIND[app.category].line}.`);
