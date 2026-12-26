import { claimLink } from "@umbra/core";
import type { LinkFacts } from "@/lib/server/claim-link";

/**
 * The address of a link's preview picture. What it shows is part of the
 * address, so an app that kept an old picture asks for the new one when the
 * money is gone. It is only a label: the picture reads the chain itself. A
 * surprise stays one here too: this address is in the page for anyone to read.
 */
export function cardPicture(id: string, facts: Pick<LinkFacts, "state" | "amount">): string {
  const surprise = claimLink.decodeLinkId(id).look.surprise;
  const shows = facts.state !== "waiting" ? facts.state : surprise ? "surprise" : (facts.amount ?? "").replace(/[^0-9A-Za-z.]+/g, "-");
  return `/api/claim/card?${new URLSearchParams({ id, v: shows })}`;
}
