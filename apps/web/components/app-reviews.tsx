"use client";

import { useEffect, useState } from "react";
import { apps } from "@umbra/core";
import { useSignedInAddress } from "@/lib/account";
import { useAppReviews, useSubmitReview } from "@/lib/apps";
import { TONE } from "@/lib/tones";
import { shortAddr, timeAgo } from "@/lib/utils";
import { GLYPH, Glyph, GoLink, Pill, Wrong } from "./job";
import { RowsSkeleton } from "./skeleton";
import { Button, Spinner, Textarea } from "./ui";

const STAR = "M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z";

function Star({ fill, size }: { fill: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
      <path d={STAR} />
    </svg>
  );
}

/** Five stars, filled to the nearest whole one. */
export function Stars({ value, size = 18 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} fill={value >= n - 0.5} size={size} />
      ))}
    </span>
  );
}

/** One star with "4.5 (12)" beside it. Nothing when the app has no reviews. */
export function RatingChip({ rating }: { rating?: apps.AppRating }) {
  if (!rating?.count) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[15px] font-bold">
      <Star fill size={16} />
      {rating.average.toFixed(1)}
      <span className="font-medium text-ink-soft">({rating.count})</span>
    </span>
  );
}

const UsedBadge = () => (
  <span className="on-tint inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[13px] font-bold" style={{ background: TONE.safe }} title="The Sui network shows this wallet using the app's contracts">
    <Glyph d={GLYPH.check} className="h-3.5 w-3.5" width={3.2} />
    Used this app
  </span>
);

/**
 * An app's reviews, and the signed-in wallet's own. Writing one is one tap on
 * "Post review", which is the passkey prompt: the wallet signs the review.
 */
export function AppReviews({ app }: { app: string }) {
  const address = useSignedInAddress();
  const data = useAppReviews(app);
  const submit = useSubmitReview();
  const mine = address ? data.data?.reviews.find((r) => r.owner === address) : undefined;

  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"post" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Start an edit from what is already there.
  useEffect(() => {
    if (editing && mine) {
      setRating(mine.rating);
      setText(mine.text);
    }
  }, [editing, mine]);

  async function run(kind: "post" | "remove") {
    if (!address) return;
    setError(null);
    setBusy(kind);
    try {
      await submit(address, kind === "remove" ? { app, remove: true } : { app, rating, text });
      setEditing(false);
      setRating(0);
      setText("");
    } catch (e) {
      const said = e instanceof Error ? e.message : "";
      // Closing the passkey prompt isn't an error worth showing.
      setError(/abort|cancel|not allowed|timed out/i.test(said) ? null : said || "The review couldn't be saved. Try again.");
    } finally {
      setBusy(null);
    }
  }

  if (data.isLoading) return <RowsSkeleton rows={3} />;
  if (!data.data) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <p className="text-[17px] font-bold">Reviews can&apos;t be read right now.</p>
        <Pill className="px-5" onClick={() => void data.refetch()}>
          Try again
        </Pill>
      </div>
    );
  }
  const { rating: total, reviews, off } = data.data;
  if (off) return <p className="text-[17px] text-ink-soft">Reviews aren&apos;t switched on here yet.</p>;
  const writing = address && (!mine || editing);

  return (
    <div>
      {total.count ? (
        <div className="flex items-end gap-5">
          <span aria-hidden className="text-[96px] font-black leading-[0.8] tracking-[-0.018em]">
            {total.average.toFixed(1)}
          </span>
          <span>
            <Stars value={total.average} size={26} />
            <span className="mt-1 block text-[15px] font-bold leading-snug">
              {total.count} {total.count === 1 ? "review" : "reviews"}
            </span>
            {total.usedCount ? <span className="block text-[15px] leading-snug text-ink-soft">{total.usedCount} from {total.usedCount === 1 ? "a wallet" : "wallets"} that used it</span> : null}
          </span>
        </div>
      ) : (
        <p className="text-[22px] font-black leading-tight tracking-[-0.025em]">No reviews yet. Be the first.</p>
      )}

      {!address ? (
        <div className="mt-5 rounded-[24px] bg-[color:var(--field)] p-4">
          <p className="text-[16px] leading-snug">Open your wallet to leave a review. It is signed by your wallet, so every review comes from a real account.</p>
          <GoLink href="/" className="mt-4 w-full">
            Open your wallet
          </GoLink>
        </div>
      ) : writing ? (
        <div className="mt-5 rounded-[28px] bg-surface-muted p-4">
          <h3 className="text-[20px] font-black leading-tight tracking-[-0.025em]">{mine ? "Change your review" : "Your review"}</h3>
          <div className="-ml-1.5 mt-2 flex" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} ${n === 1 ? "star" : "stars"}`} onClick={() => setRating(n)} className={`grid h-12 w-12 place-items-center rounded-full transition-[transform,opacity] active:scale-90 ${rating >= n ? "" : "opacity-50"}`}>
                <Star fill={rating >= n} size={36} />
              </button>
            ))}
          </div>
          <Textarea value={text} onChange={(e) => setText(e.target.value.slice(0, apps.REVIEW_MAX_TEXT))} rows={3} placeholder="What was it like to use? (optional)" aria-label="Your review" className="mt-3" />
          <p className="mt-2 flex justify-between gap-4 text-[14px] leading-snug text-ink-soft">
            Your passkey signs the review. It is public, with your wallet address.
            <span className="shrink-0 tabular-nums">
              {text.length}/{apps.REVIEW_MAX_TEXT}
            </span>
          </p>
          <div className="mt-4 flex gap-2.5">
            {mine ? (
              <Button size="lg" variant="outline" className="flex-1" onClick={() => setEditing(false)} disabled={busy !== null}>
                Cancel
              </Button>
            ) : null}
            <Button size="lg" className="flex-1" onClick={() => run("post")} disabled={!rating || busy !== null}>
              {busy === "post" ? <Spinner /> : null}
              {mine ? "Save review" : "Post review"}
            </Button>
          </div>
        </div>
      ) : null}
      {error ? (
        <div className="mt-3">
          <Wrong>{error}</Wrong>
        </div>
      ) : null}

      {reviews.length ? (
        <ul className="mt-6 divide-y divide-[color:var(--glass-border)]">
          {reviews.map((r) => (
            <li key={r.owner} className="py-5 first:pt-0">
              <div className="flex items-center justify-between gap-3">
                <Stars value={r.rating} />
                <span className="text-[14px] text-ink-soft">{timeAgo(r.updatedAtMs)}</span>
              </div>
              {r.text ? <p className="mt-2 whitespace-pre-wrap text-[18px] font-medium leading-snug [overflow-wrap:anywhere]">{r.text}</p> : null}
              <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-[15px] font-bold">
                {r.owner === address ? "You" : shortAddr(r.owner)}
                {r.used ? <UsedBadge /> : null}
              </div>
              {r.owner === address && !editing ? (
                <div className="mt-3 flex gap-2">
                  <Pill className="px-5" onClick={() => setEditing(true)} disabled={busy !== null}>
                    Change
                  </Pill>
                  <Pill className="px-5" onClick={() => run("remove")} disabled={busy !== null}>
                    {busy === "remove" ? <Spinner /> : null}
                    Remove
                  </Pill>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
