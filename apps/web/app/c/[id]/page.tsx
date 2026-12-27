import type { Metadata } from "next";
import { headers } from "next/headers";
import { claimLink } from "@umbra/core";
import { ClaimPage } from "@/components/claim-page";
import { about } from "@/lib/cards";
import { NETWORK } from "@/lib/mode";
import { cardPicture } from "@/lib/claim-art/picture";
import { readLinkFacts, type LinkFacts } from "@/lib/server/claim-link";
import { readShort } from "@/lib/server/claim-short";
import type { ShortLink } from "@/lib/use-claim";

/**
 * /c/<card and both public keys>#<secret>, or /c/<short code>#<secret>: where a claim link opens.
 *
 * This server half knows only what the chain shows for the public half: the
 * amount that waits there. It fills in the title and the preview picture chat
 * apps show, and gives the page its first number, so nobody stares at a
 * spinner. The secret after # never gets here; the browser half opens the link.
 *
 * No canonical address on this page, ever: phones share that address instead of
 * the one in the bar, and it would be one without the key.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 15;

interface Props {
  params: Promise<{ id: string }>;
}

/** This site's own address, for the picture's. Only names known to be ours: the header is whatever the visitor sent. */
function siteOf(host: string | null): URL {
  if (NETWORK !== "mainnet" && host && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return new URL(`http://${host}`);
  if (host && /^[a-z0-9-]+\.vercel\.app$/.test(host)) return new URL(`https://${host}`);
  return new URL("https://intodreef.xyz");
}

/** The public half; a mail scanner that spelled out the `#` leaves the rest of the link stuck to it. */
const pathOf = async (params: Props["params"]) => decodeURIComponent((await params).id).split("#")[0]!;

/** The public half a path stands for. `short` is null for a long link, and when the code couldn't be looked up (`id` is null too then). */
async function find(path: string): Promise<{ id: string | null; short: ShortLink | null }> {
  if (!claimLink.isShortCode(path)) return { id: path, short: null };
  try {
    const row = await readShort(path);
    const short = { id: row?.linkId ?? null, words: row?.words ?? null };
    return { id: short.id, short };
  } catch (e) {
    console.error("[claim] couldn't look a short link up:", e instanceof Error ? e.message : e);
    return { id: null, short: null };
  }
}

/** null when the address isn't a link at all. */
async function factsOf(id: string): Promise<LinkFacts | null> {
  try {
    return await readLinkFacts(id);
  } catch {
    return null;
  }
}

/** What a link shows when nothing can be said of the money in it: the wallet's picture, never a card with an amount. */
function unread(title: string, description: string): Metadata {
  const { openGraph, twitter } = about("wallet", { partly: true });
  return { title: `${title} · ReeF`, description, openGraph: { ...openGraph, title, description }, twitter: { ...twitter, title, description } };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [path, head] = await Promise.all([pathOf(params), headers()]);
  const { id, short } = await find(path);
  const facts = id ? await factsOf(id) : null;
  const metadataBase = siteOf(head.get("host"));
  // A link is for one person. Nothing about it belongs in a search engine, or in the next site's logs.
  const quiet = { metadataBase, robots: { index: false, follow: false }, referrer: "no-referrer" } as const;
  // Looked for and not found is one thing; not able to look is another, and says nothing about the link.
  if (claimLink.isShortCode(path) && !short) return { ...quiet, ...unread("A link on ReeF", "Open this link to see what is in it.") };
  if (!id || !facts) return { ...quiet, ...unread("This link can't be read", "Ask for it again, and copy all of it.") };

  const { look } = claimLink.decodeLinkId(id);
  const card = claimLink.cardFor(look.card);
  // Money is only spoken of when it is there. Anyone can write the address of an empty link, and
  // "Money for you" on ReeF's own name would be bait.
  const [title, description] =
    facts.state === "waiting"
      ? [
          // The amount is in the title too: some apps shrink the picture, and a screen reader never sees it.
          look.surprise || !facts.amount ? card.title : `${card.title}: ${facts.amount}`,
          "Sent with ReeF. Open it to put the money in a wallet of your own. Nothing to pay, no PIN, nothing to pass on.",
        ]
      : facts.state === "claimed" || facts.state === "returned"
        ? ["This link has been used", "The money in it was already collected. Ask whoever sent it for a new one."]
        : ["ReeF", "There is nothing in this link right now."];
  const images = [{ url: cardPicture(id, facts), width: 1200, height: 630, alt: title, type: "image/jpeg" }];
  return {
    ...quiet,
    title,
    description,
    openGraph: { title, description, siteName: "ReeF", type: "website", url: `${claimLink.CLAIM_PATH}/${path}`, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function Page({ params }: Props) {
  const path = await pathOf(params);
  const { id, short } = await find(path);
  return <ClaimPage path={path} short={short} facts={id ? await factsOf(id) : null} />;
}
