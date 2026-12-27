import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { Animated, Easing, FlatList, RefreshControl, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Post } from "@umbra/core";
import { toneOf, type Tone } from "@umbra/ui/tones";
import { FEED } from "@/lib/config";
import { draftFor, useDraft } from "@/lib/drafts";
import { useFeedReady } from "@/lib/gasless";
import { useProfile } from "@/lib/people";
import { setting } from "@/lib/poster";
import { UNWRITTEN } from "./big-field";
import { Face } from "./face";
import { Bone, Clock, Glyph, Notice, OnTone, Rings, Round, SIDE, T, Tap, WIDEST, paintOf, useGround, useLeave, useRoom } from "./kit";
import { PostCard } from "./post-card";
import { NAV_SPACE, WalletNav } from "./wallet-nav";

/** Something else among the posts. */
export type Row = Post | { id: string; draw: ReactNode };
export type PostListRef = FlatList<Row>;

const INK = "#15151a";
/** Past this the top of a list is out of sight. */
const GONE = 140;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const COLUMN = { width: "100%", maxWidth: WIDEST, alignSelf: "center", paddingHorizontal: SIDE } as const;

/**
 * A page of posts: the coloured top the other pages have, and under it a list
 * that only draws what is on the screen or near it, so it scrolls smoothly
 * however far somebody goes. (The kit's `Job` draws all it holds at once.)
 */
export function PostList({
  tone,
  title,
  note,
  top,
  head,
  rows,
  thread = false,
  foot,
  bar,
  refreshing,
  onRefresh,
  onEnd,
  ref,
}: {
  tone: Tone | (string & {});
  /** with the way back beside it; without it `top` says it itself */
  title?: string;
  note?: string;
  top: ReactNode;
  /** between the colour and the posts */
  head?: ReactNode;
  rows: readonly Row[];
  /** what the posts answer is shown above them */
  thread?: boolean;
  foot?: ReactNode;
  /** what the list is steered with: it comes back as soon as somebody scrolls up */
  bar?: ReactNode;
  refreshing: boolean;
  onRefresh: () => void;
  onEnd?: () => void;
  ref?: Ref<PostListRef>;
}) {
  const insets = useSafeAreaInsets();
  const page = useGround();
  const leave = useLeave();
  const paint = paintOf(tone);
  const [away, setAway] = useState(false);
  const [moved, setMoved] = useState(false);
  const scrolled = useRef<Scrolled>(undefined);
  const onScroll = useCallback(({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Pulled past its ends, a list springs back by itself.
    const y = Math.max(0, Math.min(e.contentOffset.y, e.contentSize.height - e.layoutMeasurement.height));
    setAway(y > GONE);
    setMoved(y > 1);
    scrolled.current?.(y, e.contentSize.height);
  }, []);
  const draw = useCallback(({ item }: { item: Row }) => <View style={{ ...COLUMN, paddingBottom: 12 }}>{"draw" in item ? item.draw : <PostCard post={item} thread={thread} />}</View>, [thread]);

  return (
    <View style={{ flex: 1, backgroundColor: page.paint }}>
      <Clock />
      <FlatList<Row>
        ref={ref}
        data={rows}
        keyExtractor={(row) => row.id}
        renderItem={draw}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={7}
        // Somebody reading further down isn't pushed along by what is posted meanwhile.
        maintainVisibleContentPosition={away ? { minIndexForVisible: 0 } : undefined}
        onScroll={onScroll}
        scrollEventThrottle={32}
        onEndReached={onEnd}
        onEndReachedThreshold={1.2}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + (FEED ? NAV_SPACE : 12) + 8 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[INK]} progressBackgroundColor={paint} tintColor={INK} progressViewOffset={insets.top} />}
        ListHeaderComponent={
          <>
            <OnTone tone={tone}>
              {/* pulled down past its top, it is still the colour */}
              <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: -900, height: 940, backgroundColor: paint }} />
              <View style={{ backgroundColor: paint, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden", paddingTop: insets.top + 8, paddingBottom: 20 }}>
                <Rings />
                <View style={COLUMN}>
                  {title ? (
                    <View style={{ minHeight: 44, marginBottom: 18, flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <Round icon="back" label="Back" onPress={leave} />
                      <View style={{ flex: 1 }}>
                        <T w="black" size={24} track={-0.035} numberOfLines={1} accessibilityRole="header">
                          {title}
                        </T>
                        {note ? (
                          <T w="bold" size={13.5} numberOfLines={1} lh={1.2}>
                            {note}
                          </T>
                        ) : null}
                      </View>
                    </View>
                  ) : null}
                  {top}
                </View>
              </View>
            </OnTone>
            <View style={{ ...COLUMN, paddingTop: 22, gap: 12, paddingBottom: head ? 12 : 0 }}>{head}</View>
          </>
        }
        ListFooterComponent={foot ? <View style={COLUMN}>{foot}</View> : null}
      />
      {bar ? (
        <ComesBack paint={paint} scrolled={scrolled}>
          {bar}
        </ComesBack>
      ) : null}
      {/* What scrolls never runs under the clock: that strip stays the colour. At rest there is nothing to hide, and the rings run on to the top. */}
      {moved ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, backgroundColor: paint }} /> : null}
      {FEED ? <WalletNav /> : null}
    </View>
  );
}

/** Hears how far down the list is, and how long it is. */
type Scrolled = ((y: number, tall: number) => void) | undefined;

/** What a list is steered with, over it: it slides down as soon as somebody scrolls up, from however far down they are, and away as they read on. It keeps that to itself, so the list isn't drawn again for it. */
function ComesBack({ paint, scrolled, children }: { paint: string; scrolled: RefObject<Scrolled>; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [on, setOn] = useState(false);
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let was = 0;
    let long = 0;
    scrolled.current = (y, tall) => {
      const changed = tall !== long;
      long = tall;
      if (y > GONE && Math.abs(y - was) < 10) return;
      // Something came into the list, or left it: then it moved by itself, and nobody asked for the bar.
      if (y <= GONE || !changed || y > was) setOn(y > GONE && y < was);
      was = y;
    };
    return () => {
      scrolled.current = undefined;
    };
  }, [scrolled]);
  useEffect(() => {
    Animated.timing(at, { toValue: on ? 1 : 0, duration: 300, easing: EASE, useNativeDriver: true }).start();
  }, [at, on]);
  return (
    <View pointerEvents={on ? "box-none" : "none"} accessibilityElementsHidden={!on} importantForAccessibility={on ? "auto" : "no-hide-descendants"} style={{ position: "absolute", top: insets.top, left: 0, right: 0, height: 130, overflow: "hidden" }}>
      <OnTone tone={paint}>
        <Animated.View style={{ borderBottomLeftRadius: 26, borderBottomRightRadius: 26, paddingVertical: 12, backgroundColor: paint, boxShadow: "0 14px 30px -16px rgba(0,0,0,0.55)", transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [-130, 0] }) }] }}>
          <View style={COLUMN}>{children}</View>
        </Animated.View>
      </OnTone>
    </View>
  );
}

/** What the feed can't do today, if anything. */
export function FeedState() {
  const ready = useFeedReady();
  if (ready.data?.up === false) return <Notice tone="cashout">The feed can&apos;t be reached right now. Pull down to try again.</Notice>;
  if (ready.data?.canPost !== false) return null;
  return (
    <Notice tone="shop">
      <T w="bold" size={15} lh={1.35}>
        Reading only for now.
        <T size={15} lh={1.35}>
          {" Posting, following and new profiles are switched on once the feed is fully set up."}
        </T>
      </T>
    </Notice>
  );
}

/** Where a post, or an answer to one, begins: a poster of one's own that has nothing on it yet. It opens the screen to write on, and keeps what was left unfinished there. */
export function WriteHere({ me, replyTo, empty }: { me: string; replyTo?: string; /** what stands there until something is written */ empty: string }) {
  const router = useRouter();
  const mine = useProfile(me);
  const [draft] = useDraft(draftFor(me, { replyTo }));
  const room = useRoom(32 + 56 * 2);
  const said = draft.text.trim();
  const { type } = useMemo(() => setting(said || empty, room, { tall: 34, most: 15 }), [said, empty, room]);
  if (mine.isPending) return <Bone width="100%" height={84} radius={28} />;
  const waits = draft.pictures.length + (draft.opening ?? 0) > 0;
  return (
    <OnTone tone={toneOf(me)}>
      <Tap accessibilityLabel={said ? `Go on writing: ${said}` : empty} scale={0.98} onPress={() => router.push((replyTo ? `/compose?reply=${replyTo}` : "/compose") as never)} style={{ minHeight: 84, borderRadius: 28, padding: 16, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: toneOf(me) }}>
        <Face address={me} blob={mine.data?.avatarBlobId} />
        <View style={{ flex: 1 }}>
          <T {...type} color={said ? "ink" : UNWRITTEN} numberOfLines={3} textBreakStrategy="simple">
            {said || empty}
          </T>
          {said || waits ? (
            <T w="bold" size={14.5} style={{ marginTop: 4 }}>
              {draft.sending ? "On its way" : waits && !said ? "A picture, not posted yet" : "Not posted yet"}
            </T>
          ) : null}
        </View>
        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: INK }}>
          <Glyph name={replyTo ? "reply" : "pen"} size={21} color={toneOf(me)} />
        </View>
      </Tap>
    </OnTone>
  );
}
