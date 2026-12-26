"use client";

import { useId, useMemo } from "react";
import { claimLink } from "@umbra/core";
import { DESIGNS, cardPieces, cardSvg, faded, onCard, type CardSays } from "@/lib/claim-art/poster";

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

/**
 * The same card in its pieces. Going `open`, it parts and the money comes
 * forward; going `closed`, the two sheets come back together over it and it is
 * the very card a chat shows. It moves once, when it appears.
 */
export function MovingCard({ look, amount, to }: { look: claimLink.LinkLook; amount: string; to: "open" | "closed" }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const layers = useMemo(() => {
    const p = cardPieces(DESIGNS[look.card], look.surprise ? { line: "Open it to see how much" } : { amount }, `m${id}`);
    return (["ground", "money", "top", "bottom", "notes"] as const).flatMap((name) => (p[name] ? [{ name, svg: onCard(p[name]) }] : []));
  }, [look.card, look.surprise, amount, id]);
  const title = claimLink.cardFor(look.card).title;
  return (
    <span role="img" aria-label={look.surprise ? title : `${title}: ${amount}`} data-to={to} className="claim-move relative block aspect-[1200/630] w-full overflow-hidden rounded-[24px]">
      {layers.map((l) => (
        <span key={l.name} aria-hidden className={`claim-piece claim-${l.name} absolute inset-0 [&>svg]:block [&>svg]:h-full [&>svg]:w-full`} dangerouslySetInnerHTML={{ __html: l.svg }} />
      ))}
    </span>
  );
}
