/**
 * How wide each character of the brand type is at its heaviest, in hundredths
 * of its size (measured in a browser). Knowing it, a number or a word can be
 * set as large as its space allows without measuring the page first.
 */
// prettier-ignore
const WIDTH: Record<string, number> = {
  "0": 58, "1": 44, "2": 51, "3": 50, "4": 58, "5": 51, "6": 55, "7": 48, "8": 55, "9": 55,
  " ": 16, "!": 27, '"': 44, "#": 65, $: 51, "%": 90, "&": 74, "'": 23, "(": 33, ")": 33, "*": 47, "+": 54, ",": 26, "-": 36, ".": 26, "/": 43, ":": 26, ";": 26, "?": 45, "@": 97,
  A: 58, B: 59, C: 51, D: 61, E: 50, F: 49, G: 60, H: 63, I: 26, J: 26, K: 58, L: 47, M: 81, N: 65, O: 63, P: 56, Q: 62, R: 58, S: 51, T: 51, U: 62, V: 57, W: 92, X: 58, Y: 55, Z: 49,
  a: 50, b: 56, c: 43, d: 56, e: 51, f: 35, g: 53, h: 56, i: 25, j: 25, k: 53, l: 30, m: 86, n: 56, o: 55, p: 56, q: 56, r: 36, s: 44, t: 37, u: 55, v: 49, w: 81, x: 51, y: 49, z: 45,
  "₦": 65, "•": 48, "…": 78, "’": 22, "“": 43, "”": 43, "–": 48, "—": 68, "×": 47, "·": 26, "−": 49, _: 32,
};

/** Big letters sit this much closer together than the type sets them, in ems. */
export const TRACK = -0.045;

/** After a point or a comma they don't, or it runs into the digit that follows (`Tight` in components/job.tsx sets it so). */
const LOOSE = /[.,]/;

/** The width of one big character, tracking included, in ems. */
export const glyph = (c: string) => (WIDTH[c] ?? 60) / 100 + (LOOSE.test(c) ? 0 : TRACK);

/** The width of a line of big type, in ems. */
export const ems = (text: string) => [...text].reduce((w, c) => w + glyph(c), 0);

/**
 * The size at which `width` ems fill the nearest container (`@container`),
 * never more than `max` pixels, nor taller than leaves room for the rest on a phone.
 */
export const fill = (width: number, max: number) => `min(${max}px, ${Math.min(43, 98.5 / Math.max(width, 0.1)).toFixed(2)}cqw)`;
