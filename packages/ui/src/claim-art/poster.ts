/**
 * The picture of a claim link: a poster whose words tear open on the amount.
 *
 * Everything is drawn from shapes, here, as SVG. The server turns the very same
 * drawing into the preview picture chat apps show, with the amount the chain
 * says; the wallet, on the web and on a phone, shows it while a link is being
 * made; and what a link opens on is the poster itself, tearing open. No fonts and no picture files:
 * `expose-black.json` holds outlines drawn from ReeF's own typeface.
 *
 * No React and no Node here. Nothing a person typed is ever put into the SVG:
 * an amount is drawn letter by letter from the outlines, and any other
 * character is skipped.
 */
import font from "./expose-black.json";

type Glyph = { w: number; d: (string | number)[] };
const GLYPHS = font.glyphs as Record<string, Glyph>;
const KERN = font.kern as Record<string, number>;
const CAP = font.cap;

// ---- the designs ------------------------------------------------------------------

type Edge = "cut" | "zigzag" | "torn" | "holes" | "wave";
type Liner = "drops" | "confetti" | "stripes" | "rays" | "dots" | "waves" | "check";

export interface Design {
  /** the words on a wide card, a line each */
  wide: string[];
  /** and on a phone, over more lines */
  tall: string[];
  /** the sheet, the words on it, what is behind it, and what is written there */
  sheet: string;
  words: string;
  inside: string;
  ink: string;
  edge: Edge;
  liner: Liner;
  /** degrees; the way the tear leans */
  tilt: number;
  /** banknotes in the air */
  notes?: boolean;
}

const BLUE = "#0a84ff";
const NAVY = "#0a3bb0";
const PAPER = "#f6f5f1";
const INK = "#15151a";
const MINT = "#7cfcd8";
const CORAL = "#ff8a5b";
const SUN = "#ffd166";
const AQUA = "#18c2c2";
const GREEN = "#14bd7a";

/** The cards, by the names links give them (`claimLink.CARDS` in @umbra/core). */
export type CardName = "cash" | "birthday" | "thanks" | "congrats" | "love" | "party" | "food" | "newyear";

export const DESIGNS: Record<CardName, Design> = {
  cash: { wide: ["MONEY", "FOR YOU"], tall: ["MONEY", "FOR", "YOU"], sheet: BLUE, words: PAPER, inside: MINT, ink: INK, edge: "cut", liner: "drops", tilt: -5 },
  birthday: { wide: ["HAPPY", "BIRTHDAY"], tall: ["HAPPY", "BIRTH", "DAY"], sheet: CORAL, words: PAPER, inside: SUN, ink: INK, edge: "zigzag", liner: "confetti", tilt: 4 },
  thanks: { wide: ["THANK YOU"], tall: ["THANK", "YOU"], sheet: MINT, words: NAVY, inside: PAPER, ink: INK, edge: "cut", liner: "stripes", tilt: -4 },
  congrats: { wide: ["WELL DONE"], tall: ["WELL", "DONE"], sheet: SUN, words: INK, inside: PAPER, ink: INK, edge: "holes", liner: "dots", tilt: 4 },
  love: { wide: ["WITH LOVE"], tall: ["WITH", "LOVE"], sheet: PAPER, words: CORAL, inside: NAVY, ink: PAPER, edge: "wave", liner: "waves", tilt: -4 },
  party: { wide: ["WE ARE", "SPRAYING"], tall: ["WE ARE", "SPRAY", "ING"], sheet: GREEN, words: PAPER, inside: INK, ink: SUN, edge: "cut", liner: "drops", tilt: -5, notes: true },
  food: { wide: ["LUNCH", "IS ON ME"], tall: ["LUNCH", "IS ON", "ME"], sheet: INK, words: PAPER, inside: AQUA, ink: INK, edge: "wave", liner: "check", tilt: 3 },
  newyear: { wide: ["HAPPY", "NEW YEAR"], tall: ["HAPPY", "NEW", "YEAR"], sheet: NAVY, words: SUN, inside: CORAL, ink: INK, edge: "torn", liner: "rays", tilt: -4 },
};

/** Any card once its money is gone: the same words with the colour gone too. */
export const faded = (d: Design): Design => ({ ...d, sheet: "#dedad0", words: "#efece5", inside: "#c9c2b5", ink: "#2b2b31", notes: false });
/** No money and never any that we know of: ReeF's name and nothing promised. */
export const NEUTRAL: Design = faded({ ...DESIGNS.cash, wide: ["REEF"], tall: ["REEF"] });

// ---- letters ------------------------------------------------------------------------

const TIGHT = -26;
function widthOf(text: string, tight = TIGHT): number {
  let w = 0;
  let before = "";
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) continue;
    w += g.w + (KERN[before + ch] ?? 0) + tight;
    before = ch;
  }
  return Math.max(1, w - tight);
}

/**
 * `text` as path data: starting at `x`, on the baseline `y`, `size` px to the em.
 * A letter is only ever made larger or smaller, never pulled out of its shape.
 */
function letters(text: string, x: number, y: number, size: number, tight = TIGHT): string {
  const s = size / 1000;
  const out: string[] = [];
  let before = "";
  let left = x;
  const n = (v: number) => v.toFixed(1).replace(/\.0$/, "");
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) continue;
    left += (KERN[before + ch] ?? 0) * s;
    for (let i = 0; i < g.d.length; ) {
      const op = g.d[i++] as string;
      out.push(op);
      for (let p = op === "C" ? 3 : op === "Z" ? 0 : 1; p > 0; p--) out.push(`${n(left + (g.d[i++] as number) * s)} ${n(y - (g.d[i++] as number) * s)} `);
    }
    left += (g.w + tight) * s;
    before = ch;
  }
  return out.join("");
}

/** The size at which `text` is `px` wide. */
const sizeFor = (text: string, px: number, tight = TIGHT) => (px / widthOf(text, tight)) * 1000;
const centred = (text: string, x: number, y: number, size: number, tight = TIGHT) => letters(text, x - (widthOf(text, tight) * size) / 2000, y, size, tight);

// ---- the tear -------------------------------------------------------------------------

/** How far the tear strays from a straight line at `u`, in px of a 1200-wide card. */
function stray(edge: Edge, u: number): number {
  switch (edge) {
    case "zigzag":
      return (Math.abs((((u / 46) % 2) + 2) % 2 - 1) - 0.5) * 24;
    case "holes": {
      const t = (((u % 44) + 44) % 44) - 22;
      return Math.abs(t) < 15 ? Math.sqrt(225 - t * t) * 0.9 : 0;
    }
    case "wave":
      return Math.sin(u / 62) * 13;
    case "torn":
      return Math.sin(u / 47) * 6 + Math.sin(u / 17 + 2) * 3.4 + Math.sin(u / 6.1) * 1.9 + Math.sin(u / 2.7 + 1) * 1.3;
    default:
      return 0;
  }
}

/** The edge of a sheet from left to right, as path data without its first command. */
function edgeLine(edge: Edge, w: number, scale: number): string {
  if (edge === "cut") return `${-w} 0L${w} 0`;
  const step = (edge === "zigzag" ? 23 : edge === "wave" ? 9 : 3) * scale;
  const points: string[] = [];
  for (let u = -w; u <= w; u += step) points.push(`${u.toFixed(1)} ${(stray(edge, u / scale) * scale).toFixed(1)}`);
  return points.join("L");
}

const DROP = "M0,-98C10,-80 38,-62 38,-40A38 38 0 1 1 -38,-40C-38,-62 -10,-80 0,-98Z";
/** ReeF's mark: one drop, turned four times. */
export const mark = (x: number, y: number, r: number, fill: string) =>
  `<g transform="translate(${x} ${y}) scale(${r / 100})" fill="${fill}">${[0, 90, 180, 270].map((t) => `<path d="${DROP}" transform="rotate(${t})"/>`).join("")}<circle r="9"/></g>`;

/** The pattern inside, tone on tone. */
function liner(kind: Liner, ink: string, id: string, k: number, w: number, h: number): string {
  const tile = (size: number, body: string) =>
    `<pattern id="${id}l" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="scale(${k})">${body}</pattern><rect width="${w}" height="${h}" fill="url(#${id}l)" opacity=".07"/>`;
  switch (kind) {
    case "drops":
      return tile(76, mark(19, 19, 13, ink) + mark(57, 57, 13, ink));
    case "dots":
      return tile(34, `<circle cx="8.500" cy="8.500" r="4.500" fill="${ink}"/><circle cx="25.500" cy="25.500" r="4.500" fill="${ink}"/>`);
    case "stripes":
      return tile(18, `<rect width="3" height="18" fill="${ink}"/>`);
    case "check":
      return tile(84, `<path d="M0 0H42V84H0zM0 0H84V42H0z" fill="${ink}"/>`);
    case "waves":
      return tile(60, `<path d="M0 30Q15 18 30 30T60 30M0 60Q15 48 30 60T60 60M0 0Q15 -12 30 0T60 0" fill="none" stroke="${ink}" stroke-width="4"/>`);
    case "confetti":
      return tile(
        120,
        `<g fill="${ink}"><rect x="12" y="20" width="22" height="7" rx="3" transform="rotate(32 23 23)"/><rect x="70" y="12" width="22" height="7" rx="3" transform="rotate(-24 81 15)"/><rect x="38" y="70" width="22" height="7" rx="3" transform="rotate(-58 49 73)"/><rect x="88" y="78" width="22" height="7" rx="3" transform="rotate(14 99 81)"/><circle cx="58" cy="42" r="5"/><circle cx="14" cy="92" r="5"/><circle cx="104" cy="46" r="5"/></g>`,
      );
    case "rays": {
      const far = w + h;
      const rays = Array.from({ length: 22 }, (_, i) => {
        const a = (i / 22) * Math.PI * 2;
        const b = a + Math.PI / 22;
        return `M${w / 2} ${h / 2}L${(w / 2 + Math.cos(a) * far).toFixed(0)} ${(h / 2 + Math.sin(a) * far).toFixed(0)}L${(w / 2 + Math.cos(b) * far).toFixed(0)} ${(h / 2 + Math.sin(b) * far).toFixed(0)}Z`;
      });
      return `<path d="${rays.join("")}" fill="${ink}" opacity=".09"/>`;
    }
  }
}

/** A note of ReeF's own, thrown in the air. */
const note = (x: number, y: number, turn: number, k: number, fill: string) =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${k})"><rect x="-117" y="-58" width="240" height="124" rx="9" fill="#000" opacity=".22"/><rect x="-120" y="-64" width="240" height="124" rx="9" fill="${fill}"/><rect x="-108" y="-52" width="216" height="100" rx="5" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="3"/>${mark(0, -2, 38, "#ffffff")}</g>`;

// ---- the poster ---------------------------------------------------------------------------

type Half = "top" | "bottom";
/** How far the ends of a tear lie above or below its middle on a sheet `w` wide. */
const leanOf = (d: { tilt: number }, w: number) => Math.tan((Math.abs(d.tilt) * Math.PI) / 180) * (w / 2);

/**
 * One half of a torn sheet: its paper, what is printed on it, and the light and
 * shadow along the tear. `print` is SVG measured from where the tear crosses the
 * middle of the sheet, `y` px down. `light` is for a page that moves several of
 * these while it is scrolled, and for the phone app: a shadow without a blur.
 */
function paper(d: Pick<Design, "sheet" | "edge" | "tilt">, w: number, h: number, y: number, half: Half, id: string, print: string, light = false): string {
  const k = w / 1200;
  const far = Math.max(h, 1200) * 1.6;
  const line = edgeLine(d.edge, w, Math.max(k, 0.55));
  const body = half === "top" ? `M${line}L${w} ${-far}L${-w} ${-far}Z` : `M${line}L${w} ${far}L${-w} ${far}Z`;
  const curl = 70 * Math.max(k, 0.55);
  const shade =
    half === "top"
      ? `<linearGradient id="${id}s${half}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${-curl * 1.7}" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>`
      : `<linearGradient id="${id}s${half}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="${curl * 1.5}"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".3" stop-color="#000" stop-opacity=".07"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>`;
  const deep = (half === "top" ? 46 : -20) * Math.max(k, 0.6);
  const [cast, shadow] = light
    ? [
        `<linearGradient id="${id}d${half}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="${deep}"><stop offset="0" stop-color="#000" stop-opacity="${half === "top" ? 0.3 : 0.14}"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>`,
        `<path d="M${line}L${w} ${deep}L${-w} ${deep}Z" fill="url(#${id}d${half})"/>`,
      ]
    : [
        `<filter id="${id}f${half}" x="-10%" y="-20%" width="120%" height="140%"><feGaussianBlur stdDeviation="${(half === "top" ? 13 : 7) * Math.max(k, 0.6)}"/></filter>`,
        `<path d="${body}" transform="translate(0 ${(half === "top" ? 15 : -3) * Math.max(k, 0.6)})" fill="#000" opacity="${half === "top" ? 0.42 : 0.22}" filter="url(#${id}f${half})"/>`,
      ];
  return `<defs><clipPath id="${id}c${half}"><path d="${body}"/></clipPath>${shade}${cast}</defs>
<g transform="translate(${w / 2} ${y}) skewY(${d.tilt})">${shadow}<path d="${body}" fill="${d.sheet}"${light ? ' pointer-events="auto"' : ""}/><g clip-path="url(#${id}c${half})">${print}<rect x="${-w}" y="${half === "top" ? -curl * 1.7 : 0}" width="${2 * w}" height="${curl * 1.7}" fill="url(#${id}s${half})"/></g>${d.edge === "torn" ? `<path d="M${line}" fill="none" stroke="#fffdf8" stroke-width="${7 * k}" stroke-linejoin="round"/>` : ""}</g>`;
}

export interface PosterShape {
  w: number;
  h: number;
  /** where the tear's two edges cross the middle of the picture, px from the top */
  top: number;
  bottom: number;
  /** the words, a line each */
  words: string[];
}

/** How much of the first line is above the tear: enough to read it there, with its feet left on the paper below. */
const SPLIT = 0.84;

/**
 * One sheet of a card, or of the page it opens on: the part above the tear, or
 * the part below. Every line is as wide as the sheet, so a short word stands
 * tall and a long one low, each in its own shape. The tear cuts the first line;
 * from there they go round, up or down, until the sheet is full.
 */
function sheet(d: Design, s: PosterShape, half: Half, id: string, light = false): string {
  const { w } = s;
  const lead = 20 * (w / 1200);
  const rows = s.words.map((text) => {
    const size = sizeFor(text, w * 1.03);
    return { text, size, cap: (size * CAP) / 1000 };
  });
  const deep = (half === "top" ? s.top : s.h - s.bottom) + leanOf(d, w);
  const lines: string[] = [];
  let i = 0;
  let base = rows[0]!.cap * (1 - SPLIT);
  while (half === "top" ? base > -deep : base - rows[i]!.cap < deep) {
    lines.push(letters(rows[i]!.text, (-w * 1.03) / 2, base, rows[i]!.size));
    if (half === "top") {
      base -= rows[i]!.cap + lead;
      i = (i + rows.length - 1) % rows.length;
    } else {
      i = (i + 1) % rows.length;
      base += lead + rows[i]!.cap;
    }
  }
  return paper(d, w, s.h, half === "top" ? s.top : s.bottom, half, id, `<path d="${lines.join("")}" fill="${d.words}"/>`, light);
}

// ---- a poster that fills a screen ----------------------------------------------------------

/** A closed poster on the landing page: a few words and a sign, with room around them. */
export interface Banner extends Pick<Design, "sheet" | "words" | "inside" | "edge" | "tilt"> {
  /** the words, a line each */
  says: string[];
  /** the sign beside them, drawn with a pen on a 24 by 24 square */
  icon: string;
}

/** The wallet's own rings: rounded squares, one round the other, round whatever a screen is about. */
const rings = (x: number, y: number, size: number) =>
  [
    [2.26, 0.93, 0.07],
    [1.62, 0.61, 0.09],
    [1.25, 0.42, 0.11],
    [1, 0.3, 0.13],
  ]
    .map(([side, round, white]) => `<rect x="${(x - (size * side!) / 2).toFixed(1)}" y="${(y - (size * side!) / 2).toFixed(1)}" width="${(size * side!).toFixed(1)}" height="${(size * side!).toFixed(1)}" rx="${(size * round!).toFixed(1)}" fill="#fff" opacity="${white}"/>`)
    .join("");

/** Px above the lower sheet's edge in its own drawing, so the tear's shape and its lean have room. */
export const BANNER_ROOM = 150;

/**
 * A closed poster `w` by `h`, in its two halves. The words stand upright and only
 * the tear leans. `at` is where it crosses the middle of the screen, through the
 * first line of the words.
 */
export function banner(d: Banner, w: number, h: number, id: string): { at: number; lean: number; upper: { height: number; art: string }; lower: { height: number; art: string } } {
  const wide = w > h;
  // The page's own margins, so the words begin where everything else does.
  const side = w < 768 ? 16 : Math.max(40, (w - 1480) / 2 + 40);
  const room = w - 2 * side;
  const air = -18;
  // Four posters, one size: as large as the widest of their words allows.
  const size = wide ? Math.min(h * 0.4, room * 0.21) : Math.min(h * 0.2, room * 0.346);
  const pitch = size * 0.84;
  const tall = pitch * (d.says.length - 1);
  // The first line's foot. On a wide screen the words stand in the middle; on a tall one they are under the sign.
  const foot = wide ? h * 0.52 + size * 0.33 - tall / 2 : h * 0.79 - tall;
  const at = Math.round(foot - size * 0.3);
  const lean = leanOf(d, w);
  const sign = wide ? Math.min(h * 0.34, room * 0.2) : Math.min(w * 0.42, h * 0.2);
  const [x, y] = wide ? [w - side - room * 0.17, h * 0.52] : [w / 2, Math.min(h * 0.33, foot - size * 0.8 - sign * 0.95)];
  const print =
    rings(x, y, sign * 1.72) +
    `<path d="${d.icon}" transform="translate(${x - sign / 2} ${y - sign / 2}) scale(${sign / 24})" fill="none" stroke="${d.words}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${d.says.map((text, i) => letters(text, side - size * 0.02, foot + i * pitch, size, air)).join("")}" fill="${d.words}"/>`;
  // Printed straight, on paper that leans.
  const straight = `<g transform="skewY(${-d.tilt}) translate(${-w / 2} ${-at})">${print}</g>`;
  return {
    at,
    lean,
    upper: { height: Math.ceil(at + lean + 70), art: paper(d, w, h, at, "top", id, straight, true) },
    lower: { height: Math.ceil(h - at + BANNER_ROOM + lean + 160), art: paper(d, w, h, BANNER_ROOM, "bottom", id, straight, true) },
  };
}

// ---- the card --------------------------------------------------------------------------------

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/** What is written across the tear. */
export type CardSays =
  | { amount: string }
  /** one of our own short lines; never anything a person typed */
  | { line: "Open it to see how much" | "Already collected" | "Taken back" | "Nothing in here" }
  | null;

/** The amount, as large as fits `w` by `h`, centred on 0, 0. A second coin goes underneath. */
function amountLetters(amount: string, w: number, h: number): string {
  const lines = amount.split(" + ").map((l, i) => (i ? `+ ${l}` : l));
  const gap = 0.24;
  const tight = -34;
  const weights = lines.map((_, i) => (i ? 0.74 : 1));
  const tall = weights.reduce((a, b) => a + b, 0) + gap * (lines.length - 1);
  const cap = Math.min(h / tall, ...lines.map((l, i) => ((sizeFor(l, w, tight) / 1000) * CAP) / weights[i]!));
  let y = (-cap * tall) / 2;
  return lines
    .map((l, i) => {
      y += cap * weights[i]! + (i ? cap * gap : 0);
      return centred(l, 0, y, (cap * weights[i]! * 1000) / CAP, tight);
    })
    .join("");
}

/** The card in its pieces, from the back to the front: what is behind it, the amount on that, the sheet above the tear, the one below it, and anything in the air. */
export function cardPieces(d: Design, says: CardSays, id = "p", light = false): { ground: string; money: string; top: string; bottom: string; notes: string } {
  const [w, h] = [CARD_WIDTH, CARD_HEIGHT];
  const wide = says !== null && "amount" in says;
  const half = wide ? 116 : 62;
  const middle = 306;
  const shape: PosterShape = { w, h, top: middle - half, bottom: middle + half, words: d.wide };
  const across = says === null ? "" : "amount" in says ? amountLetters(says.amount, 610, says.amount.includes(" + ") ? 172 : 152) : centred(says.line, 0, 22, Math.min(74, sizeFor(says.line, 760, -14)), -14);
  const side = (text: string, x: number) => `<path d="${centred(text, x, 9, 27, 0)}" fill="${d.ink}"/>`;
  return {
    ground: `<rect width="${w}" height="${h}" fill="${d.inside}"/>${liner(d.liner, d.ink, id, 1, w, h)}`,
    money: `<g transform="translate(${w / 2} ${middle}) skewY(${d.tilt})">${wide ? mark(-478, 0, 25, d.ink) + side("intodreef.xyz", 474) : ""}<path d="${across}" fill="${d.ink}"/></g>`,
    top: sheet(d, shape, "top", id, light),
    bottom: sheet(d, shape, "bottom", id, light),
    notes: d.notes ? note(18, 58, -24, 0.86, "#0f9d65") + note(1168, 66, 21, 0.95, "#17d089") + note(14, 604, 17, 0.9, "#17d089") + note(1186, 588, -19, 0.86, "#0f9d65") : "",
  };
}

/** One drawing the size of the card, as an SVG document. */
export const onCard = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" width="${CARD_WIDTH}" height="${CARD_HEIGHT}">${body}</svg>`;

/** The whole card, 1200 by 630, as an SVG document. `id` keeps two on one page apart. */
export function cardSvg(d: Design, says: CardSays, id = "p", light = false): string {
  const p = cardPieces(d, says, id, light);
  return onCard(p.ground + p.money + p.top + p.bottom + p.notes);
}

/** The two sheets of the page a link opens on, at the size of the screen, and the pattern behind them. */
export function pagePoster(d: Design, w: number, h: number, light = false): { top: string; bottom: string; liner: string; topAt: number } {
  // A wide screen has room for all of it on one line, above the tear.
  const said = w > h ? [d.wide.join(" ")] : d.tall;
  const topAt = Math.round(w <= h ? Math.min(h * 0.17, 150) : h * 0.24);
  // The lower sheet is drawn past the foot of the screen: what is inside may be longer than that.
  return {
    top: sheet(d, { w, h, words: said, top: topAt, bottom: 0 }, "top", "claimt", light),
    // drawn with its edge 60 px down, so the tear's own shape has room above it
    bottom: sheet(d, { w, h: h + 700, words: said, top: 0, bottom: SHEET_ROOM }, "bottom", "claimb", light),
    liner: liner(d.liner, d.ink, "claiml", Math.max(0.62, Math.min(1, w / 900)), w, h * 2),
    topAt,
  };
}
/** Px above the bottom sheet's edge in its own drawing. */
export const SHEET_ROOM = 90;
