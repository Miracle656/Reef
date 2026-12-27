import { useLocalSearchParams, useRouter } from "expo-router";
import { toneOf } from "@umbra/ui/tones";
import { useAuth } from "@/lib/auth";
import { useFeedReady } from "@/lib/gasless";
import { useProfile } from "@/lib/people";
import { Composer } from "@/components/composer";
import { PREVIEW } from "@/components/feed-ready";
import { JobStuck, Main, useLeave } from "@/components/kit";
import { usePost } from "@/components/quote-card";
import { SignedOut } from "@/components/signed-out";

/** Write a post, an answer to one (`reply`), or your own words over one (`quote`). */
export default function Compose() {
  const { reply, quote } = useLocalSearchParams<{ reply?: string; quote?: string }>();
  const { address: me } = useAuth();
  if (!me)
    return (
      <SignedOut tone="feed" title="New post" words="Say something" note="The feed is a preview on Sui's test network: posts may be reset. It never touches your money.">
        Open your wallet first. Your wallet is your account on the feed too.
      </SignedOut>
    );
  return <Write key={me} me={me} replyTo={reply} quote={reply ? undefined : quote} />;
}

function Write({ me, replyTo, quote }: { me: string; replyTo?: string; quote?: string }) {
  const router = useRouter();
  const leave = useLeave();
  const mine = useProfile(me);
  const ready = useFeedReady();
  const about = replyTo ?? quote;
  const { post, loading, failed } = usePost(about ?? "");
  const title = replyTo ? "Reply" : quote ? "Quote this post" : "New post";

  // What the link holds goes behind somebody's own words, so it has to be a post that is there.
  if (about !== undefined && !post && !loading && !failed)
    return (
      <JobStuck tone="feed" title={title} note={PREVIEW} body="Whoever wrote it took it down, or the link to it isn't whole." action={<Main label="Back" onPress={leave} />}>
        This post is gone.
      </JobStuck>
    );
  // Only the server's own word closes the feed for writing: one request that got lost must not take away what somebody is writing on.
  if (ready.data?.up && !ready.data.canPost)
    return (
      <JobStuck tone={toneOf(me)} title={title} note={PREVIEW} body="Posting, following and new profiles are switched on once the feed is fully set up." action={<Main label="Back" onPress={leave} />}>
        Reading only for now.
      </JobStuck>
    );
  if (mine.data === null)
    return (
      <JobStuck tone={toneOf(me)} title={title} note={PREVIEW} body="It costs nothing." action={<Main label="Pick a name" onPress={() => router.replace("/onboarding" as never)} />}>
        Pick a name first, so people know who is talking.
      </JobStuck>
    );
  return (
    <Composer
      me={me}
      title={title}
      replyTo={replyTo}
      quote={quote}
      empty={replyTo ? "Post your reply" : quote ? "Add your take" : "Say something"}
      label={replyTo ? "Your reply" : quote ? "Your words about this post" : "Your post"}
      onDone={leave}
    />
  );
}
