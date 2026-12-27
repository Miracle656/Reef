import sharp from "sharp";
import { readPost, readable } from "@/lib/post-text";
import { toneOf } from "@/lib/tones";
import { asking, personAt, personCalled, sharedPost, storedPicture, type Asking, type SharedPerson } from "./feed-read";
import { fewer, lettered } from "./link-letters";
import { Face, Ground, H, LINK_PICTURE, Line, Lockup, PAD, W, Words, once, send } from "./picture-parts";

export { LINK_PICTURE };

/**
 * The picture a chat app shows for a link to a post or to somebody's page: the
 * same poster the site draws, in the same colour, 1200 by 630. No counts on it,
 * because apps keep these pictures for days. Whoever isn't there, or took their
 * post down, gets the one of a link to the feed.
 */

/** how much of the width a picture, or a quoted post, takes */
const BESIDE = 560;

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
          <Line text={person.under} px={44} weight={500} max={w} />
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
              <Line text={by.name} px={36} weight={900} max={beside ? w - 108 : 720} />
              <Line text={by.under} px={28} weight={500} max={beside ? w - 108 : 720} />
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
              <Line text={quoted.by.name} px={29} weight={900} max={BESIDE - PAD - 72 - 70} />
            </div>
            <Words text={quoted.text || (quoted.picture ? "A picture" : "A post")} w={BESIDE - PAD - 72} h={330} most={190} least={30} />
          </div>
        </div>
      ) : null}
    </Ground>
  );
}

// ---- sending -------------------------------------------------------------------------

/** A chat app waits a few seconds for a picture, so there is an end to waiting for each part: this one for asking the feed's server for all of it and opening the pictures. The letters have their own (./link-letters.ts), and so has the drawing (./picture-parts.tsx). */
const ASK_MS = 5_000;
/** An emoji takes a server some hundredths of a second to draw. */
const MOST_EMOJI = 40;
const MOST_EMOJI_QUOTED = 15;

/** The picture of a link to the feed itself (./page-picture.tsx). */
const ofTheFeed = () => once("feed", async () => (await import("./page-picture")).pagePicture("feed"));

export async function personPicture(handle: string): Promise<Response> {
  const of = asking(ASK_MS);
  const person = await personCalled(handle, of);
  if (!person) return send(null, [], ofTheFeed);
  const is = await who(person.owner, person, of);
  const { texts, fonts } = await lettered([is.name]);
  return send(<PersonPicture person={called(is, texts[0])} />, fonts, ofTheFeed, of.missed);
}

export async function postPicture(id: string): Promise<Response> {
  const of = asking(ASK_MS);
  const post = await sharedPost(id, of);
  if (!post) return send(null, [], ofTheFeed);
  const { text, quotes } = readPost(post.text);
  const writer = (address: string) => personAt(address, of).then((p) => who(address, p, of));
  const [by, picture, about] = await Promise.all([writer(post.author), photo(post.media[0], BESIDE, H, of), quotes && !post.media.length ? sharedPost(quotes, of) : null]);
  const quoted = about ? { by: await writer(about.author), text: readPost(about.text).text, picture: about.media.length > 0 } : null;
  const { texts, fonts } = await lettered([by.name, fewer(readable(text), MOST_EMOJI), quoted?.by.name ?? "", fewer(readable(quoted?.text ?? ""), MOST_EMOJI_QUOTED)]);
  return send(<PostPicture by={called(by, texts[0])} text={texts[1]!} picture={picture} quoted={quoted && { ...quoted, by: called(quoted.by, texts[2]), text: texts[3]! }} />, fonts, ofTheFeed, of.missed);
}
