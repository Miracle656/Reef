import { ImageResponse } from "next/og";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import sharp from "sharp";
import { DROP } from "@/components/reef-mark";
import { TRACK, apart, below, ems, solid } from "@/lib/big-type";
import { ONE_EMOJI } from "@/lib/emoji-signs";
import { broken, posterSize } from "@/lib/poster";
import { coloursOf } from "@/lib/tones";
import { signs, type Font } from "./link-letters";

/** What the pictures of shared links are drawn with, and how they are sent: posts and people (./link-picture), ReeF's own pages (./page-picture), shops and requests for money (./shop-picture). */
export const LINK_PICTURE = { width: 1200, height: 630 };
export const { width: W, height: H } = LINK_PICTURE;
export const PAD = 56;
export const INK = "#15151a";
export const PAPER = "#f6f5f1";

/** Under this size, words are read rather than looked at: their lines stand further apart. */
const READ = 64;

/** An emoji fills a line from top to bottom, so those that have one stand this much further apart. */
const HIGH = 1.1;

/** Words at the largest size that fits `w` by `h`. Where they are too many they are cut at a word, and "…" says so. */
function fitted(text: string, w: number, h: number, most: number, least: number): { words: string; px: number } {
  let words = broken(text.trim(), (least / w) * 100);
  for (;;) {
    const fits = posterSize(words, (h / w) * 100, (least / w) * 100, (most / w) * 100);
    if (fits || words.length < 3) return { words, px: ((fits?.size ?? (least / w) * 100) * w) / 100 };
    const letters = [...words.replace(/…$/, "")];
    const cut = letters.slice(0, Math.floor(letters.length * 0.9)).join("");
    const space = cut.lastIndexOf(" ");
    words = `${(space > cut.length - 24 && space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
  }
}

export function Words({ text, w, h, most = 420, least = 38 }: { text: string; w: number; h: number; most?: number; least?: number }) {
  let { words, px } = fitted(text, w, h * 0.94, most, least);
  if (px < READ) ({ words, px } = fitted(text, w, h * 0.84, READ, least));
  const height = Math.max(px < READ ? 1.12 : 1, solid(words));
  // the last word is always on the last line: its tails get their room
  const foot = below(words.split(/\s/).at(-1)!, height) * px;
  // Each line somebody made is a part of its own: the renderer counts the break as a letter of the word before it, and tears that word apart where it doesn't fit.
  return (
    <div style={{ display: "flex", flexDirection: "column", width: w, fontSize: px, fontWeight: 900, lineHeight: height, letterSpacing: `${TRACK}em`, paddingBottom: foot }}>
      {words.split("\n").map((l, i) => (
        <div key={i} style={{ width: w, minHeight: px * height, lineHeight: l.search(ONE_EMOJI) < 0 ? height : height * HIGH, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
          {l.trim()}
        </div>
      ))}
    </div>
  );
}

/** Fixed words, a line each, as close together as their tails allow. */
export const Say = ({ lines, px }: { lines: readonly string[]; px: number }) => (
  <div style={{ display: "flex", flexDirection: "column", fontSize: px, fontWeight: 900, lineHeight: apart([...lines]), letterSpacing: "-0.03em", whiteSpace: "nowrap" }}>
    {lines.map((l) => (
      <div key={l}>{l}</div>
    ))}
  </div>
);

/** Something that stands at a place of its own. */
export const at = (left: number, top: number, more: CSSProperties = {}): CSSProperties => ({ position: "absolute", display: "flex", left, top, ...more });

/** One line, no longer than `max` pixels. It is cut here and not by the renderer, which cuts off marks over and under the letters too, and may push the "…" out of sight. */
export function Line({ text, px, weight, max }: { text: string; px: number; weight: 500 | 900; max: number }) {
  let said = text;
  if (ems(text) * px > max) {
    said = "";
    for (const { segment: sign } of signs.segment(text)) {
      if (ems(`${said}${sign}…`) * px > max) break;
      said += sign;
    }
    said = `${said.trimEnd()}…`;
  }
  return <div style={{ maxWidth: max, fontSize: px, fontWeight: weight, lineHeight: 1.18, letterSpacing: weight === 900 ? "-0.02em" : "0", whiteSpace: "nowrap" }}>{said}</div>;
}

export function Lockup({ color = INK }: { color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, color }}>
      <svg width={46} height={46} viewBox="-100 -100 200 200">
        {[0, 90, 180, 270].map((turn) => (
          <path key={turn} d={DROP} fill={color} transform={`rotate(${turn})`} />
        ))}
      </svg>
      <div style={{ fontSize: 44, fontWeight: 900, letterSpacing: "-0.03em", lineHeight: 1 }}>ReeF</div>
    </div>
  );
}

/** Somebody's picture, or the one their address draws (components/wallet-mark.tsx). */
export function Face({ src = null, address, size, style }: { src?: string | null; address: string; size: number; style?: CSSProperties }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img src={src} width={size} height={size} style={{ borderRadius: size, ...style }} alt="" />;
  const turned = (parseInt(address.slice(10, 12), 16) || 0) % 2 === 1;
  return (
    <svg width={size} height={size} viewBox="-132 -132 264 264" style={style}>
      <circle r="132" fill={INK} />
      {coloursOf(address).map((fill, i) => (
        <path key={fill} d={DROP} fill={fill} transform={`rotate(${i * 90 + (turned ? 45 : 0)})`} />
      ))}
    </svg>
  );
}

/** A colour with the site's rings on it. */
export function Ground({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <div style={{ width: W, height: H, display: "flex", position: "relative", overflow: "hidden", background: tone, color: INK, fontFamily: "Expose" }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", top: 0, left: 0 }}>
        {[1200, 860, 660, 520].map((side, i) => (
          <rect key={side} x={940 - side / 2} y={360 - side / 2} width={side} height={side} rx={side * 0.3 + i * 4} fill="#ffffff" fillOpacity={0.08} />
        ))}
      </svg>
      {children}
    </div>
  );
}

/** The awning over every shop, from one side to the other. */
export function Awning({ height = 118 }: { height?: number }) {
  const [n, w] = [12, 100];
  const stripe = (i: number, drop = 0) => `M${i * w} 0h${w}v${height - w / 2 + drop}a${w / 2} ${w / 2} 0 0 1-${w} 0z`;
  return (
    <svg width={W} height={height + 12} viewBox={`0 0 ${W} ${height + 12}`} style={{ position: "absolute", top: 0, left: 0 }}>
      <path d={Array.from({ length: n }, (_, i) => stripe(i, 12)).join("")} fill={INK} fillOpacity={0.16} />
      {Array.from({ length: n }, (_, i) => (
        <path key={i} d={stripe(i)} fill={i % 2 ? PAPER : INK} />
      ))}
    </svg>
  );
}

/** As a JPEG: some chat apps show no picture that is over a few hundred kilobytes. */
export async function drawn(picture: ReactElement, fonts: Font[]): Promise<Buffer> {
  const png = await new ImageResponse(picture, { ...LINK_PICTURE, fonts }).arrayBuffer();
  return sharp(Buffer.from(png)).jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer();
}

// ---- sending -------------------------------------------------------------------------

/** A chat app waits a few seconds for a picture, so there is an end to waiting for the drawing too. */
const DRAW_MS = 3_000;
/** Drawing holds everything else up, the clock too. One that was only late still gets to finish. */
const LATE_MS = 1_000;

const kept = new Map<string, Promise<Buffer>>();
/** A picture that is always the same, drawn when it is first needed. */
export function once(name: string, draw: () => Promise<Buffer>): Promise<Buffer> {
  const picture = kept.get(name) ?? draw().catch((e) => (kept.delete(name), Promise.reject(e)));
  kept.set(name, picture);
  return picture;
}

/**
 * A picture as an answer. It is kept for a few minutes only, because what it
 * shows may change or be taken down. Where there is none, or it isn't drawn in
 * time, `instead` goes out. That one, and one with something missing, is made
 * again half a minute later.
 */
export async function send(picture: ReactElement | null, fonts: Font[], instead: () => Promise<Buffer>, missed = false): Promise<Response> {
  let body: Buffer | null = null;
  try {
    // An emoji's drawing is fetched while drawing, and that can fail, or hang.
    if (picture) body = await Promise.race([drawn(picture, fonts), new Promise<never>((_, no) => setTimeout(() => setTimeout(no, LATE_MS, new Error("drawing took too long")), DRAW_MS))]);
  } catch (e) {
    console.error("[link picture]", e instanceof Error ? e.message : e);
  }
  const whole = body !== null && !missed;
  body ??= await instead();
  return new Response(new Uint8Array(body), { headers: { "Content-Type": "image/jpeg", "Cache-Control": whole ? "public, max-age=300, s-maxage=300, stale-while-revalidate=600" : "public, max-age=30, s-maxage=30" } });
}
