import { TRACK, ems, solid } from "@umbra/ui/big-type";

/**
 * How somebody's words are set, the same as on the web (apps/web/lib/poster.ts).
 * A few of them are a poster: as large as they go in the width there is,
 * without standing taller than a share of it. From the measured letters it is
 * known how many lines that makes, so nothing is measured on the screen first.
 */
const SPACE = ems(" ");
/** An emoji is one wide sign, however many characters it is written with, and it stands higher than the letters: a line it is on counts for this many. */
const WIDE = "\ue000";
const HIGH = 1.15;
/** One emoji as people count them, a country's flag and a number in a key included. */
const ONE_EMOJI = /[\u{1F1E6}-\u{1F1FF}]{2}|[#*\d]\ufe0f?\u20e3|\p{Extended_Pictographic}(?:\u200d\p{Extended_Pictographic}|[\ufe0f\u{1F3FB}-\u{1F3FF}])*/gu;
/** A word, a run of emoji, or one sign of Chinese, Japanese or Korean with the stops and brackets that stick to it. */
const UNIT = /\ue000+|[（「『【〈《]*[\u2e80-\u9fff\uac00-\ud7ff\uf900-\ufaff][、。，．！？）」』】〉》ー々]*|[^\ue000\u2e80-\u9fff\uac00-\ud7ff\uf900-\ufaff]+/gu;
/** What stays on one line. Up to four emoji do; more of them go on below. */
const unitsOf = (word: string) => (word.match(UNIT) ?? []).flatMap((u) => (u[0] === WIDE && u.length > 4 ? [...u] : [u]));

/** The width of a unit, that of the space before it, and how many lines the one it is on counts for. */
type Unit = { wide: number; gap: number; high: number };

/** How many lines the words take where a line holds `room` ems. */
function linesIn(paragraphs: Unit[][], room: number): number {
  let lines = 0;
  for (const units of paragraphs) {
    let at = 0;
    let line = 1;
    for (const { wide, gap, high } of units) {
      if (at > 0 && at + gap + wide > room) {
        lines += line;
        line = 1;
        at = wide;
      } else at += (at > 0 ? gap : 0) + wide;
      line = Math.max(line, high);
    }
    lines += line;
  }
  return lines;
}

/** How much smaller each size that is tried is than the one before. */
const STEP = 0.25;
/** More characters than any poster holds. They aren't measured, or a book pasted into the writing box would hold the screen up. */
const FAR_TOO_MANY = 2_000;

/**
 * The largest size, in hundredths of the place's width, at which the words
 * stand no taller than `tall`, in the same measure, with how many lines that
 * makes and the height of one. Null when it would be under `least`: they are
 * too many for a poster.
 */
export function posterSize(text: string, tall: number, least: number, most = 40): { size: number; lines: number; height: number } | null {
  if (text.length > FAR_TOO_MANY) return null;
  const height = solid(text);
  const paragraphs = text
    .trim()
    .replace(ONE_EMOJI, WIDE)
    .split("\n")
    .map((line) => line.split(/\s+/).flatMap((word) => unitsOf(word).map((unit, i) => ({ wide: ems(unit), gap: i ? 0 : SPACE, high: unit[0] === WIDE ? HIGH : 1 }))));
  const longest = Math.max(0, ...paragraphs.flat().map((u) => u.wide));
  for (let size = most; size >= least; size -= STEP) {
    const room = 98 / size;
    if (longest > room) continue;
    const lines = linesIn(paragraphs, room);
    if (lines * size * height <= tall) return { size, lines, height };
  }
  return null;
}

export interface Setting {
  /** a poster fills its colour; the other two are read on a quiet panel */
  kind: "poster" | "short" | "long";
  /** for the kit's `T` */
  type: { w: "black" | "medium"; size: number; lh: number; track: number };
}

/** The words somebody puts over a quote leave it room. */
export const OVER_A_QUOTE = { tall: 44 } as const;

/** How somebody's words are set in a place `room` wide. With a picture or a link (`company`) they are no poster; over somebody else's post they stand lower (`tall`), and that post's own words smaller than theirs (`most`). */
export function setting(text: string, room: number, { company = false, tall = 62, most = 40 }: { company?: boolean; tall?: number; most?: number } = {}): Setting {
  const fits = company ? null : posterSize(text, tall, 9, most);
  // On a tablet no larger than on a big phone, or one post would fill the screen.
  if (fits) return { kind: "poster", type: { w: "black", size: Math.floor(Math.min(fits.size * 4.3, (fits.size / 100) * room)), lh: fits.height, track: TRACK } };
  return text.length <= 90 && !text.includes("\n") ? { kind: "short", type: { w: "black", size: 25, lh: Math.max(1.06, solid(text)), track: -0.025 } } : { kind: "long", type: { w: "medium", size: 18, lh: 1.4, track: 0 } };
}
