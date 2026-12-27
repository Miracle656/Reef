import { useCallback, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { Redirect, useFocusEffect, useNavigation, useRouter } from "expo-router";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type { Profile } from "@umbra/core";
import { useAuth } from "@/lib/auth";
import { FEED } from "@/lib/config";
import { useFeedReady } from "@/lib/gasless";
import { useUnreadNotifications } from "@/lib/notifications";
import { useProfile } from "@/lib/people";
import { trpc } from "@/lib/trpc";
import { FeedPreviewNote } from "@/components/feed-ready";
import { Big, Bone, Glyph, Main, OnTone, Round, T, Tabs, Wrong, paintOf, useBack, useGround, useRoom } from "@/components/kit";
import { Nothing, PostsComing } from "@/components/nothing";
import { PersonRow, useNewPeople } from "@/components/people";
import { FeedState, PostList, WriteHere, type PostListRef, type Row } from "@/components/post-list";
import { ToWelcome } from "@/components/to-welcome";
import { toast } from "@/components/toaster";

/** The feed, in the wallet build: the tab beside the wallet, signed by the same passkey (repo CLAUDE.md D-18). */
export default function Feed() {
  const { address } = useAuth();
  if (!FEED) return <Redirect href="/" />;
  if (!address) return <ToWelcome />;
  return <Home key={address} me={address} />;
}

type Side = "all" | "following";
/** How many the feed's server sends at a time. */
const PAGE = 30;
/** How often it is asked for what is new, while somebody is looking at it. */
const AGAIN_MS = 20_000;
/** Who to follow comes after this many posts. */
const BEFORE_PEOPLE = 3;

function Home({ me }: { me: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const front = useFront();
  const mine = useProfile(me);
  const canPost = useFeedReady().data?.canPost !== false;
  const people = useNewPeople(3);
  const list = useRef<PostListRef>(null);
  const [side, setSide] = useState<Side>("all");
  const [pulled, setPulled] = useState(false);
  // One of the nav bar's places: from here the phone's back button leads Home.
  useBack(router.canGoBack() ? undefined : () => router.replace("/" as never));

  // Somebody without a profile follows nobody, so they are shown everyone's posts.
  const nobody = mine.data === null;
  const scope = nobody ? "all" : side;
  const key = ["feed", scope, me];
  const feed = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => trpc.feed.query({ address: me, scope, limit: PAGE, ...(pageParam ? { beforeMs: pageParam } : {}) }),
    initialPageParam: 0,
    getNextPageParam: (page) => (page.length === PAGE ? page[page.length - 1]!.createdAtMs : undefined),
    // Every page that is open would be asked for again, so somebody far down asks by pulling the list down.
    refetchInterval: ({ state }) => (front && (state.data?.pages.length ?? 1) < 2 ? AGAIN_MS : false),
  });
  const { data } = feed;
  // Two pages can both hold a post when one is written in between.
  const posts = useMemo(() => [...new Map((data?.pages.flat() ?? []).map((p) => [p.id, p])).values()], [data]);
  const who = people.map((p) => p.id).join();
  /** the post they stand under: they stay with it when something is posted above it */
  const over = useRef<{ scope: Side; id?: string }>({ scope });
  const rows = useMemo((): Row[] => {
    if (!data || !who) return posts;
    const at = over.current.scope === scope ? posts.findIndex((p) => p.id === over.current.id) + 1 : 0;
    const place = at || Math.min(BEFORE_PEOPLE, posts.length);
    over.current = { scope, id: posts[place - 1]?.id };
    return [...posts.slice(0, place), { id: "people", draw: <NewHere people={people} /> }, ...posts.slice(place)];
  }, [posts, data, who, scope]);

  const refresh = async () => {
    setPulled(true);
    // From the top again: older posts are asked for once somebody gets down to them.
    over.current = { scope };
    qc.setQueryData<typeof data>(key, (was) => was && { pages: was.pages.slice(0, 1), pageParams: was.pageParams.slice(0, 1) });
    for (const about of ["feed-health", "post-actions", "notifications", "suggested-profiles", "following", "profile-by-addr"]) void qc.invalidateQueries({ queryKey: [about] });
    const { isError } = await feed.refetch();
    setPulled(false);
    // What was there stays.
    if (isError && data) toast("The feed can't be loaded right now. Try again in a moment.");
  };
  const choose = (to: Side) => {
    setSide(to);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const steer = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ flex: 1 }}>
        {nobody ? (
          <T w="bold" size={17}>
            Everyone&apos;s posts
          </T>
        ) : (
          <Tabs<Side>
            label="Whose posts"
            value={side}
            onChange={choose}
            options={[
              { value: "all", show: "Everyone" },
              { value: "following", show: "Following" },
            ]}
          />
        )}
      </View>
      <Round icon="search" size={52} label="Search" onPress={() => router.push("/search" as never)} />
      <Bell />
    </View>
  );

  return (
    <PostList
      ref={list}
      tone="feed"
      rows={rows}
      bar={steer}
      refreshing={pulled}
      onRefresh={() => void refresh()}
      onEnd={() => {
        if (feed.hasNextPage && !feed.isFetchingNextPage && !feed.isFetchNextPageError) void feed.fetchNextPage();
      }}
      top={
        <>
          {steer}
          <View accessible accessibilityRole="header" accessibilityLabel="The feed" style={{ marginTop: 22 }}>
            <Big text="The feed" max={220} />
          </View>
          <FeedPreviewNote style={{ marginTop: 10 }} />
        </>
      }
      head={
        <>
          <FeedState />
          {mine.isPending ? <Bone width="100%" height={84} radius={28} /> : !canPost ? null : nobody ? <Join /> : <WriteHere me={me} empty="Say something" />}
          {!data ? (
            feed.isError ? (
              <Nothing title="The feed can't be loaded right now." action={<Main label="Try again" busy={feed.isFetching} onPress={() => void feed.refetch()} />} />
            ) : (
              <PostsComing rows={3} />
            )
          ) : posts.length > 0 ? null : scope === "following" ? (
            <Nothing title="Your feed is quiet." action={<Main label="Find people" icon="search" onPress={() => router.push("/search" as never)} />}>
              Follow people to fill it up.
            </Nothing>
          ) : (
            <Nothing title="Nothing on the reef yet." action={canPost && !nobody ? <Main label="Say something" onPress={() => router.push("/compose" as never)} /> : undefined}>
              {canPost ? "Be the first to post." : undefined}
            </Nothing>
          )}
        </>
      }
      foot={
        feed.isFetchNextPageError ? (
          <View style={{ gap: 12, paddingTop: 4 }}>
            <Wrong>Older posts can&apos;t be loaded right now. Check your connection and try again.</Wrong>
            <Main label="Try again" busy={feed.isFetchingNextPage} onPress={() => void feed.fetchNextPage()} />
          </View>
        ) : feed.hasNextPage ? (
          <PostsComing rows={1} />
        ) : null
      }
    />
  );
}

/** Whether this screen is the one being looked at. The ones underneath are still there, and have nothing to ask for. */
function useFront(): boolean {
  const navigation = useNavigation();
  const [front, setFront] = useState(() => navigation.isFocused());
  useFocusEffect(
    useCallback(() => {
      setFront(true);
      return () => setFront(false);
    }, []),
  );
  return front;
}

/** What people did about you, and how much of it is new. */
function Bell() {
  const g = useGround();
  const router = useRouter();
  const unread = useUnreadNotifications();
  return (
    <Round size={52} label={unread ? `Notifications, ${unread} new` : "Notifications"} onPress={() => router.push("/notifications" as never)}>
      <Glyph name="bell" size={24} width={2.6} />
      {unread ? (
        <View style={{ position: "absolute", right: -2, top: -2, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", backgroundColor: g.ink }}>
          <T w="black" size={12} lh={1.2} color="onInk" maxFontSizeMultiplier={1}>
            {unread > 9 ? "9+" : unread}
          </T>
        </View>
      ) : null}
    </Round>
  );
}

/** Somebody with a wallet and no name here yet. They can read; to do more, they pick one. */
function Join() {
  const router = useRouter();
  const size = Math.max(38, Math.min(60, useRoom(-32) * 0.115));
  return (
    <OnTone tone="shop">
      <View style={{ borderRadius: 28, overflow: "hidden", padding: 20, paddingBottom: 22, backgroundColor: paintOf("shop") }}>
        <T w="black" size={size} lh={0.94} track={-0.03} accessibilityRole="header">
          Pick a name to join in
        </T>
        <T size={17} lh={1.35} style={{ marginTop: 12 }}>
          Claim a handle and set up your profile to post and follow. It costs nothing.
        </T>
        <Main label="Set up profile" onPress={() => router.push("/onboarding" as never)} style={{ marginTop: 20 }} />
      </View>
    </OnTone>
  );
}

/** Who to follow, among the posts. */
const NewHere = ({ people }: { people: readonly Profile[] }) => (
  <View style={{ paddingVertical: 14, gap: 8 }}>
    <T w="black" size={22} track={-0.025} accessibilityRole="header" style={{ marginBottom: 4 }}>
      Who to follow
    </T>
    {people.map((p) => (
      <PersonRow key={p.id} person={p} />
    ))}
  </View>
);
