/**
 * The picture of a claim link: a poster whose words tear open on the amount.
 *
 * Everything is drawn from shapes, here, as SVG. The server turns the very same
 * drawing into the preview picture chat apps show, with the amount the chain
 * says; the wallet shows it while a link is being made; and the page a link
 * opens on is the poster itself, tearing open. No fonts and no picture files:
 * `expose-black.json` holds outlines drawn from ReeF's own typeface.
 *
 * No React and no Node here. Nothing a person typed is ever put into the SVG:
 * an amount is drawn letter by letter from the outlines, and any other
 * character is skipped.
 */
import type { claimLink } from "@umbra/core";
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
  /** and on a phone, where they stand tall */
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

export const DESIGNS: Record<claimLink.CardSlug, Design> = {
  cash: { wide: ["MONEY", "FOR YOU"], tall: ["MONEY", "FOR", "YOU"], sheet: BLUE, words: PAPER, inside: MINT, ink: INK, edge: "cut", liner: "drops", tilt: -5 },
  birthday: { wide: ["HAPPY", "BIRTHDAY"], tall: ["HAPPY", "BIRTH", "DAY"], sheet: CORAL, words: PAPER, inside: SUN, ink: INK, edge: "zigzag", liner: "confetti", tilt: 4 },
  thanks: { wide: ["THANK YOU", "THANK YOU"], tall: ["THANK", "YOU"], sheet: MINT, words: NAVY, inside: PAPER, ink: INK, edge: "cut", liner: "stripes", tilt: -4 },
  congrats: { wide: ["WELL DONE", "WELL DONE"], tall: ["WELL", "DONE"], sheet: SUN, words: INK, inside: PAPER, ink: INK, edge: "holes", liner: "dots", tilt: 4 },
  love: { wide: ["WITH LOVE", "WITH LOVE"], tall: ["WITH", "LOVE"], sheet: PAPER, words: CORAL, inside: NAVY, ink: PAPER, edge: "wave", liner: "waves", tilt: -4 },
  party: { wide: ["WE ARE", "SPRAYING"], tall: ["WE ARE", "SPRAY", "ING"], sheet: GREEN, words: PAPER, inside: INK, ink: SUN, edge: "cut", liner: "drops", tilt: -5, notes: true },
  food: { wide: ["LUNCH", "IS ON ME"], tall: ["LUNCH", "IS ON", "ME"], sheet: INK, words: PAPER, inside: AQUA, ink: INK, edge: "wave", liner: "check", tilt: 3 },
  newyear: { wide: ["HAPPY", "NEW YEAR"], tall: ["HAPPY", "NEW", "YEAR"], sheet: NAVY, words: SUN, inside: CORAL, ink: INK, edge: "torn", liner: "rays", tilt: -4 },
};

/** Any card once its money is gone: the same words with the colour gone too. */
export const faded = (d: Design): Design => ({ ...d, sheet: "#dedad0", words: "#efece5", inside: "#c9c2b5", ink: "#2b2b31", notes: false });
/** No money and never any that we know of: ReeF's name and nothing promised. */
export const NEUTRAL: Design = faded({ ...DESIGNS.cash, wide: ["REEF", "REEF"], tall: ["REEF", "REEF"] });

// ---- letters ------------------------------------------------------------------------

/** How much ink a letter has at each height, in 5-unit rows: where it is only stems it may grow. */
const rowsOf = new Map<string, number[]>();
const ROWS = Math.round(CAP / 5);

/** Straight pieces a curve is drawn with. Ten is smooth on a card; a word that fills a screen asks for more. */
let fine = 10;
function outline(ch: string): [number, number][][] {
  const paths: [number, number][][] = [];
  const d = GLYPHS[ch]!.d;
  let at: [number, number] = [0, 0];
  for (let i = 0; i < d.length; ) {
    const op = d[i++];
    if (op === "Z") continue;
    if (op === "M" || op === "L") {
      at = [d[i++] as number, d[i++] as number];
      if (op === "M") paths.push([at]);
      else paths.at(-1)!.push(at);
      continue;
    }
    const [x1, y1, x2, y2, x, y] = d.slice(i, i + 6) as number[];
    i += 6;
    const [x0, y0] = at;
    for (let n = 1; n <= fine; n++) {
      const t = n / fine;
      const u = 1 - t;
      paths.at(-1)!.push([u ** 3 * x0 + 3 * u * u * t * x1! + 3 * u * t * t * x2! + t ** 3 * x!, u ** 3 * y0 + 3 * u * u * t * y1! + 3 * u * t * t * y2! + t ** 3 * y!]);
    }
    at = [x!, y!];
  }
  return paths;
}

/** The share of a stretch each row of a letter takes. Bars and curves keep their weight, so a tall letter still looks drawn and not pulled. */
function growth(ch: string): number[] {
  const hit = rowsOf.get(ch);
  if (hit) return hit;
  const paths = outline(ch);
  const ink = Array.from({ length: ROWS }, (_, i) => {
    const y = 2.5 + i * 5;
    const xs: number[] = [];
    for (const p of paths)
      p.forEach((a, n) => {
        const b = p[(n + 1) % p.length]!;
        if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      });
    xs.sort((a, b) => a - b);
    let sum = 0;
    for (let n = 0; n + 1 < xs.length; n += 2) sum += xs[n + 1]! - xs[n]!;
    return sum;
  });
  const least = [...ink].sort((a, b) => a - b)[Math.floor(ROWS * 0.12)]! || 1;
  const round = "OUSCGQDJP".includes(ch);
  const slanted = "MNVWX".includes(ch);
  const base = "AYKR".includes(ch) ? 0.5 : 0.02;
  let share = ink.map((v) => {
    if (slanted) return 1;
    const t = Math.min(1, Math.max(0, (v / least - 1.02) / (round ? 0.73 : 0.33)));
    return Math.max(base, 1 - t * t * (3 - 2 * t));
  });
  for (let n = 0; n < (round ? 26 : 8); n++) share = share.map((v, i) => (share[Math.max(0, i - 1)]! + 2 * v + share[Math.min(ROWS - 1, i + 1)]!) / 4);
  rowsOf.set(ch, share);
  return share;
}

/** Maps a height in the letter to a height in the same letter grown to `cap` units. */
function grow(ch: string, cap: number): (y: number) => number {
  // Wider than it is tall: nothing to grow, so the whole letter is simply pressed flat.
  if (cap <= CAP) return (y) => (y * cap) / CAP;
  const share = growth(ch);
  const total = share.reduce((a, b) => a + b, 0) * 5;
  const k = (cap - CAP) / total;
  const at = [0];
  for (const s of share) at.push(at.at(-1)! + 5 * Math.max(0.05, 1 + k * s));
  const fix = cap / at.at(-1)!;
  return (y) => {
    if (y <= 0) return y;
    if (y >= CAP) return cap + (y - CAP);
    const i = Math.min(ROWS - 1, Math.floor(y / 5));
    return fix * (at[i]! + (at[i + 1]! - at[i]!) * (y / 5 - i));
  };
}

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
 * `text` as path data: starting at `x`, on the baseline `y`, `size` px to the
 * em, its capitals `capPx` tall when they should be grown.
 */
function letters(text: string, x: number, y: number, size: number, capPx?: number, tight = TIGHT): string {
  const s = size / 1000;
  const out: string[] = [];
  let before = "";
  let left = x;
  const n = (v: number) => v.toFixed(1).replace(/\.0$/, "");
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) continue;
    left += (KERN[before + ch] ?? 0) * s;
    const put = (gx: number, gy: number, up: (v: number) => number) => `${n(left + gx * s)} ${n(y - up(gy) * s)}`;
    if (capPx === undefined) {
      for (let i = 0; i < g.d.length; ) {
        const op = g.d[i++] as string;
        out.push(op);
        for (let p = op === "C" ? 3 : op === "Z" ? 0 : 1; p > 0; p--) out.push(put(g.d[i++] as number, g.d[i++] as number, (v) => v), " ");
      }
    } else if (ch !== " ") {
      const up = grow(ch, capPx / s);
      for (const path of outline(ch)) out.push(path.map(([gx, gy], i) => `${i ? "L" : "M"}${put(gx, gy, up)}`).join(""), "Z");
    }
    left += (g.w + tight) * s;
    before = ch;
  }
  return out.join("");
}

/**
 * One line of text as a solid block: its letters grown to fill `w` by `h`
 * exactly, whatever it says. As path data, its top left corner at 0, 0.
 */
export function blockWord(text: string, w: number, h: number): string {
  // A little more air than on a card: at this size two letters that nearly touch look stuck together.
  const air = -4;
  fine = 22;
  const d = letters(text, 0, h, sizeFor(text, w, air), h, air);
  fine = 10;
  return d;
}

/** The size at which `text` is `px` wide. */
const sizeFor = (text: string, px: number, tight = TIGHT) => (px / widthOf(text, tight)) * 1000;
const centred = (text: string, x: number, y: number, size: number, tight = TIGHT) => letters(text, x - (widthOf(text, tight) * size) / 2000, y, size, undefined, tight);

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

export interface PosterShape {
  w: number;
  h: number;
  /** where the tear's two edges cross the middle of the picture, px from the top */
  top: number;
  bottom: number;
  /** the words, a line each, and how tall each line stands */
  words: string[];
  caps: number[];
  /** how much of the first line is above the tear, 0 to 1 */
  split?: number;
}

/**
 * One sheet of the poster with its words on it: the part above the tear, or the
 * part below. As SVG markup. `light` is for a page that moves several of these
 * while it is scrolled: finer curves, and a shadow without a blur.
 */
export function sheet(d: Design, s: PosterShape, half: "top" | "bottom", id: string, light = false): string {
  const { w } = s;
  const k = w / 1200;
  const lead = 20 * k;
  const y = half === "top" ? s.top : s.bottom;
  const far = Math.max(s.h, 1200) * 1.6;
  const line = edgeLine(d.edge, w, Math.max(k, 0.55));
  const body = half === "top" ? `M${line}L${w} ${-far}L${-w} ${-far}Z` : `M${line}L${w} ${far}L${-w} ${far}Z`;
  // On a page the words fill a screen, and a curve drawn for a card would show its corners.
  if (light) fine = 26;
  // Lines run on from the tear: the first is cut by it, the rest follow below. A gap at the top is filled with the last line again.
  let base = s.caps[0]! * (1 - (s.split ?? 0.5));
  const lines = s.words.map((text, i) => {
    if (i > 0) base += lead + s.caps[i]!;
    return letters(text, (-w * 1.03) / 2, base, sizeFor(text, w * 1.03), s.caps[i]!);
  });
  if (half === "top") {
    const last = s.words.length - 1;
    const over = -s.caps[0]! * (s.split ?? 0.5) - lead;
    if (s.top + over > -40) lines.push(letters(s.words[last]!, (-w * 1.03) / 2, over, sizeFor(s.words[last]!, w * 1.03), s.caps[last]!));
  }
  fine = 10;
  const curl = 70 * Math.max(k, 0.55);
  const shade =
    half === "top"
      ? `<linearGradient id="${id}s${half}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${-curl * 1.7}" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>`
      : `<linearGradient id="${id}s${half}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="${curl * 1.5}"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".3" stop-color="#000" stop-opacity=".07"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>`;
  const lift = half === "top" ? 15 * Math.max(k, 0.6) : -3 * Math.max(k, 0.6);
  if (light) {
    const deep = (half === "top" ? 46 : -20) * Math.max(k, 0.6);
    return `<defs><clipPath id="${id}c${half}"><path d="${body}"/></clipPath>${shade}<linearGradient id="${id}d${half}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="${deep}"><stop offset="0" stop-color="#000" stop-opacity="${half === "top" ? 0.3 : 0.14}"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs>
<g transform="translate(${w / 2} ${y}) skewY(${d.tilt})"><path d="M${line}L${w} ${deep}L${-w} ${deep}Z" fill="url(#${id}d${half})"/><path d="${body}" fill="${d.sheet}" pointer-events="auto"/><g clip-path="url(#${id}c${half})"><path d="${lines.join("")}" fill="${d.words}"/><rect x="${-w}" y="${half === "top" ? -curl * 1.7 : 0}" width="${2 * w}" height="${curl * 1.7}" fill="url(#${id}s${half})"/></g>${d.edge === "torn" ? `<path d="M${line}" fill="none" stroke="#fffdf8" stroke-width="${7 * k}" stroke-linejoin="round"/>` : ""}</g>`;
  }
  return `<defs><clipPath id="${id}c${half}"><path d="${body}"/></clipPath>${shade}<filter id="${id}f${half}" x="-10%" y="-20%" width="120%" height="140%"><feGaussianBlur stdDeviation="${(half === "top" ? 13 : 7) * Math.max(k, 0.6)}"/></filter></defs>
<g transform="translate(${w / 2} ${y}) skewY(${d.tilt})"><path d="${body}" transform="translate(0 ${lift})" fill="#000" opacity="${half === "top" ? 0.42 : 0.22}" filter="url(#${id}f${half})"/><path d="${body}" fill="${d.sheet}"/><g clip-path="url(#${id}c${half})"><path d="${lines.join("")}" fill="${d.words}"/><rect x="${-w}" y="${half === "top" ? -curl * 1.7 : 0}" width="${2 * w}" height="${curl * 1.7}" fill="url(#${id}s${half})"/></g>${d.edge === "torn" ? `<path d="M${line}" fill="none" stroke="#fffdf8" stroke-width="${7 * k}" stroke-linejoin="round"/>` : ""}</g>`;
}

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

/** The whole card, 1200 by 630, as an SVG document. `id` keeps two on one page apart. */
export function cardSvg(d: Design, says: CardSays, id = "p"): string {
  const [w, h] = [CARD_WIDTH, CARD_HEIGHT];
  const wide = says !== null && "amount" in says;
  const half = wide ? 116 : 62;
  const middle = 306;
  const caps = [238, 190];
  const shape: PosterShape = { w, h, top: middle - half, bottom: middle + half, words: d.wide, caps };
  const across = says === null ? "" : "amount" in says ? amountLetters(says.amount, 610, says.amount.includes(" + ") ? 172 : 152) : centred(says.line, 0, 22, Math.min(74, sizeFor(says.line, 760, -14)), -14);
  const side = (text: string, x: number) => `<path d="${centred(text, x, 9, 27, 0)}" fill="${d.ink}"/>`;
  const notes = d.notes ? note(70, 92, -24, 1, "#0f9d65") + note(1120, 110, 21, 1.15, "#17d089") + note(120, 560, 17, 1.2, "#17d089") + note(1090, 566, -19, 1, "#0f9d65") : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${d.inside}"/>${liner(d.liner, d.ink, id, 1, w, h)}<g transform="translate(${w / 2} ${middle}) skewY(${d.tilt})">${wide ? mark(-478, 0, 25, d.ink) + side("intodreef.xyz", 474) : ""}<path d="${across}" fill="${d.ink}"/></g>${sheet(d, shape, "top", id)}${sheet(d, shape, "bottom", id)}${notes}</svg>`;
}

/** The two sheets of the page a link opens on, at the size of the screen, and the pattern behind them. */
export function pagePoster(d: Design, w: number, h: number, said = w > h ? d.wide : d.tall): { top: string; bottom: string; liner: string; topAt: number } {
  const phone = w <= h;
  // Said again further down, so a tall screen never runs out of words.
  const words = [...said, ...said];
  const k = w / 390;
  const caps = phone ? words.map((_, i) => (i === 0 ? 300 : 215) * k) : words.map((_, i) => (i === 0 ? 0.62 : 0.5) * h);
  const topAt = Math.round(phone ? Math.min(h * 0.17, 150) : h * 0.24);
  const shape = { w, h, words, caps, split: Math.min(0.5, (topAt + 26) / caps[0]!) };
  return {
    top: sheet(d, { ...shape, top: topAt, bottom: 0 }, "top", "claimt"),
    // drawn with its edge 60 px down, so the tear's own shape has room above it
    bottom: sheet(d, { ...shape, top: 0, bottom: SHEET_ROOM }, "bottom", "claimb"),
    liner: liner(d.liner, d.ink, "claiml", Math.max(0.62, Math.min(1, w / 900)), w, h * 2),
    topAt,
  };
}
/** Px above the bottom sheet's edge in its own drawing. */
export const SHEET_ROOM = 90;
