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
  æ: 79, Æ: 85, œ: 85, Œ: 85, ŋ: 56, ɓ: 59, Ɓ: 78, ɗ: 59, Ɗ: 81, Ƙ: 66, Ƴ: 65, Ṣ: 57, ď: 70, ľ: 39,
  "‰": 131, "¶": 66, "™": 91, "©": 80, "®": 80, "¼": 84, "½": 86, "¾": 85, "₦": 65, "•": 48, "…": 78, "’": 22, "“": 43, "”": 43, "–": 48, "—": 68, "×": 47, "·": 26, "−": 49, _: 32,
};

/**
 * The same for letters and signs the type has no drawing of: Vietnamese,
 * Cyrillic, Greek, money, fractions. A page takes them from the device, the
 * pictures of links from another font: this is the widest of each (measured in
 * those pictures and in two browsers), or a price would lose its last figure.
 */
// prettier-ignore
const OTHERS = "32 ј 34 ỉії 36 ІЇ 40 ι 44 ỈΙʃ 48 г 50 ғζƒ 54 ґξ 56 тѕΓẒ 58 зсэГєҒςτ 60 ẺỂьЕγενΕṠʋ 62 ảẩẳắằẵặẻểỵỷỹавеухяТәұүҐЈδΤʒ 64 ỏổ 66 клнпчБЗРЬџЅκɖƷ 68 ủдицъВћђһαησΒ₣₤₫₿ 70 ỴỶỸУЯμχΚΥ₮₸₺Ƒ 72 ơờớởỡợКқҰҮΔΛΧ₢ɣ 74 ẢẨẲẮẰẴẶАСХЭңЄΑ 76 ỦЛПЧҺЏΠ₡₱₲₵℮Ʋ 78 ИНҚΗ₽ 80 ỎỔДОЪӘӨΘΟΩ₠₳₼₾Ɖ 82 ưừứửữựЦ 84 Ν₴Ɗ 86 ƠỜỚỞỠỢмфЂҢφ 88 ыю₥₭℠‼ 90 ƯỪỨỬỮỰЋψ⅞ 92 љωΨ℗ 94 жшФЫњΦ⅐⅑⅓⅕⅙⅛ 96 щ※ 98 МΜ₰₻⁈⁉ 100 ― 102 ₪⅗⅜ 104 ⅘⅚⅝ 106 Ж₧℉⅔⅖ 108 Ю 110 ШЉ 112 ЩЊ₩ 114 № 116 ⇧ 118 ↩↪ 122 ₨℃⁇ 124 ⅒ 134 ↔ 152 ₯ 176 ‱";
for (const [, wide, letters] of OTHERS.matchAll(/(\d+) (\S+)/g)) for (const c of letters!) WIDTH[c] = Number(wide);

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

/** Letters with a mark that Expose has no drawing of (app/globals.css): a little wider than the plain ones. */
const LENT = /[\u01e0-\u01f9\u0226-\u0231\u1e00-\u1eff]/;
/** What neither has comes from the device's own: an arrow or a star is wider, a picture widest. */
const width = (c: string) => WIDTH[c] ?? (WIDTH[c.normalize("NFD")[0]!] ?? (c > "\u2e7f" ? 125 : c > "\u218f" ? 105 : 64)) + (LENT.test(c) ? 4 : 0);
/** A character with no width of its own: an accent that comes after its letter, or what makes a sign an emoji. The vowels of Hindi and its kind are no such thing: they take their room on the line. */
const MARK = /[\u0300-\u036f\ufe0e\ufe0f]/;
/** A number in a key, 1️⃣: a figure, and a sign that makes a picture of it. */
const KEY = /[#*\d]\ufe0f?\u20e3/g;

/** The width of one big character, tracking included, in ems. */
export const glyph = (c: string) => (MARK.test(c) ? 0 : width(c) / 100 + (LOOSE.test(c) ? 0 : TRACK));

/** The width of a line of big type, in ems. */
export const ems = (text: string) => [...text.normalize("NFC").replace(KEY, "\ue000")].reduce((w, c) => w + glyph(c), 0);

/**
 * The size at which `width` ems fill a place `room` wide, never more than `max`,
 * nor taller than leaves room for the rest on a phone. (A web page asks its
 * container instead: `fill` in apps/web/lib/big-type.ts.)
 */
export const sizeIn = (width: number, room: number, max: number) => Math.min(max, (Math.min(43, 98.5 / Math.max(width, 0.1)) / 100) * room);

/** Letters the type draws itself, and not as a picture. The others come from the device, and are taken to be tall. */
const DRAWN = /^(?!.+[\ufe0f\u20e3])[ -\u02af\u1e00-\u1eff\u2010-\u2027\u20a0-\u20bf]/;
/** The marks that go under a letter: a dot, a comma, a cedilla, a hook. The comma hangs lowest, and Latvian's cedilla is one. */
const UNDER = /[\u0323-\u0331]/;
const COMMA = /\u0326|[GgKkLlNnRr]\u0327/;

/** Each letter with the marks that belong to it: "ọ̀" is a letter, a dot under it and an accent over it. */
const signsOf = (text: string): string[] => text.normalize("NFC").match(/\P{M}\p{M}*|\p{M}+/gu) ?? [];

/** How far a sign stands above the line it is on, and hangs below it, in ems (measured from the drawings, the lent ones at the size they have in the pictures of links: a page sets them a little smaller). */
function reach(sign: string): { up: number; down: number } {
  if (sign === " ") return { up: 0, down: 0 };
  if (!DRAWN.test(sign)) return { up: 0.9, down: 0.35 };
  const parts = sign.normalize("NFD");
  const [letter = sign, ...marks] = parts;
  const over = marks.filter((m) => !UNDER.test(m)).length;
  const low = /[acegijm-suv-zæœəɛɔŋøı]/.test(letter);
  // An accent that isn't part of the drawing stands a little higher.
  const lent = LENT.test(sign) || sign.length > 1;
  return {
    up: over > 1 ? (low ? 1.02 : 1.18) : over ? (low ? (lent ? 0.87 : 0.81) : lent || /[hl]/.test(letter) ? 0.99 : 0.97) : low && !/[ij]/.test(letter) ? 0.56 : letter === "ð" || (letter === "i" && lent) ? 0.83 : letter === "$" ? 0.78 : 0.76,
    down: COMMA.test(parts) ? 0.3 : over < marks.length ? 0.27 : /[gjpqyJQ@,;ŋŊþƴƒµ¶†‡¿¡]/.test(letter) ? 0.23 : /[()[\]{}|\\/_¦§¢„‚]/.test(letter) ? 0.16 : letter === "$" ? 0.1 : 0.03,
  };
}

/** Of a line's own height, this much more is above the foot of its letters than half, and as much less below it. */
const FOOT = 0.35;

/** The room big type needs under it, in ems, or the tail of a "g" or a comma lands on what comes next. */
export const below = (text: string, height: number) => Math.max(0, ...signsOf(text).map((c) => reach(c).down - (height / 2 - FOOT)));
/** The same above it, for an accent on a capital. */
export const above = (text: string, height: number) => Math.max(0, ...signsOf(text).map((c) => reach(c).up - (height / 2 + FOOT)));

/** The line height of a few stacked big words, unless a tail hangs over a tall letter. */
const STACKED = 0.9;
/** What stays free between those two. */
const APART = 0.035;
/** Letters this near above one another count as over each other: some lean out of their own width, and the browser moves pairs like "To" closer. */
const NEAR = 0.08;

/** Where each letter of a line begins and ends, and how far it reaches. */
function laid(line: string) {
  let x = 0;
  return signsOf(line).map((sign) => {
    const from = x;
    x += ems(sign);
    return { from, to: x, ...reach(sign) };
  });
}

/** The line height at which nothing of a line touches the one under it. */
export function apart(lines: string[]): number {
  let height = STACKED;
  const rows = lines.map(laid);
  rows.slice(1).forEach((row, i) => {
    for (const a of rows[i]!) for (const b of row) if (b.from < a.to + NEAR && b.to > a.from - NEAR) height = Math.max(height, a.down + b.up + APART);
  });
  return height;
}

/** Writing that stands taller and hangs lower than Latin letters, in the device's own type: Arabic, Hindi, Thai and their kind. */
const TALLER = /^[\u0590-\u1cff]/;

/** The line height for words that may break anywhere, at which no letter of a line touches the next: set solid, but for letters with marks over or under them. */
export function solid(text: string): number {
  const all = signsOf(text).filter((sign) => DRAWN.test(sign) || TALLER.test(sign)).map(reach);
  return Math.max(1, Math.max(0, ...all.map((r) => r.up)) + Math.max(0, ...all.map((r) => r.down)));
}

/**
 * A few words over the number of lines, up to three, that sets them largest:
 * where to break them, and the size, in hundredths of the container's width.
 * Together they stay within `tall`, in the same measure. `height` is that of a
 * line, and `over` and `under` the room they need around them, in ems.
 */
export function stack(text: string, tall: number): { lines: string[]; size: number; height: number; over: number; under: number } {
  const words = text.trim().split(/\s+/);
  let best = { lines: [text.trim()], size: 0, height: STACKED, over: 0, under: 0 };
  for (let a = 1; a <= words.length; a++) {
    for (let b = a; b <= words.length; b++) {
      const lines = [words.slice(0, a), words.slice(a, b), words.slice(b)].filter((l) => l.length).map((l) => l.join(" "));
      const height = apart(lines);
      const over = above(lines[0]!, height);
      const under = below(lines.at(-1)!, height);
      const size = Math.min(98.5 / Math.max(...lines.map(ems), 0.1), tall / (lines.length * height + over + under));
      // fewer lines when it makes next to no difference
      if (size > best.size * (lines.length > best.lines.length ? 1.04 : 1)) best = { lines, size, height, over, under };
    }
  }
  return best;
}
