import { useCallback, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { previewOf } from "@umbra/ui/post-text";
import { toneOf } from "@umbra/ui/tones";
import { useAuth } from "@/lib/auth";
import { isNew, markSeen, readSeen } from "@/lib/notif-seen";
import { useNotifications, type Notification } from "@/lib/notifications";
import { nameOf } from "@/lib/people";
import { Face } from "@/components/face";
import { PREVIEW } from "@/components/feed-ready";
import { Big, Bone, Glyph, Job, Main, OnPage, OnTone, Sentence, T, Tap, useGround, type GlyphName } from "@/components/kit";
import { Nothing } from "@/components/nothing";
import { FollowButton } from "@/components/people";
import { timeAgo } from "@/components/quote-card";
import { Rise } from "@/components/rise";
import { Sign } from "@/components/shopfront";
import { SignedOut } from "@/components/signed-out";
import { WalletNav } from "@/components/wallet-nav";

const SIGN = { follow: "follow", like: "drop", repost: "repost", reply: "reply", mention: "at" } as const satisfies Record<Notification["type"], GlyphName>;

function did(n: Notification): string {
  const what = n.targetIsReply ? "reply" : "post";
  return { follow: "followed you", like: `liked your ${what}`, repost: `reposted your ${what}`, reply: `replied to your ${what}`, mention: "mentioned you" }[n.type];
}

/** What people did about you: what is new since you last looked, large and in their colours, then the rest. */
export default function Notifications() {
  const { address } = useAuth();
  if (!address)
    return (
      <SignedOut tone="activity" title="Notifications" words="What’s new" note="The feed is a preview on Sui's test network. It never touches your money.">
        Open your wallet to see who followed you, liked your posts and answered them.
      </SignedOut>
    );
  return <Open key={address} address={address} />;
}

function Open({ address }: { address: string }) {
  const router = useRouter();
  // As it was when the screen was opened: looking at them doesn't move them down while they are being read.
  const [since] = useState(() => readSeen(address));
  const [pulled, setPulled] = useState(false);
  const list = useNotifications();
  // Only what is in front of somebody has been seen, and not what comes in while another screen is over this one.
  useFocusEffect(
    useCallback(() => {
      if (list.data) markSeen(address, list.data);
    }, [address, list.data]),
  );
  const place = {
    tone: "activity",
    title: "Notifications",
    note: PREVIEW,
    nav: <WalletNav />,
    refreshing: pulled,
    onRefresh: () => {
      setPulled(true);
      void list.refetch().finally(() => setPulled(false));
    },
  };

  if (!list.data)
    return list.isError ? (
      <Job {...place} step="stuck" top={<Sentence size={46}>Your notifications can&apos;t be loaded right now</Sentence>}>
        <Main label={list.isFetching ? "Trying…" : "Try again"} busy={list.isFetching} onPress={() => void list.refetch()} />
      </Job>
    ) : (
      <Job {...place} step="loading" top={<Bone width="58%" height={132} radius={34} style={{ marginBottom: 20 }} />}>
        <View accessibilityLabel="Loading" style={{ gap: 8 }}>
          <Bone width={86} height={24} radius={12} style={{ marginBottom: 6 }} />
          {[0, 1, 2, 3, 4].map((i) => (
            <Bone key={i} width="100%" height={82} radius={26} />
          ))}
        </View>
      </Job>
    );

  const fresh = list.data.filter((n) => isNew(n, since));
  const rest = list.data.filter((n) => !isNew(n, since));
  return (
    <Job
      {...place}
      step="list"
      top={
        <>
          {fresh.length > 0 ? <Big text={String(fresh.length)} small=" new" max={300} /> : <Sign text={list.data.length > 0 ? "All caught up" : "Nothing yet"} tall={60} max={150} />}
          <T size={17} lh={1.35} style={{ marginTop: 12 }}>
            Follows, likes, reposts, replies and mentions, as they come.
          </T>
        </>
      }
    >
      <View style={{ gap: 28 }}>
        {list.data.length === 0 ? (
          <Nothing title="No notifications yet." action={<Main label="Say something" onPress={() => router.push("/compose" as never)} />}>
            When someone follows, likes or replies to you, it shows up here.
          </Nothing>
        ) : null}
        {fresh.length > 0 ? (
          <Part title="New">
            {fresh.map((n, i) => (
              <Rise key={of(n)} at={i}>
                <Row n={n} fresh />
              </Rise>
            ))}
          </Part>
        ) : null}
        {rest.length > 0 ? (
          <Part title={fresh.length > 0 ? "Earlier" : "What you've seen"}>
            {rest.map((n, i) => (
              <Rise key={of(n)} at={i}>
                <Row n={n} />
              </Rise>
            ))}
          </Part>
        ) : null}
      </View>
    </Job>
  );
}

const of = (n: Notification) => `${n.type} ${n.actor.address} ${n.postId ?? ""}`;

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={{ gap: 8 }}>
    <T w="black" size={26} track={-0.03} accessibilityRole="header" style={{ marginBottom: 4 }}>
      {title}
    </T>
    {children}
  </View>
);

/** One of them: what is new is on the colour of whoever did it. All of it leads to the post it is about, or to the person. */
function Row({ n, fresh = false }: { n: Notification; fresh?: boolean }) {
  return fresh ? (
    <OnTone tone={toneOf(n.actor.address)}>
      <Told n={n} />
    </OnTone>
  ) : (
    <OnPage>
      <Told n={n} />
    </OnPage>
  );
}

function Told({ n }: { n: Notification }) {
  const g = useGround();
  const router = useRouter();
  const name = nameOf({ displayName: n.actor.displayName ?? "", handle: n.actor.handle ?? "" }, n.actor.address);
  const to = n.postId ? `/p/${n.postId}` : n.actor.handle ? `/u/${n.actor.handle}` : null;
  const words = previewOf(n.preview);
  const ago = timeAgo(n.createdAtMs);
  return (
    <Tap scale={0.985} disabled={!to} accessibilityLabel={`${name} ${did(n)}, ${ago}${words ? `. ${words}` : ""}`} onPress={() => router.push(to as never)} style={{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 26, paddingVertical: 14, paddingLeft: 14, paddingRight: 16, backgroundColor: g.tint ?? g.field }}>
      <View style={{ alignSelf: "flex-start" }}>
        <Face address={n.actor.address} blob={n.actor.avatarBlobId} size={52} />
        <View style={{ position: "absolute", right: -6, bottom: -4, width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: g.ink }}>
          <Glyph name={SIGN[n.type]} size={15} width={2.8} color={g.onInk} />
        </View>
      </View>
      <View style={{ flex: 1 }}>
        <T size={17} lh={1.28}>
          <T w="black" size={17} lh={1.28}>
            {name}
          </T>
          {` ${did(n)}  `}
          <T size={14.5} lh={1.28} color="soft">
            {ago}
          </T>
        </T>
        {words ? (
          <T size={15} lh={1.3} color="soft" numberOfLines={2} style={{ marginTop: 3 }}>
            {words}
          </T>
        ) : null}
      </View>
      {n.type === "follow" && n.actor.handle ? <FollowButton target={n.actor.address} name={name} /> : null}
    </Tap>
  );
}
