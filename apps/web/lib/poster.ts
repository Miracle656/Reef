import type { CSSProperties } from "react";
import { ems, glyph, solid } from "./big-type";
import { ONE_EMOJI } from "./emoji-signs";

/**
 * Words set as a poster: as large as they go in the width there is, without
 * standing taller than a share of it. The browser breaks the lines; from the
 * measured letters (lib/big-type.ts) this knows how many there will be, so the
 * page is right before anything is drawn, and right on the server too.
 */
const SPACE = ems(" ");
/** An emoji is one wide sign, however many characters it is written with, and it stands higher than the letters: a line it is on counts for this many. */
const WIDE = "\ue000";
const HIGH = 1.15;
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
/** More characters than any poster holds. They aren't measured, or a book pasted into the writing box would hold the page up. */
const FAR_TOO_MANY = 2_000;

/** Letters that stay together: no space, no emoji, and nothing of Chinese, Japanese or Korean, which breaks anywhere. */
const TOGETHER = /[^\s\ue000\u2e80-\u9fff\uac00-\ud7ff\uf900-\ufaff]+/gu;

/** The same words, with each single one cut short that no line could hold even at the size `least`: an address, mostly. Everything around it stays. The smallest size that is tried may lie a step above it. */
export function broken(text: string, least: number): string {
  const room = 98 / (least + STEP);
  const emoji: string[] = [];
  const cut = (word: string) => {
    if (ems(word) <= room) return word;
    let short = "";
    let left = room - ems("…");
    for (const c of word) {
      left -= glyph(c);
      if (left < 0) break;
      short += c;
    }
    return `${short}…`;
  };
  return text
    .replace(ONE_EMOJI, (e) => (emoji.push(e), WIDE))
    .replace(TOGETHER, cut)
    .replaceAll(WIDE, () => emoji.shift() ?? "");
}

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

/** Large words, whoever wrote them: line breaks are theirs, and a long word is broken rather than cut off. Their line height comes from their letters. */
const POSTER = "whitespace-pre-wrap font-black tracking-[-0.018em] [overflow-wrap:anywhere]";
const SHORT = "whitespace-pre-wrap font-black text-[25px] tracking-[-0.025em] [overflow-wrap:anywhere] md:text-[29px]";
const LONG = "whitespace-pre-wrap font-medium text-[18px] leading-[1.4] [overflow-wrap:anywhere]";

export interface Setting {
  /** a poster fills its colour; the other two are read on a quiet panel */
  kind: "poster" | "short" | "long";
  className: string;
  /** a size in `cqw`: what holds it has to be a `@container` */
  style?: CSSProperties;
}

/** How somebody's words are set in a list of posts. With a picture or a link (`company`) they are no poster; over somebody else's post they stand lower (`tall`), and that post's own words smaller than theirs (`most`). */
export function setting(text: string, { company = false, tall = 62, most = 40 }: { company?: boolean; tall?: number; most?: number } = {}): Setting {
  const fits = company ? null : posterSize(text, tall, 9, most);
  // On a wide screen no larger than on a big phone, or one post would fill the window.
  if (fits) return { kind: "poster", className: POSTER, style: { fontSize: `min(${Math.round(fits.size * 4.3)}px, ${fits.size}cqw)`, lineHeight: fits.height } };
  return text.length <= 90 && !text.includes("\n") ? { kind: "short", className: SHORT, style: { lineHeight: Math.max(1.06, solid(text)) } } : { kind: "long", className: LONG };
}

/**
 * The same on a page of its own, where it has the whole of one side: always a
 * poster, and as large as it goes. Beside its replies it also stays low enough
 * for what can be done with it to be in sight (`.post-alone` in globals.css):
 * smaller letters never take more lines than were counted here.
 */
export function alone(text: string, company = false): Setting {
  const fits = posterSize(text, company ? 62 : 118, 5.2);
  if (!fits) return { kind: "long", className: "whitespace-pre-wrap font-bold text-[20px] leading-[1.3] tracking-[-0.012em] [overflow-wrap:anywhere]" };
  const giant = fits.size >= 8;
  const lineHeight = giant ? fits.height : Math.max(1.12, fits.height);
  return {
    kind: "poster",
    className: `post-alone ${giant ? POSTER : "whitespace-pre-wrap font-bold tracking-[-0.022em] [overflow-wrap:anywhere]"}`,
    // --lines: how many times its letters' size the whole stands (.post-alone in globals.css).
    style: { "--size": `${fits.size}cqw`, "--lines": fits.lines * lineHeight, lineHeight } as CSSProperties,
  };
}
