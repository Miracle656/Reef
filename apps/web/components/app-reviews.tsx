"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apps } from "@umbra/core";
import { useSignedInAddress } from "@/lib/account";
import { useAppReviews, useSubmitReview } from "@/lib/apps";
import { shortAddr, timeAgo } from "@/lib/utils";
import { RowsSkeleton } from "./skeleton";
import { Button, Spinner } from "./ui";

const STAR = "M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z";

function Star({ fill, size }: { fill: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
      <path d={STAR} />
    </svg>
  );
}

/** Five stars, filled to the nearest whole one. */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-px text-[#e8a11c]" role="img" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} fill={value >= n - 0.5} size={size} />
      ))}
    </span>
  );
}

/** "4.5 (12)" beside one star, for a row in a list. Nothing when the app has no reviews. */
export function RatingChip({ rating }: { rating?: apps.AppRating }) {
  if (!rating?.count) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-ink-soft">
      <span className="text-[#e8a11c]">
        <Star fill size={13} />
      </span>
      {rating.average.toFixed(1)}
      <span className="font-normal text-ink-faint">({rating.count})</span>
    </span>
  );
}

function UsedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[color:var(--accent-soft,rgba(0,150,110,0.12))] px-2 py-0.5 text-[11px] font-bold text-[#0a8a5b]" title="The Sui network shows this wallet using the app's contracts">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      Used this app
    </span>
  );
}

const label = "font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint";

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
  if (data.error || !data.data) return <p className="text-sm text-ink-soft">Reviews can&apos;t be read right now.</p>;
  const { rating: total, reviews, off } = data.data;
  if (off) return <p className="text-sm text-ink-soft">Reviews aren&apos;t switched on here yet.</p>;
  const writing = address && (!mine || editing);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {total.count ? (
          <>
            <span className="text-[34px] font-black leading-none tracking-tight">{total.average.toFixed(1)}</span>
            <span>
              <Stars value={total.average} size={16} />
              <span className="block text-[12.5px] text-ink-soft">
                {total.count} {total.count === 1 ? "review" : "reviews"}
                {total.usedCount ? `, ${total.usedCount} from ${total.usedCount === 1 ? "a wallet" : "wallets"} that used it` : ""}
              </span>
            </span>
          </>
        ) : (
          <p className="text-sm text-ink-soft">No reviews yet. Be the first.</p>
        )}
      </div>

      {!address ? (
        <p className="rounded-2xl bg-surface-muted px-4 py-3 text-sm text-ink-soft">
          <Link href="/" className="font-bold text-accent hover:underline">
            Sign in
          </Link>{" "}
          to leave a review. It is signed by your wallet, so every review comes from a real account.
        </p>
      ) : writing ? (
        <div className="rounded-2xl border border-[color:var(--glass-border)] bg-background p-4">
          <p className={label}>{mine ? "Change your review" : "Your review"}</p>
          <div className="mt-2 flex items-center gap-1 text-[#e8a11c]" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} ${n === 1 ? "star" : "stars"}`} onClick={() => setRating(n)} className="rounded-md p-0.5 transition-transform hover:scale-110">
                <Star fill={rating >= n} size={30} />
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, apps.REVIEW_MAX_TEXT))}
            rows={3}
            placeholder="What was it like to use? (optional)"
            aria-label="Your review"
            className="mt-3 w-full resize-none rounded-2xl border border-[color:var(--glass-border)] bg-surface px-4 py-3 text-sm outline-none focus:border-accent"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button onClick={() => run("post")} disabled={!rating || busy !== null}>
              {busy === "post" ? <Spinner /> : null}
              {mine ? "Save review" : "Post review"}
            </Button>
            {mine ? (
              <Button variant="ghost" onClick={() => setEditing(false)} disabled={busy !== null}>
                Cancel
              </Button>
            ) : null}
            <span className="ml-auto font-mono text-[11px] text-ink-faint">
              {text.length}/{apps.REVIEW_MAX_TEXT}
            </span>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-faint">Your passkey signs the review. It is public, with your wallet address.</p>
        </div>
      ) : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {reviews.length ? (
        <ul className="divide-y divide-[color:var(--glass-border)]">
          {reviews.map((r) => (
            <li key={r.owner} className="py-3.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <Stars value={r.rating} />
                <span className="font-mono text-[12px] text-ink-soft">{r.owner === address ? "You" : shortAddr(r.owner)}</span>
                {r.used ? <UsedBadge /> : null}
                <span className="ml-auto text-[12px] text-ink-faint">{timeAgo(r.updatedAtMs)}</span>
              </div>
              {r.text ? <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed">{r.text}</p> : null}
              {r.owner === address && !editing ? (
                <div className="mt-2 flex gap-4 text-[12.5px] font-bold">
                  <button type="button" onClick={() => setEditing(true)} disabled={busy !== null} className="text-accent hover:underline">
                    Change
                  </button>
                  <button type="button" onClick={() => run("remove")} disabled={busy !== null} className="inline-flex items-center gap-1.5 text-ink-soft hover:underline">
                    {busy === "remove" ? <Spinner /> : null}
                    Remove
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
