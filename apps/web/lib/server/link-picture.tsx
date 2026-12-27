import { ImageResponse } from "next/og";
import type { ReactElement } from "react";
import sharp from "sharp";
import { DROP } from "@/components/reef-mark";
import { broken, posterSize } from "@/lib/poster";
import { readPost, readable } from "@/lib/post-text";
import { TONE, coloursOf, toneOf } from "@/lib/tones";
import { asking, personAt, personCalled, sharedPost, storedPicture, type Asking, type SharedPerson } from "./feed-read";
import { FONTS, fewer, lettered, type Font } from "./link-letters";

/**
 * The picture a chat app shows for a link to a post or to somebody's page: the
 * same poster the site draws, in the same colour, 1200 by 630. No counts on it,
 * because apps keep these pictures for days. Whoever isn't there, or took their
 * post down, gets the feed's own.
 */
export const LINK_PICTURE = { width: 1200, height: 630 };

const { width: W, height: H } = LINK_PICTURE;
const PAD = 56;
const INK = "#15151a";
/** how much of the width a picture, or a quoted post, takes */
const BESIDE = 560;

// ---- drawing -----------------------------------------------------------------------

/** Under this size, words are read rather than looked at: their lines stand further apart. */
const READ = 64;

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

function Words({ text, w, h, most = 420, least = 38 }: { text: string; w: number; h: number; most?: number; least?: number }) {
  let { words, px } = fitted(text, w, h * 0.94, most, least);
  if (px < READ) ({ words, px } = fitted(text, w, h * 0.84, READ, least));
  return <div style={{ width: w, fontSize: px, fontWeight: 900, lineHeight: px < READ ? 1.12 : 0.98, letterSpacing: "-0.018em", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{words}</div>;
}

/** One line, cut off with "…" where it is too long. */
const line = (px: number, weight: 500 | 900, max: number) => ({ maxWidth: max, fontSize: px, fontWeight: weight, lineHeight: 1.18, letterSpacing: weight === 900 ? "-0.02em" : "0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }) as const;

/** Somebody's picture, or the one their address draws (components/wallet-mark.tsx). */
function Face({ src, address, size }: { src: string | null; address: string; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img src={src} width={size} height={size} style={{ borderRadius: size }} alt="" />;
  const turned = (parseInt(address.slice(10, 12), 16) || 0) % 2 === 1;
  return (
    <svg width={size} height={size} viewBox="-132 -132 264 264">
      <circle r="132" fill={INK} />
      {coloursOf(address).map((fill, i) => (
        <path key={fill} d={DROP} fill={fill} transform={`rotate(${i * 90 + (turned ? 45 : 0)})`} />
      ))}
    </svg>
  );
}

function Lockup() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <svg width={46} height={46} viewBox="-100 -100 200 200">
        {[0, 90, 180, 270].map((turn) => (
          <path key={turn} d={DROP} fill={INK} transform={`rotate(${turn})`} />
        ))}
      </svg>
      <div style={{ fontSize: 44, fontWeight: 900, letterSpacing: "-0.03em", lineHeight: 1 }}>ReeF</div>
    </div>
  );
}

/** A colour with the site's rings on it. */
function Ground({ tone, children }: { tone: string; children: React.ReactNode }) {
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

// ---- who and what --------------------------------------------------------------------

type Who = { address: string; name: string; under: string; face: string | null };

/** The kinds of picture ReeF posts, by how each begins. Nothing else is opened: anybody can store anything, and an SVG takes as long to open as whoever wrote it likes. */
const POSTED = /^(?:\xff\xd8\xff|\x89PNG|GIF8|RIFF[^]{4}WEBP)/;
/** The most pixels of a picture that is opened line by line, and of one that has to be held in memory whole. */
const MOST_PIXELS = 60_000_000;
const MOST_HELD = 16_000_000;
/** A JPEG that is drawn in passes, each over all of it, has about ten. */
const MOST_PASSES = 40;
/** A WebP that moves has some hundreds of pictures in it at most. Each is looked for from the start. */
const MOST_MOVES = 1_000;

/** Whether a picture has more in it than that. A JPEG's passes are counted from part to part up to its end, because a phone may hang a film on it. */
function endless(raw: Buffer): boolean {
  if (raw[0] !== 0xff) {
    let moves = 0;
    for (let at = raw.indexOf("ANMF"); at >= 0; at = raw.indexOf("ANMF", at + 4)) if (++moves > MOST_MOVES) return true;
    return false;
  }
  let passes = 0;
  for (let at = raw.indexOf(0xff, 2); at >= 0 && at + 3 < raw.length; at = raw.indexOf(0xff, at)) {
    const mark = raw[at + 1]!;
    if (mark === 0xd9) return false;
    if (mark === 0xda && ++passes > MOST_PASSES) return true;
    // Some marks stand alone, in the picture itself a nought says that this is none, and those nobody uses are passed over. Every other part says how long it is.
    at += mark === 0xff ? 1 : mark < 0xc0 || (mark >= 0xd0 && mark <= 0xd8) ? 2 : 2 + raw.readUInt16BE(at + 2);
  }
  return false;
}

/** A picture made as small as it is drawn. Null where it wouldn't open in a moment: once begun, opening can't be stopped, and a small file can ask for so much work that every other picture waits for it. */
async function opened(raw: Buffer, w: number, h: number): Promise<Buffer | null> {
  if (endless(raw)) return null;
  const { width, height, format, isProgressive } = await sharp(raw).metadata();
  if (width * height > (isProgressive || format === "gif" || format === "webp" ? MOST_HELD : MOST_PIXELS)) return null;
  return sharp(raw, { limitInputPixels: MOST_PIXELS }).rotate().resize(w, h, { fit: "cover" }).flatten({ background: "#f6f5f1" }).jpeg({ quality: 86 }).toBuffer();
}

/** Fails when the time for asking is over: it ends the waiting, not the opening. */
const over = ({ signal }: Asking) => new Promise<never>((_, no) => (signal.aborted ? no(signal.reason) : signal.addEventListener("abort", () => no(signal.reason), { once: true })));

/** A stored picture as one the renderer can read, no larger than it is drawn. */
async function photo(blobId: string | null | undefined, w: number, h: number, of: Asking): Promise<string | null> {
  const raw = await storedPicture(blobId, of);
  if (!raw || !POSTED.test(raw.toString("latin1", 0, 12))) return null;
  try {
    const small = await Promise.race([opened(raw, w, h), over(of)]);
    return small && `data:image/jpeg;base64,${small.toString("base64")}`;
  } catch {
    if (of.signal.aborted) of.missed = true;
    return null;
  }
}

async function who(address: string, person: SharedPerson | null, of: Asking): Promise<Who> {
  return {
    address,
    name: person?.displayName || person?.handle || "Someone",
    under: person ? `@${person.handle}` : `${address.slice(0, 6)}…${address.slice(-4)}`,
    face: await photo(person?.avatarBlobId, 340, 340, of),
  };
}

/** Under a name that can be drawn; for any other, the one they are found by. */
const called = (is: Who, name: string | undefined): Who => ({ ...is, name: name || is.under.replace("@", "") });

const FeedPicture = () => (
  <Ground tone={TONE.feed}>
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: W, height: H, padding: PAD }}>
      <Lockup />
      <Words text="The feed" w={W - PAD * 2} h={330} />
    </div>
  </Ground>
);

function PersonPicture({ person }: { person: Who }) {
  const w = W - PAD * 2;
  return (
    <Ground tone={toneOf(person.address)}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: W, height: H, padding: `${PAD}px ${PAD}px ${PAD - 6}px` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <Face src={person.face} address={person.address} size={168} />
          <Lockup />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Words text={person.name} w={w} h={250} />
          <div style={line(44, 500, w)}>{person.under}</div>
        </div>
      </div>
    </Ground>
  );
}

/** Somebody's words, or their name where they posted only a picture; beside them the picture, or the post they are about. */
function PostPicture({ by, text, picture, quoted }: { by: Who; text: string; picture: string | null; quoted: { by: Who; text: string; picture: boolean } | null }) {
  const beside = Boolean(picture || quoted);
  const w = beside ? W - BESIDE - PAD - 40 : W - PAD * 2;
  const tone = toneOf(by.address);
  return (
    <Ground tone={tone}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: beside ? W - BESIDE : W, height: H, padding: `${PAD}px 0 ${PAD}px ${PAD}px` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: w }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <Face src={by.face} address={by.address} size={88} />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={line(36, 900, beside ? w - 108 : 720)}>{by.name}</div>
              <div style={line(28, 500, beside ? w - 108 : 720)}>{by.under}</div>
            </div>
          </div>
          {beside ? null : <Lockup />}
        </div>
        <Words text={text || (picture ? "posted a picture" : "posted this")} w={w} h={beside ? 380 : 392} />
      </div>
      {picture ? (
        <div style={{ display: "flex", position: "relative", width: BESIDE, height: H }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picture} width={BESIDE} height={H} alt="" />
          <div style={{ display: "flex", position: "absolute", top: 40, right: 40, padding: "13px 26px 13px 18px", borderRadius: 99, background: "#f6f5f1" }}>
            <Lockup />
          </div>
        </div>
      ) : quoted ? (
        <div style={{ display: "flex", width: BESIDE, height: H, padding: `${PAD}px ${PAD}px ${PAD}px 0` }}>
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: BESIDE - PAD, height: H - PAD * 2, padding: 36, borderRadius: 48, background: toneOf(quoted.by.address) === tone ? "rgba(21,21,26,0.12)" : toneOf(quoted.by.address) }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <Face src={quoted.by.face} address={quoted.by.address} size={56} />
              <div style={line(29, 900, BESIDE - PAD - 72 - 70)}>{quoted.by.name}</div>
            </div>
            <Words text={quoted.text || (quoted.picture ? "A picture" : "A post")} w={BESIDE - PAD - 72} h={330} most={190} least={30} />
          </div>
        </div>
      ) : null}
    </Ground>
  );
}

// ---- sending -------------------------------------------------------------------------

/** A chat app waits a few seconds for a picture, so there is an end to waiting for each part: asking the feed's server for all of it and opening the pictures (the letters have their own, lib/server/link-letters.ts), then drawing. */
const ASK_MS = 5_000;
const DRAW_MS = 3_000;
/** Drawing holds everything else up, the clock too. One that was only late still gets to finish. */
const LATE_MS = 1_000;
/** An emoji takes a server some hundredths of a second to draw. */
const MOST_EMOJI = 40;
const MOST_EMOJI_QUOTED = 15;

/** As a JPEG: some chat apps show no picture that is over a few hundred kilobytes. */
async function drawn(picture: ReactElement, fonts: Font[]): Promise<Buffer> {
  const png = await new ImageResponse(picture, { ...LINK_PICTURE, fonts }).arrayBuffer();
  return sharp(Buffer.from(png)).jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer();
}

/** The feed's own picture, drawn once. */
let ours: Promise<Buffer> | null = null;
const feedPicture = () => (ours ??= drawn(<FeedPicture />, FONTS).catch((e) => ((ours = null), Promise.reject(e))));

/** Kept for a few minutes only: a post that was taken down, or a new face, shows soon. One with something missing is made again half a minute later. */
async function send(picture: ReactElement | null, fonts: Font[], { missed }: Asking): Promise<Response> {
  let body: Buffer | null = null;
  try {
    // An emoji's drawing is fetched while drawing, and that can fail, or hang.
    if (picture) body = await Promise.race([drawn(picture, fonts), new Promise<never>((_, no) => setTimeout(() => setTimeout(no, LATE_MS, new Error("drawing took too long")), DRAW_MS))]);
  } catch (e) {
    console.error("[link picture]", e instanceof Error ? e.message : e);
  }
  const whole = body !== null && !missed;
  body ??= await feedPicture();
  return new Response(new Uint8Array(body), { headers: { "Content-Type": "image/jpeg", "Cache-Control": whole ? "public, max-age=300, s-maxage=300, stale-while-revalidate=600" : "public, max-age=30, s-maxage=30" } });
}

export async function personPicture(handle: string): Promise<Response> {
  const of = asking(ASK_MS);
  const person = await personCalled(handle, of);
  if (!person) return send(null, [], of);
  const is = await who(person.owner, person, of);
  const { texts, fonts } = await lettered([is.name]);
  return send(<PersonPicture person={called(is, texts[0])} />, fonts, of);
}

export async function postPicture(id: string): Promise<Response> {
  const of = asking(ASK_MS);
  const post = await sharedPost(id, of);
  if (!post) return send(null, [], of);
  const { text, quotes } = readPost(post.text);
  const writer = (address: string) => personAt(address, of).then((p) => who(address, p, of));
  const [by, picture, about] = await Promise.all([writer(post.author), photo(post.media[0], BESIDE, H, of), quotes && !post.media.length ? sharedPost(quotes, of) : null]);
  const quoted = about ? { by: await writer(about.author), text: readPost(about.text).text, picture: about.media.length > 0 } : null;
  const { texts, fonts } = await lettered([by.name, fewer(readable(text), MOST_EMOJI), quoted?.by.name ?? "", fewer(readable(quoted?.text ?? ""), MOST_EMOJI_QUOTED)]);
  return send(<PostPicture by={called(by, texts[0])} text={texts[1]!} picture={picture} quoted={quoted && { ...quoted, by: called(quoted.by, texts[2]), text: texts[3]! }} />, fonts, of);
}
