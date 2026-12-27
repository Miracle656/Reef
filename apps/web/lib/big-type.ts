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

/**
 * Figures, signs and giant words sit this much closer together than the type
 * sets them, in ems. The type leaves at least 0.025 between any two characters
 * of an amount, so none touches the next. The classes that set them
 * (`tracking-[-0.018em]`, `.land-rise`) say the same number.
 */
export const TRACK = -0.018;

/** How large the small part of a big line is: cents, or a coin's ticker. */
export const SMALL = 0.42;

/** After a point or a comma they don't: it already stands closer to the digit that follows (`Tight` in components/big.tsx sets it so). */
const LOOSE = /[.,]/;

/** What the type has no drawing of comes from the device's own: an accent is as wide as its letter, an arrow or a star wider, a picture widest. */
const width = (c: string) => WIDTH[c] ?? WIDTH[c.normalize("NFD")[0]!] ?? (c > "\u2e7f" ? 125 : c > "\u218f" ? 105 : 64);

/** The width of one big character, tracking included, in ems. */
export const glyph = (c: string) => width(c) / 100 + (LOOSE.test(c) ? 0 : TRACK);

/** The width of a line of big type, in ems. */
export const ems = (text: string) => [...text].reduce((w, c) => w + glyph(c), 0);

/**
 * The size at which `width` ems fill the nearest container (`@container`),
 * never more than `max` pixels, nor taller than leaves room for the rest on a phone.
 */
export const fill = (width: number, max: number) => `min(${max}px, ${Math.min(43, 98.5 / Math.max(width, 0.1)).toFixed(2)}cqw)`;

/** The line height of a few stacked big words. */
export const STACKED = 0.9;

/**
 * A few words over the number of lines, up to three, that sets them largest:
 * where to break them, and the size, in hundredths of the container's width.
 * Together they stay within `tall`, in the same measure.
 */
export function stack(text: string, tall: number): { lines: string[]; size: number } {
  const words = text.trim().split(/\s+/);
  let best = { lines: [text.trim()], size: 0 };
  for (let a = 1; a <= words.length; a++) {
    for (let b = a; b <= words.length; b++) {
      const lines = [words.slice(0, a), words.slice(a, b), words.slice(b)].filter((l) => l.length).map((l) => l.join(" "));
      const size = Math.min(98.5 / Math.max(...lines.map(ems), 0.1), tall / (lines.length * STACKED));
      // fewer lines when it makes next to no difference
      if (size > best.size * (lines.length > best.lines.length ? 1.04 : 1)) best = { lines, size };
    }
  }
  return best;
}
