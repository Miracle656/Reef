import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { apps } from "@umbra/core";
import { useAppReviews, useSubmitReview } from "@/lib/apps";
import { useAuth } from "@/lib/auth";
import { shortAddr } from "@/lib/people";
import { touch } from "@/lib/touch";
import { when } from "@/lib/when";
import { Star, Stars } from "./app-icon";
import { Big, Bone, Field, Glyph, Main, OnTone, Pill, Quiet, Sentence, Sheet, T, Tap, Wrong, paintOf, useGround, useRoom } from "./kit";
import { WalletMark } from "./wallet-mark";

/** The network itself shows this wallet using the app's contracts: neither the reviewer nor ReeF says so. */
const UsedIt = () => (
  <OnTone tone="safe">
    <View style={{ height: 30, borderRadius: 15, paddingLeft: 9, paddingRight: 12, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: paintOf("safe") }}>
      <Glyph name="check" size={15} width={3.2} />
      <T w="bold" size={13.5} maxFontSizeMultiplier={1.1}>
        Used this app
      </T>
    </View>
  </OnTone>
);

/** Five stars as large as the pop-up is wide. */
function PickStars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const size = Math.min(72, Math.floor((useRoom() - 24) / 5));
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Rating" style={{ flexDirection: "row", gap: 6, marginTop: 18, marginLeft: -4 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Tap key={n} feel="choose" scale={0.8} accessibilityRole="radio" accessibilityState={{ checked: value === n }} accessibilityLabel={n === 1 ? "1 star" : `${n} stars`} onPress={() => onChange(n)} style={{ opacity: value >= n ? 1 : 0.55 }}>
          <Star on={value >= n} size={size} />
        </Tap>
      ))}
    </View>
  );
}

function Review({ review, own, busy, onChange, onRemove }: { review: apps.AppReview; own: boolean; busy: "post" | "remove" | null; onChange: () => void; onRemove: () => void }) {
  const g = useGround();
  return (
    <View style={{ flexDirection: "row", gap: 14, paddingVertical: 18, borderTopWidth: 1, borderTopColor: g.border }}>
      <WalletMark address={review.owner} size={46} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
          <T w="black" size={17} track={-0.02}>
            {own ? "You" : shortAddr(review.owner)}
          </T>
          <T size={14} color="soft">
            {when(review.updatedAtMs)}
          </T>
        </View>
        <View style={{ marginTop: 4, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <Stars value={review.rating} />
          {review.used ? <UsedIt /> : null}
        </View>
        {review.text ? (
          <T selectable size={17} lh={1.35} style={{ marginTop: 8 }}>
            {review.text}
          </T>
        ) : null}
        {own ? (
          <View style={{ marginTop: 14, flexDirection: "row", gap: 8 }}>
            <Pill label="Change" onPress={onChange} disabled={busy !== null} />
            <Pill label={busy === "remove" ? "Removing…" : "Remove"} onPress={onRemove} disabled={busy !== null} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** An app's reviews, and the way to write one: the wallet signs it with one passkey prompt, on the button that posts it. */
export function AppReviews({ app, name, tone }: { app: string; name: string; tone: string }) {
  const { passkeyWallet } = useAuth();
  const router = useRouter();
  const room = useRoom();
  const data = useAppReviews(app);
  const submit = useSubmitReview();
  const [sheet, setSheet] = useState<{ open: boolean; change: boolean }>({ open: false, change: false });
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"post" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (data.isPending) {
    return (
      <View accessibilityLabel="Loading">
        <Bone width="72%" height={30} radius={10} />
        <Bone width="100%" height={56} radius={28} style={{ marginTop: 18 }} />
      </View>
    );
  }
  if (!data.data) {
    return (
      <View style={{ gap: 16 }}>
        <T w="black" size={24} track={-0.03}>
          Reviews can&apos;t be read right now.
        </T>
        <Quiet label={data.isFetching ? "Trying…" : "Try again"} disabled={data.isFetching} onPress={() => void data.refetch()} />
      </View>
    );
  }
  const { rating: total, reviews, off } = data.data;
  if (off) {
    return (
      <T size={17} color="soft">
        Reviews aren&apos;t switched on here yet.
      </T>
    );
  }

  const me = passkeyWallet?.address;
  const mine = reviews.find((r) => r.owner === me);
  const write = () => {
    setError(null);
    // A change starts from what is there. A new one that was begun, and the pop-up closed on, is still as it was.
    if (mine) {
      setRating(mine.rating);
      setText(mine.text);
    }
    setSheet({ open: true, change: Boolean(mine) });
  };
  async function run(kind: "post" | "remove") {
    setError(null);
    setBusy(kind);
    try {
      await submit(app, kind === "post" ? { rating, text } : null);
      touch.done();
      setSheet((s) => ({ ...s, open: false }));
      setRating(0);
      setText("");
    } catch (e) {
      touch.wrong();
      setError(e instanceof Error && e.message ? e.message : "The review couldn't be saved. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <View>
      {total.count ? (
        <View accessible style={{ flexDirection: "row", alignItems: "flex-end", gap: 18 }}>
          <Big text={total.average.toFixed(1)} max={112} room={room * 0.5} />
          <View style={{ flex: 1, paddingBottom: 12 }}>
            <Stars value={total.average} size={24} />
            <T w="bold" size={16} style={{ marginTop: 5 }}>
              {total.count} {total.count === 1 ? "review" : "reviews"}
            </T>
            {total.usedCount ? (
              <T size={15} color="soft">
                {total.usedCount} from {total.usedCount === 1 ? "a wallet" : "wallets"} that used it
              </T>
            ) : null}
          </View>
        </View>
      ) : (
        <Sentence size={34}>No reviews yet. Be the first.</Sentence>
      )}

      {!passkeyWallet ? (
        <View style={{ marginTop: 14, gap: 16 }}>
          <T size={17} color="soft" lh={1.35}>
            Open your wallet to leave a review. It is signed by your wallet, so every review comes from a real account.
          </T>
          <Quiet label="Open your wallet" onPress={() => router.push("/" as never)} />
        </View>
      ) : mine ? null : (
        <Quiet icon="pen" label="Write a review" onPress={write} style={{ marginTop: 18 }} />
      )}
      {error && !sheet.open ? (
        <View style={{ marginTop: 14 }}>
          <Wrong>{error}</Wrong>
        </View>
      ) : null}

      {reviews.length ? (
        <View style={{ marginTop: 22 }}>
          {(mine ? [mine, ...reviews.filter((r) => r !== mine)] : reviews).map((r) => (
            <Review key={r.owner} review={r} own={r === mine} busy={busy} onChange={write} onRemove={() => void run("remove")} />
          ))}
        </View>
      ) : null}

      <Sheet
        open={sheet.open}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
        held={busy !== null}
        tone={tone}
        title={sheet.change ? "Change your review" : "Your review"}
        top={
          <View style={{ paddingTop: 8, paddingBottom: 4 }}>
            <Sentence>{`How was ${name}?`}</Sentence>
            <PickStars value={rating} onChange={setRating} />
          </View>
        }
        foot={
          <>
            {error ? <Wrong>{error}</Wrong> : null}
            <Main label={sheet.change ? "Save review" : "Post review"} onPress={() => void run("post")} busy={busy === "post"} disabled={!rating} />
          </>
        }
      >
        <Field multiline value={text} onChangeText={setText} maxLength={apps.REVIEW_MAX_TEXT} placeholder="What was it like to use? (optional)" accessibilityLabel="Your review" style={{ minHeight: 120 }} />
        <View style={{ marginTop: 10, flexDirection: "row", justifyContent: "space-between", gap: 16 }}>
          <T size={14.5} color="soft" lh={1.35} style={{ flex: 1 }}>
            Your passkey signs the review. It is public, with your wallet address.
          </T>
          <T size={14.5} color="soft">
            {text.length}/{apps.REVIEW_MAX_TEXT}
          </T>
        </View>
      </Sheet>
    </View>
  );
}
