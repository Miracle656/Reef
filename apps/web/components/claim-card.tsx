"use client";

import { useId, useMemo } from "react";
import { claimLink } from "@umbra/core";
import { DESIGNS, cardSvg, faded, type CardSays } from "@/lib/claim-art/poster";

/**
 * A claim link's card: the very drawing chat apps will show, with this amount on
 * it. `bare` leaves out the writing, for a thumbnail. The markup is our own
 * drawing; no text anyone typed is in it (see lib/claim-art/poster.ts).
 */
export function ClaimCard({ look, amount, used = false, small = false, bare = false }: { look: claimLink.LinkLook; amount: string; used?: false | "collected" | "back"; small?: boolean; bare?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const svg = useMemo(() => {
    const design = used ? faded(DESIGNS[look.card]) : DESIGNS[look.card];
    const says: CardSays = bare ? null : used ? { line: used === "back" ? "Taken back" : "Already collected" } : look.surprise ? { line: "Open it to see how much" } : amount ? { amount } : null;
    return cardSvg(design, says, `c${id}`);
  }, [look.card, look.surprise, amount, used, bare, id]);
  const title = claimLink.cardFor(look.card).title;
  return (
    <span
      role="img"
      aria-label={used ? `${title}. ${used === "back" ? "Taken back" : "Already collected"}` : look.surprise || !amount ? title : `${title}: ${amount}`}
      className={`block aspect-[1200/630] w-full overflow-hidden ${bare ? "rounded-xl" : small ? "rounded-[20px]" : "rounded-[24px]"} [&>svg]:block [&>svg]:h-full [&>svg]:w-full`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
