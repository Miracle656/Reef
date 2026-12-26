import type { Metadata } from "next";
import { headers } from "next/headers";
import { claimLink } from "@umbra/core";
import { ClaimPage } from "@/components/claim-page";
import { NETWORK } from "@/lib/mode";
import { cardPicture } from "@/lib/claim-art/picture";
import { readLinkFacts, type LinkFacts } from "@/lib/server/claim-link";

/**
 * /c/<card and both public keys>#<secret>: where a claim link opens.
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
const idOf = async (params: Props["params"]) => decodeURIComponent((await params).id).split("#")[0]!;

/** null when the address isn't a link at all. */
async function factsOf(id: string): Promise<LinkFacts | null> {
  try {
    return await readLinkFacts(id);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [id, head] = await Promise.all([idOf(params), headers()]);
  const facts = await factsOf(id);
  const metadataBase = siteOf(head.get("host"));
  // A link is for one person. Nothing about it belongs in a search engine, or in the next site's logs.
  const quiet = { metadataBase, robots: { index: false, follow: false }, referrer: "no-referrer" } as const;
  if (!facts) return { ...quiet, title: "ReeF", description: "This link can't be read. Ask for it again, and copy all of it." };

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
    openGraph: { title, description, siteName: "ReeF", type: "website", url: `${claimLink.CLAIM_PATH}/${id}`, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function Page({ params }: Props) {
  const id = await idOf(params);
  return <ClaimPage id={id} facts={await factsOf(id)} />;
}
