import { straight } from "@/lib/post-text";
import { BLACK, MEDIUM, REST, SIGNS } from "./link-fonts";

/**
 * The letters of a link picture. What draws it sets one sign after another,
 * left to right, in the fonts it is given. For any other sign it asks somebody
 * else's server while it draws, however long that takes, and prints an empty
 * box where nothing comes. So everything is asked for here first, but for the
 * rare accent that is in another font than its letter, and what can't be drawn
 * is left out.
 */
export type Font = { name: string; data: Buffer; weight: 500 | 900; style: "normal" };

const font = (name: string, data: Buffer, weight: 500 | 900 = 900): Font => ({ name, data, weight, style: "normal" });

/** The brand type, and after it what has the letters and the signs it lacks. */
export const FONTS = [font("Expose", Buffer.from(BLACK, "base64")), font("Expose", Buffer.from(MEDIUM, "base64"), 500), font("Rest", Buffer.from(REST, "base64")), font("Signs", Buffer.from(SIGNS, "base64"))];

/** Every sign a font has a drawing of, read from the list it carries (its "cmap" table). */
function signsIn(data: Buffer): Set<number> {
  const has = new Set<number>();
  const add = (from: number, to: number) => {
    for (let c = from; c <= to && c !== 0xffff; c++) has.add(c);
  };
  for (let t = 12; t < 12 + data.readUInt16BE(4) * 16; t += 16) {
    if (data.toString("latin1", t, t + 4) !== "cmap") continue;
    const cmap = data.readUInt32BE(t + 8);
    for (let i = 0; i < data.readUInt16BE(cmap + 2); i++) {
      const at = cmap + data.readUInt32BE(cmap + 8 + i * 8);
      if (data.readUInt16BE(at) === 4) {
        const twice = data.readUInt16BE(at + 6);
        for (let k = 0; k < twice; k += 2) add(data.readUInt16BE(at + 16 + twice + k), data.readUInt16BE(at + 14 + k));
      } else if (data.readUInt16BE(at) === 12) {
        for (let k = 0; k < data.readUInt32BE(at + 12); k++) add(data.readUInt32BE(at + 16 + k * 12), data.readUInt32BE(at + 20 + k * 12));
      }
    }
  }
  return has;
}

const OURS = new Set(FONTS.filter((f) => f.weight === 900).flatMap((f) => [...signsIn(f.data)]));

export const signs = new Intl.Segmenter("en", { granularity: "grapheme" });
const words = new Intl.Segmenter("en", { granularity: "word" });
const inside = (sign: string, has: Set<number>) => [...sign].every((c) => has.has(c.codePointAt(0)!));

/** An emoji, as the renderer tells one, and where it gets the drawing. */
const EMOJI = /\p{RI}{2}|(?![#*\d](?!\uFE0F?\u20E3))\p{Emoji}/u;
const drawingOf = (emoji: string) => `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${[...(emoji.includes("\u200D") ? emoji : emoji.replaceAll("\uFE0F", ""))].map((c) => c.codePointAt(0)!.toString(16)).join("-")}.svg`;

/** The family that has a letter ours lack. None for writing that isn't set one letter after another: Arabic, Hebrew, Thai or Hindi would come out broken, or back to front. */
function familyOf(letter: string, all: string): string | null {
  if (/\p{sc=Hang}/u.test(letter)) return "Noto Sans KR";
  if (/[\p{scx=Hira}\p{scx=Kana}\p{scx=Han}]/u.test(letter)) return /[\p{sc=Hira}\p{sc=Kana}]/u.test(all) ? "Noto Sans JP" : /\p{sc=Hang}/u.test(all) ? "Noto Sans KR" : "Noto Sans SC";
  return /[\p{sc=Latin}\p{sc=Greek}\p{sc=Cyrillic}]/u.test(letter) ? "Noto Sans" : null;
}

/** 𝗟𝗲𝘁𝘁𝗲𝗿𝘀 𝓭𝓻𝓪𝔀𝓷 as signs, and wide, raised, ringed or Roman ones, are the plain ones underneath. A sign of nobody's (a company's own mark) means nothing in another type. */
const DRESSED = /[\u{1D400}-\u{1D7FF}\u{1F130}-\u{1F149}\uFF01-\uFF5E\uFFE0-\uFFE6\u2024\u2025\u2474-\u249B\u24B6-\u24E9\u2160-\u217F\u02B0-\u02B8\u02E0-\u02E4\u1D2C-\u1D6A\u1D9B-\u1DBF\u207A-\u207E\u208A-\u208E\u2090-\u209C]/gu;
/** Signs that say the same as one the type has: hyphens, a long dash, the apostrophes of Hausa and Uzbek, arrows, crosses. A soft hyphen only marks where a word may break. */
const SAME: Record<string, string> = { "\u00AD": "", "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2015": "—", "\u223C": "~", "\u22C5": "·", "\u02BC": "’", "\u02BE": "’", "\u02BB": "‘", "\u02BF": "‘", "➔": "→", "➜": "→", "➤": "→", "✕": "×", "✘": "✗", "☒": "✗" };
const SAMES = new RegExp(`[${Object.keys(SAME).join("")}]`, "g");
/** Numbers in a ring, from nought. The type's own rings run into the lines above and below, so they stand in brackets, and apart from a number beside them. */
const RINGS = ["⓪①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳", "⓿❶❷❸❹❺❻❼❽❾❿⓫⓬⓭⓮⓯⓰⓱⓲⓳⓴", " ➀➁➂➃➄➅➆➇➈➉", " ➊➋➌➍➎➏➐➑➒➓", " ⓵⓶⓷⓸⓹⓺⓻⓼⓽⓾"];
const tidy = (text: string) =>
  straight(text)
    .normalize("NFC")
    .replace(SAMES, (s) => SAME[s]!)
    .replace(/[\u2460-\u2473\u24EA-\u24FF\u2776-\u2793]/g, (s) => `(${RINGS.find((r) => r.includes(s))!.indexOf(s)})`)
    .replace(DRESSED, (s) => s.normalize("NFKC"))
    .replace(/\p{Co}/gu, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]/g, " ");

/** A number in a key (1️⃣) is a picture where it stands alone. Beside a figure or a letter it is part of a word to the renderer, which has no picture of a word: there it is the plain number. */
const unlocked = (text: string) => [...words.segment(text)].map(({ segment: word }) => (/^.\uFE0F?\u20E3$/.test(word) ? word : word.replace(/\uFE0F?\u20E3/g, ""))).join("");

/** "Ọ̀" as "Ò" and a dot. There is no drawing of the whole, and the renderer puts every loose accent where it belongs on a small letter: on a capital it would stand inside it. A dot is under them all. */
function dotted(sign: string, has: Set<number>): string {
  const [, letter = "", accents = ""] = /^(\p{L})\u0323(\p{M}+)$/u.exec(sign.normalize("NFD")) ?? [];
  const whole = (letter + accents).normalize("NFC");
  return [...whole].length === 1 && [...sign.normalize("NFC")].length > 1 && inside(whole, has) ? `${whole}\u0323` : sign;
}

/** A line drawn through a letter. What was struck out was taken back, and the line itself can't be drawn. */
const STRUCK = /[\u0335-\u0338]/;

/** Each emoji is a drawing that is fetched and takes its time, so the words end where there would be more than `most`. */
export function fewer(text: string, most: number): string {
  let left = most;
  let out = "";
  for (const { segment: sign } of signs.segment(text)) {
    if (EMOJI.test(sign) && !inside(sign, OURS) && left-- === 0) return `${out.trimEnd()}…`;
    out += sign;
  }
  return out;
}

/** Ask for something that a picture is only nicer with. */
const ASK_MS = 2_500;

/** These letters in the heaviest weight of a family. The old browser named here is sent a kind of font the renderer can read. */
async function fetched(family: string, letters: string): Promise<Font | null> {
  try {
    const signal = AbortSignal.timeout(ASK_MS);
    const css = await fetch(`https://fonts.googleapis.com/css2?family=${family.replaceAll(" ", "+")}:wght@900&text=${encodeURIComponent(letters)}`, {
      signal,
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1" },
    });
    const url = /src: url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('(?:opentype|truetype)'\)/.exec(await css.text())?.[1];
    const file = url ? await fetch(url, { signal }) : null;
    return file?.ok ? font(family, Buffer.from(await file.arrayBuffer())) : null;
  } catch {
    return null;
  }
}

/**
 * Several people's words, ready to be drawn, and the fonts to draw them in.
 * What is only a sign and can't be drawn leaves a gap: without one, two
 * figures it stood between would read as one. Words in letters that can't be
 * drawn come back empty, all of them: half of what somebody said isn't what
 * they said.
 */
export async function lettered(raw: string[]): Promise<{ texts: string[]; fonts: Font[] }> {
  const all = raw.map((text) => unlocked(tidy(text)));
  const emoji = new Set<string>();
  const wanted = new Map<string, Set<string>>();
  for (const text of all)
    for (const { segment: sign } of signs.segment(text)) {
      if (inside(sign, OURS)) continue;
      const letter = [...sign][0]!;
      const family = familyOf(letter, text);
      if (EMOJI.test(sign)) emoji.add(sign);
      else if (family && !OURS.has(letter.codePointAt(0)!)) wanted.set(family, (wanted.get(family) ?? new Set()).add(letter));
    }

  const [more, drawings] = await Promise.all([
    Promise.all([...wanted].map(([family, letters]) => fetched(family, [...letters].join("")))),
    Promise.all([...emoji].map((e) => fetch(drawingOf(e), { method: "HEAD", signal: AbortSignal.timeout(ASK_MS) }).then((r) => (r.ok ? e : null), () => null))),
  ]);
  const extra = more.filter((f) => f !== null);
  const known = new Set([...OURS, ...extra.flatMap((f) => [...signsIn(f.data)])]);
  const drawn = new Set(drawings);

  const texts = all.map((text) => {
    let out = "";
    for (const { segment } of signs.segment(text)) {
      const sign = dotted(segment, known);
      if (sign === "\n" || sign === " " || inside(sign, known) || drawn.has(sign)) out += sign;
      else if (STRUCK.test(sign)) out += " ";
      else {
        // A letter under a pile of accents keeps the ones there are.
        const [letter, ...marks] = [...sign].filter((c) => known.has(c.codePointAt(0)!));
        if (letter && sign.startsWith(letter)) out += letter + marks.join("");
        else if (/^[\p{L}\p{Nd}\p{Nl}\p{M}]/u.test(sign)) return "";
        else if (!/^\p{Cf}/u.test(sign)) out += " ";
      }
    }
    return out.replace(/ {2,}/g, " ").trim();
  });
  // A list of its own each time: the renderer keeps what it fetches with the list it was given, for every picture after.
  return { texts, fonts: [...FONTS, ...extra] };
}
