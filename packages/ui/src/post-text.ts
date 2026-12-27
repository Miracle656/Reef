/**
 * What is in somebody's words: links, people, and the post they are quoting.
 * No drawing here (components/rich-text.tsx does that, on the web and on the
 * phone), so a page made on the server can read a post the same way.
 */

/** What the chain takes, in bytes: an emoji is 4 or more, a naira sign 3 (packages/move: post.move, profile.move). */
export const MOST = { post: 560, name: 50, bio: 280 } as const;
/** A quote keeps room for the address of the post it is about. */
export const MOST_QUOTE = 480;

export const bytes = (text: string) => new TextEncoder().encode(text).length;

/** Without the unseen signs that turn the direction of writing around: with one, a link or a name can be made to read as another. */
export const straight = (text: string) => text.replace(/[\u202a-\u202e\u2066-\u2069]/g, "");

/** Every kind of quotation mark, however many stand together, and with unseen signs between them. */
const MARKS = /(?:["'`\u00b4\u02b9-\u02bd\u02c8\u02dd\u02ee\u05f3\u05f4\u2032-\u2037\u201a\u201e\u275b-\u2760\u3003\u301d-\u301f\uff02\uff07\p{Pi}\p{Pf}][\p{M}\p{Cf}]*)+/gu;
/** What somebody wrote, in quotes, for a title or a picture of ours. They can't close them: what stood after that would read as ReeF's own words. */
export const quoted = (text: string) => `“${text.replace(MARKS, "'")}”`;

export type Piece = { kind: "words"; text: string } | { kind: "link"; text: string; href: string } | { kind: "person"; text: string; handle: string };

// An address first, so an "@" inside one is never taken for a person. A person
// is written in the letters a handle can have, and not stuck to a word before
// it, so an e-mail address isn't one.
const TOKEN = /(https?:\/\/[^\s<>]+|www\.[^\s<>.]+\.[^\s<>]+)|(^|[^\w@])@([a-z0-9_]{3,20})(?![\w@])/gi;
const STOPS = /[.,!?;:'"…”’»]+$/;

/** The address without the full stop or the bracket the sentence put after it. One that opened a bracket keeps it. */
function address(raw: string): string {
  let url = raw.replace(STOPS, "");
  for (;;) {
    const open = url.endsWith(")") ? "(" : url.endsWith("]") ? "[" : null;
    if (!open || url.split(url.at(-1)!).length <= url.split(open).length) return url;
    url = url.slice(0, -1).replace(STOPS, "");
  }
}

/** About how many letters of a link are shown. */
const LINK = 34;

/**
 * What a link says: the site it opens, as a browser reads it, then as much of
 * the rest as there is room for. A name of more than 60 letters is cut, and only
 * at its front. What stands before an "@" in an address is left out, for it can
 * be written to look like a site.
 */
function told(href: string): string | null {
  let site: string;
  try {
    site = new URL(href).host;
  } catch {
    return null;
  }
  // A browser writes a letter from outside plain English as `xn--…`, which gives a look-alike of somebody's
  // name away. The phone's own reader of addresses leaves it as it is, so there such an address stays words.
  if (/[^\x00-\x7f]/.test(site)) return null;
  // The end of a name says whose it is.
  if (site.length > 60) return `…${site.slice(-59)}`;
  const rest = [...href.replace(/^https?:\/\/[^/?#\\]*/i, "").replace(/^[/\\]$/, "")];
  const room = Math.max(6, LINK - site.length);
  return site + (rest.length > room ? `${rest.slice(0, room - 1).join("")}…` : rest.join(""));
}

export function pieces(raw: string): Piece[] {
  const text = straight(raw);
  const out: Piece[] = [];
  let last = 0;
  const words = (to: number) => {
    if (to > last) out.push({ kind: "words", text: text.slice(last, to) });
  };
  for (const m of text.matchAll(TOKEN)) {
    const [whole, link, lead = "", handle] = m;
    const start = m.index;
    if (link) {
      const url = address(link);
      const href = /^www\./i.test(url) ? `https://${url}` : url;
      const says = told(href);
      if (!says) continue;
      words(start);
      out.push({ kind: "link", text: says, href });
      last = start + url.length;
    } else if (handle) {
      words(start + lead.length);
      out.push({ kind: "person", text: `@${handle}`, handle: handle.toLowerCase() });
      last = start + whole.length;
    }
  }
  words(text.length);
  return out;
}

/** The words where nobody can press a link, in a title or a picture: of each only the name of its site. */
export const readable = (text: string) => pieces(text).map((p) => (p.kind === "link" ? told(new URL(p.href).origin)!.replace(/^www\./i, "") : p.text)).join("");

export const hasLink = (text: string) => pieces(text).some((p) => p.kind === "link");

/** ReeF's own addresses: a link to a post there is a post, on any other site it is a link. */
const OURS = /^(?:www\.)?intodreef\.xyz$|^reef-web-one\.vercel\.app$/i;
const POST = /(^|\s)(?:https?:\/\/([^\s/]+))?\/p\/(0x[0-9a-f]{1,64})(?![\w/])(?:[?#]\S*)?/gi;

/** A prediction market somebody named: the composer writes its bare address, for a card to be drawn from (components/post-extras.tsx). */
const MARKET = /(^|\s)\/m\/0x[0-9a-f]*(?![\w/])(?:\?\S*)?/gi;

/** A post's words, and the post it quotes: the composer writes `/p/<id>` after the words, and a pasted link counts too. */
export function readPost(raw: string): { text: string; quotes: string | null } {
  let quotes: string | null = null;
  // One space where it stood, not the two around it.
  const gap = (lead: string, next: string | undefined) => (lead === " " && /\s/.test(next ?? "") ? "" : lead);
  const words = straight(raw ?? "").replace(POST, (all: string, lead: string, host: string | undefined, id: string, at: number, whole: string) => {
    if (quotes || (host && !OURS.test(host) && !(host === (globalThis as { location?: { host?: string } }).location?.host))) return all;
    quotes = id.toLowerCase();
    return gap(lead, whole[at + all.length]);
  });
  const text = words.replace(MARKET, (all: string, lead: string, at: number, whole: string) => gap(lead, whole[at + all.length])).trim();
  return { text: text || (words.trim() ? "A prediction market" : ""), quotes };
}

/** The first words of a post, as the feed's server cuts them for a notification: the address of a quoted post or a market may be cut in half. */
export const previewOf = (raw: string | undefined) => readPost((raw ?? "").replace(/(^|\s)(?:https?:\/\/\S+)?\/p\/0x[0-9a-f]*$/i, "$1")).text;
