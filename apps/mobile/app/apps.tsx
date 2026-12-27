import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, FlatList, Keyboard, Linking, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apps } from "@umbra/core";
import { KIND, tileTint } from "@umbra/ui/app-looks";
import { ems, sizeIn } from "@umbra/ui/big-type";
import { OUR_SITE, findApps, noteVisit, shortName, useAppRatings, useDirectory, useMiniApp, useVisited, type App, type Ratings } from "@/lib/apps";
import { typedAddress } from "@/lib/dapp-browser";
import { AppHero, useTurn } from "@/components/app-hero";
import { AppIcon, AppRow, EVENLY } from "@/components/app-icon";
import { BigField } from "@/components/big-field";
import { Big, Bone, Clock, Glyph, Job, Main, OnTone, Pill, Quiet, Rings, Round, SIDE, Sentence, StepIn, T, Tap, WIDEST, useBack, useGround, useKeyboard, useLeave, useRoom, useShort } from "@/components/kit";
import { Nothing } from "@/components/nothing";
import { NAV_SPACE, WalletNav } from "@/components/wallet-nav";

const GUIDE = "https://github.com/Miracle656/Reef/blob/main/docs/miniapps.md";
const SAMPLE = `https://${OUR_SITE}/miniapp/hello.html`;
const GAP = 10;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const COLUMN = { width: "100%", maxWidth: WIDEST, alignSelf: "center", paddingHorizontal: SIDE } as const;

/** For someone who hasn't opened anything yet: a thing to do, and one app that does it. */
const START = [
  { id: "llama:bluefin-spot", doing: "Swap", name: "Bluefin" },
  { id: "llama:springsui", doing: "Stake", name: "SpringSui" },
  { id: "llama:navi-lending", doing: "Borrow", name: "NAVI" },
  { id: "llama:portal", doing: "Move", name: "Portal" },
];

type Kind = apps.AppCategory | "All" | "Top rated";
type Place = "search" | Kind;
const ALL = { name: "All apps", line: "Everything on Sui we know of", tint: "#b9d4ff" };
const TOP = { name: "Top rated", line: "By people who signed their review", tint: "#ffd166" };
const lookOf = (kind: Kind) => (kind === "All" ? ALL : kind === "Top rated" ? TOP : KIND[kind]);
const isPlace = (v: unknown): v is Place => ["search", "All", "Top rated", ...apps.APP_CATEGORIES].includes(v as string);
/** How wide each of `n` side by side is. A crumb less, or rounding could push the last one onto a line of its own. */
const share = (room: number, n: number) => (room - GAP * (n - 1)) / n - 0.01;
const many = (n: number) => `${n} ${n === 1 ? "app" : "apps"}`;

/** What was typed, when it reads as a web address: "suilend.fi", but not "1.5", or "swap." on the way to something. */
function addressIn(typed: string): string | null {
  const text = typed.trim().replace(/^http:\/\//i, "https://");
  const address = text.includes(".") ? typedAddress(text) : null;
  return address && (/^https:/i.test(text) || /\.[a-z][a-z0-9-]*[a-z0-9]$/.test(new URL(address).hostname)) ? address : null;
}

/**
 * The front door to other people's apps (repo CLAUDE.md D-20): big, colourful,
 * and quiet about how it works. The phone's version of the web's /apps. A kind
 * of app and the search lie over the front page, which stays where it was.
 * `see` opens straight on one of them.
 */
export default function Apps() {
  const { see } = useLocalSearchParams<{ see?: string }>();
  const router = useRouter();
  const leave = useLeave();
  const page = useGround();
  const typing = useKeyboard();
  const directory = useDirectory();
  const ratings = useAppRatings();
  const [over, setOver] = useState<Place[]>(() => (isPlace(see) ? [see] : []));
  const opened = useRef(over.length);
  const top = over.at(-1);

  const [front, setFront] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFront(true);
      return () => setFront(false);
    }, []),
  );

  const go = useCallback((place: Place) => setOver((was) => [...was, place]), []);
  /** from one kind to the next: one step back leaves them all */
  const turnTo = useCallback((kind: Kind) => setOver((was) => [...was.slice(0, -1), kind]), []);
  const back = () => {
    Keyboard.dismiss();
    if (over.length > opened.current) setOver(over.slice(0, -1));
    else leave();
  };
  useBack(top ? back : undefined);
  const look = useCallback((app: App) => router.push({ pathname: "/app", params: { id: app.id } } as never), [router]);
  const open = useCallback(
    (url: string, id: string) => {
      noteVisit(id);
      router.push({ pathname: "/browser", params: { url, app: id } } as never);
    },
    [router],
  );
  const again = () => void directory.refetch();

  const list = directory.data?.length ? directory.data : undefined;
  const failed = !list && !directory.isPending && !directory.isFetching;
  const trying = !list && directory.isFetching && directory.errorUpdateCount > 0;
  const unread = failed || trying;
  return (
    <View style={{ flex: 1, backgroundColor: page.paint }}>
      <Clock />
      <View style={{ flex: 1 }} accessibilityElementsHidden={Boolean(top)} importantForAccessibility={top ? "no-hide-descendants" : "auto"}>
        {unread ? <Unread trying={trying} onRetry={again} onAddress={() => go("search")} /> : <Home list={list} run={front && !top} onLook={look} onOpen={open} onGo={go} />}
      </View>
      {over.map((place, i) => (
        <Over key={i} covered={i < over.length - 1}>
          {place === "search" ? (
            <Search list={list} unread={unread} trying={trying} ratings={ratings} onRetry={again} onBack={back} onLook={look} onOpen={open} />
          ) : (
            <Kinds kind={place} list={list} unread={unread} trying={trying} ratings={ratings} onRetry={again} onBack={back} onKind={turnTo} onSearch={() => go("search")} onLook={look} />
          )}
        </Over>
      ))}
      {typing || (unread && !top) ? null : <WalletNav />}
    </View>
  );
}

/** What scrolls never runs under the clock: that strip takes the page's colour as soon as something would. At the top it is clear, and the colour's rings run on behind the clock. */
function useUnderClock(onAway?: (y: number) => void) {
  const y = useRef(new Animated.Value(0)).current;
  const away = useRef(onAway);
  away.current = onAway;
  return useMemo(
    () => ({
      onScroll: Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true, listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => away.current?.(e.nativeEvent.contentOffset.y) }),
      opacity: y.interpolate({ inputRange: [0, 14], outputRange: [0, 1], extrapolate: "clamp" }),
    }),
    [y],
  );
}

/** Comes in over the front page. */
function Over({ covered, children }: { covered: boolean; children: ReactNode }) {
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(at, { toValue: 1, duration: 340, easing: EASE, useNativeDriver: true }).start();
  }, [at]);
  return (
    <Animated.View accessibilityElementsHidden={covered} importantForAccessibility={covered ? "no-hide-descendants" : "auto"} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [44, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

/** The list can't be read, and there is none from before. A site still opens by its address. */
const Unread = ({ trying, onRetry, onAddress }: { trying: boolean; onRetry: () => void; onAddress: () => void }) => (
  <Job
    tone={ALL.tint}
    title="Apps"
    quiet
    nav={<WalletNav />}
    top={
      <View style={{ flexGrow: 1, justifyContent: "space-between", paddingBottom: 8 }}>
        <T w="black" size={30} track={-0.035} style={{ marginTop: -14 }}>
          Apps
        </T>
        <View>
          <Sentence>The list of apps can&apos;t be read right now.</Sentence>
          <T size={17} lh={1.35} style={{ marginTop: 14 }}>
            Any site still opens by its address, with your wallet ready to connect.
          </T>
          <View style={{ marginTop: 26, gap: 10 }}>
            <Main label="Try again" busy={trying} onPress={onRetry} />
            <Quiet label="Type an address" onPress={onAddress} />
          </View>
        </View>
      </View>
    }
  />
);

// ---- the front page ------------------------------------------------------------------

const Title = ({ children, aside }: { children: string; aside?: string }) => (
  <View style={{ marginBottom: 16, flexDirection: "row", alignItems: "baseline", gap: 14 }}>
    <T w="black" size={28} track={-0.035} accessibilityRole="header">
      {children}
    </T>
    {aside ? (
      <T size={14} color="soft" lh={1.25} style={{ flex: 1, textAlign: "right" }}>
        {aside}
      </T>
    ) : null}
  </View>
);

const Home = memo(function Home({ list, run, onLook, onOpen, onGo }: { list: App[] | undefined; run: boolean; onLook: (app: App) => void; onOpen: (url: string, id: string) => void; onGo: (place: Place) => void }) {
  const insets = useSafeAreaInsets();
  // Scrolled out of sight, the front stops turning.
  const [away, setAway] = useState(false);
  const turn = useTurn(list, run && !away);
  const strip = useUnderClock((y) => setAway(y > 380));
  return (
    <>
      <Animated.ScrollView showsVerticalScrollIndicator={false} overScrollMode="never" scrollEventThrottle={32} onScroll={strip.onScroll} contentContainerStyle={{ paddingBottom: insets.bottom + NAV_SPACE + 14 }}>
        {/* pulled down past its top, it is still the colour */}
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: -900, height: 940, backgroundColor: turn.paint }} />
        <AppHero turn={turn} count={list?.length ?? null} onOpen={onLook} onSearch={() => onGo("search")} />
        <View style={{ ...COLUMN, paddingTop: 28, gap: 42 }}>
          <Yours list={list} onLook={onLook} onOpen={onOpen} />
          <What list={list} onGo={onGo} />
          <Biggest list={list} onLook={onLook} onAll={() => onGo("All")} />
          <Builders onSample={() => onOpen(SAMPLE, "")} />
        </View>
      </Animated.ScrollView>
      <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, backgroundColor: turn.paint, opacity: strip.opacity }} />
    </>
  );
});

/** An app as a phone's own home screen has it. */
function Cell({ app, first, second, width, onPress }: { app: { name: string; iconUrl: string | null }; first: string; second: string; width: number; onPress: () => void }) {
  return (
    <Tap scale={0.92} accessibilityLabel={`${first}, ${second}`} onPress={onPress} style={{ width, alignItems: "center" }}>
      <AppIcon app={app} size={Math.min(68, width - 8)} />
      <T w="bold" size={14.5} lh={1.2} center numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ marginTop: 9, alignSelf: "stretch" }}>
        {first}
      </T>
      <T size={13.5} lh={1.25} color="soft" center numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ alignSelf: "stretch" }}>
        {second}
      </T>
    </Tap>
  );
}

/** A site that was opened by its address: the name in its own small file, if it has one. */
function SiteCell({ id, width, onOpen }: { id: string; width: number; onOpen: (url: string, id: string) => void }) {
  const mini = useMiniApp(id).data;
  const host = id.slice(4);
  return <Cell app={{ name: mini?.name ?? host, iconUrl: mini?.iconUrl ?? null }} first={mini?.name ?? host.replace(/^www\./, "")} second={mini ? host.replace(/^www\./, "") : "Site"} width={width} onPress={() => onOpen(mini?.homeUrl ?? `https://${host}/`, id)} />;
}

/** What was opened before, straight back into it; until then, four things to try. */
function Yours({ list, onLook, onOpen }: { list: App[] | undefined; onLook: (app: App) => void; onOpen: (url: string, id: string) => void }) {
  const room = useRoom();
  const visited = useVisited();
  const width = share(room, 4);
  if (!list) {
    return (
      <View accessibilityLabel="Loading" style={{ flexDirection: "row", gap: GAP }}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={{ width, alignItems: "center", gap: 9 }}>
            <Bone width={Math.min(68, width - 8)} height={Math.min(68, width - 8)} radius={19} />
            <Bone width="70%" height={13} />
          </View>
        ))}
      </View>
    );
  }
  const byId = (id: string) => list.find((a) => a.id === id);
  const yours = visited.filter((id) => id.startsWith("web:") || byId(id));
  if (yours.length) {
    return (
      <View>
        <Title>Your apps</Title>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} overScrollMode="never" style={{ marginHorizontal: -SIDE }} contentContainerStyle={{ paddingHorizontal: SIDE, gap: GAP }}>
          {yours.map((id) => {
            const app = byId(id);
            return app ? <Cell key={id} app={app} first={shortName(app)} second={KIND[app.category].name} width={width} onPress={() => onOpen(app.url, id)} /> : <SiteCell key={id} id={id} width={width} onOpen={onOpen} />;
          })}
        </ScrollView>
      </View>
    );
  }
  const start = START.flatMap((s) => (byId(s.id) ? [{ ...s, app: byId(s.id)! }] : []));
  if (!start.length) return null;
  return (
    <View>
      <Title aside="The apps you open will wait here.">Start here</Title>
      <View style={{ flexDirection: "row", gap: GAP }}>
        {start.map((s) => (
          <Cell key={s.id} app={s.app} first={s.doing} second={s.name} width={width} onPress={() => onLook(s.app)} />
        ))}
      </View>
    </View>
  );
}

const PAD = 16;
/** The kinds of app, the fullest first, each on its colour with a few of its own in it. */
function What({ list, onGo }: { list: App[] | undefined; onGo: (kind: Kind) => void }) {
  const room = useRoom();
  const half = share(room, 2);
  const kinds = useMemo(() => {
    const groups = new Map<apps.AppCategory, App[]>();
    for (const a of list ?? []) groups.set(a.category, [...(groups.get(a.category) ?? []), a]);
    return [...groups].sort((a, b) => Number(a[0] === "Other") - Number(b[0] === "Other") || b[1].length - a[1].length);
  }, [list]);
  // All of one size: as large as the longest of them goes in its tile, with its number beside it.
  const size = Math.floor(Math.min(...kinds.map(([kind]) => sizeIn(ems(KIND[kind].name), half - PAD * 2 - 18, 32)), 32));
  return (
    <View>
      <Title>What do you want to do?</Title>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
        {list
          ? kinds.map(([kind, all], i) => {
              // The first takes a line of its own, and so does the last if it would stand alone.
              const wide = i === 0 || (i === kinds.length - 1 && kinds.length % 2 === 0);
              const width = wide ? room : half;
              const shown = wide ? 6 : 3;
              const icon = Math.min(54, Math.floor((width - PAD * 2 - (shown - 1) * 7) / shown));
              const { name, line, tint } = KIND[kind];
              return (
                <OnTone key={kind} tone={tint}>
                  <Tap accessibilityLabel={`${name}. ${line}. ${many(all.length)}`} onPress={() => onGo(kind)} style={{ width, minHeight: 172, borderRadius: 28, padding: PAD, justifyContent: "space-between", backgroundColor: tint }}>
                    <View>
                      <View style={{ flexDirection: "row" }}>
                        <T w="black" size={wide ? 52 : size} lh={1.02} track={-0.03} allowFontScaling={false}>
                          {name}
                        </T>
                        <T w="bold" size={13.5} lh={1.15} allowFontScaling={false} style={{ marginLeft: 4 }}>
                          {all.length}
                        </T>
                      </View>
                      <T {...EVENLY} size={14.5} lh={1.25} style={{ marginTop: wide ? 2 : 5 }}>
                        {line}
                      </T>
                    </View>
                    <View style={{ marginTop: 16, flexDirection: "row", gap: 7 }}>
                      {all.slice(0, shown).map((a) => (
                        <AppIcon key={a.id} app={a} size={icon} />
                      ))}
                    </View>
                  </Tap>
                </OnTone>
              );
            })
          : [0, 1, 2, 3, 4].map((i) => <Bone key={i} width={i ? half : room} height={172} radius={28} />)}
      </View>
    </View>
  );
}

function BigTile({ app, width, large, onLook }: { app: App; width: number; large: boolean; onLook: (app: App) => void }) {
  const pad = large ? 16 : 12;
  const held = apps.formatTvl(app.tvlUsd);
  return (
    <OnTone tone={tileTint(app)}>
      <Tap accessibilityLabel={`${app.name}. ${held} held on Sui`} onPress={() => onLook(app)} style={{ width, minHeight: large ? 196 : 140, borderRadius: large ? 28 : 24, padding: pad, justifyContent: "space-between", backgroundColor: tileTint(app) }}>
        <AppIcon app={app} size={large ? 80 : 46} />
        <View style={{ marginTop: 14 }}>
          <T w="bold" size={large ? 17 : 14} lh={1.2} numberOfLines={1} maxFontSizeMultiplier={1.1}>
            {shortName(app)}
          </T>
          <Big text={held} max={large ? 46 : 24} room={width - pad * 2} />
        </View>
      </Tap>
    </OnTone>
  );
}

function Biggest({ list, onLook, onAll }: { list: App[] | undefined; onLook: (app: App) => void; onAll: () => void }) {
  const room = useRoom();
  if (!list) return null;
  return (
    <View>
      <Title aside="By dollars held on Sui">The biggest</Title>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
        {list.slice(0, 8).map((a, i) => (
          <BigTile key={a.id} app={a} large={i < 2} width={share(room, i < 2 ? 2 : 3)} onLook={onLook} />
        ))}
      </View>
      <Quiet label={`See all ${list.length}, biggest first`} onPress={onAll} style={{ marginTop: GAP, minHeight: 60, borderRadius: 30 }} />
    </View>
  );
}

const Builders = ({ onSample }: { onSample: () => void }) => (
  <View>
    <Title>Put your app here</Title>
    <T size={17} lh={1.35} color="soft" style={{ marginTop: -6 }}>
      A mini app is a web page and one small file that names it. It opens inside ReeF with the wallet ready.
    </T>
    <View style={{ marginTop: 16, flexDirection: "row", gap: GAP }}>
      <Quiet label="Read the guide" onPress={() => void Linking.openURL(GUIDE).catch(() => undefined)} style={{ flex: 1 }} />
      <Quiet label="Try the sample" onPress={onSample} style={{ flex: 1 }} />
    </View>
    <T size={14.5} lh={1.4} color="soft" style={{ marginTop: 28 }}>
      Apps open inside ReeF, and nothing is signed until you approve it. The list and the dollar figures come from DefiLlama. Being listed isn&apos;t an endorsement: ReeF didn&apos;t make these apps and hasn&apos;t checked them.
    </T>
  </View>
);

// ---- the lists -------------------------------------------------------------------------

/** A colour that turns into the next one. */
function useTint(tint: string) {
  const at = useRef(new Animated.Value(0)).current;
  const [turn, setTurn] = useState({ n: 0, from: tint, to: tint });
  if (turn.to !== tint) setTurn({ n: turn.n + 1, from: turn.to, to: tint });
  useEffect(() => {
    Animated.timing(at, { toValue: turn.n, duration: 500, easing: EASE, useNativeDriver: true }).start();
  }, [at, turn.n]);
  return useMemo(() => at.interpolate({ inputRange: [turn.n - 1, turn.n], outputRange: [turn.from, turn.to], extrapolate: "clamp" }), [at, turn]);
}

/** The first few of a list, each a little smaller than the one before, and together as wide as the screen. */
function InStep({ list }: { list: App[] }) {
  const room = useRoom();
  const n = Math.min(6, list.length);
  const less = 0.82;
  const first = Math.min(104, ((room - GAP * (n - 1)) * (1 - less)) / (1 - less ** n));
  return (
    <View style={{ height: 104, flexDirection: "row", alignItems: "flex-end", gap: GAP }}>
      {list.slice(0, n).map((a, i) => (
        <AppIcon key={a.id} app={a} size={Math.floor(first * less ** i)} />
      ))}
    </View>
  );
}

const RowsComing = ({ rows = 7 }: { rows?: number }) => (
  <View accessibilityLabel="Loading" style={{ ...COLUMN, gap: 22, paddingTop: 10 }}>
    {Array.from({ length: rows }, (_, i) => (
      <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Bone width={62} height={62} radius={17} />
        <View style={{ flex: 1, gap: 8 }}>
          <Bone width={i % 2 ? "44%" : "58%"} height={17} />
          <Bone width="92%" height={13} />
          <Bone width="38%" height={13} />
        </View>
      </View>
    ))}
  </View>
);

const CantRead = ({ trying, onRetry }: { trying: boolean; onRetry: () => void }) => (
  <View style={COLUMN}>
    <Nothing title="The list of apps can't be read right now." action={<Main label="Try again" busy={trying} onPress={onRetry} />} />
  </View>
);

/** One kind of app, or all of them, or the best rated: its colour, its name as large as it goes, and the apps. */
function Kinds({ kind, list, unread, trying, ratings, onRetry, onBack, onKind, onSearch, onLook }: { kind: Kind; list: App[] | undefined; unread: boolean; trying: boolean; ratings: Ratings; onRetry: () => void; onBack: () => void; onKind: (kind: Kind) => void; onSearch: () => void; onLook: (app: App) => void }) {
  const insets = useSafeAreaInsets();
  const page = useGround();
  const rows = useRef<FlatList<App>>(null);
  const chips = useRef<ScrollView>(null);
  const look = lookOf(kind);
  const paint = useTint(look.tint);
  const strip = useUnderClock();
  const { shown, others } = useMemo(() => {
    const all = list ?? [];
    const rated = all.filter((a) => ratings.get(a.id)?.count);
    return {
      shown: kind === "All" ? all : kind === "Top rated" ? rated.sort((a, b) => ratings.get(b.id)!.average - ratings.get(a.id)!.average || ratings.get(b.id)!.count - ratings.get(a.id)!.count) : all.filter((a) => a.category === kind),
      others: ["All", ...(rated.length ? ["Top rated"] : []), ...apps.APP_CATEGORIES.filter((c) => all.some((a) => a.category === c))] as Kind[],
    };
  }, [kind, list, ratings]);
  useEffect(() => rows.current?.scrollToOffset({ offset: 0, animated: false }), [kind]);
  const mixed = kind === "All" || kind === "Top rated";
  const draw = useCallback(
    ({ item }: { item: App }) => (
      <View style={COLUMN}>
        <AppRow app={item} rating={ratings.get(item.id)} kind={mixed} onOpen={onLook} />
      </View>
    ),
    [mixed, onLook, ratings],
  );

  return (
    <View style={{ flex: 1, backgroundColor: page.paint }}>
      <Animated.FlatList
        ref={rows}
        data={shown}
        onScroll={strip.onScroll}
        scrollEventThrottle={32}
        keyExtractor={(a) => a.id}
        renderItem={draw}
        initialNumToRender={7}
        windowSize={9}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        contentContainerStyle={{ paddingBottom: insets.bottom + NAV_SPACE + 12 }}
        ListHeaderComponent={
          <OnTone tone={look.tint}>
            <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: -900, height: 940, backgroundColor: paint }} />
            <Animated.View style={{ marginBottom: 12, backgroundColor: paint, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden", paddingTop: insets.top + 8, paddingBottom: 18 }}>
              <Rings />
              <View style={COLUMN}>
                <View style={{ height: 44, flexDirection: "row", justifyContent: "space-between" }}>
                  <Round icon="back" label="Back" onPress={onBack} />
                  <Round icon="search" label="Search apps" onPress={onSearch} />
                </View>
                <StepIn id={kind} style={{ marginTop: 18 }}>
                  {shown.length ? <InStep list={shown} /> : unread ? null : <Bone width="92%" height={104} radius={28} />}
                  <View accessibilityRole="header" style={{ marginTop: 12 }}>
                    <Big text={look.name} max={104} />
                  </View>
                  <View style={{ marginTop: 8, flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 16 }}>
                    <T w="bold" size={16.5} style={{ flex: 1 }}>
                      {look.line}
                    </T>
                    {list ? <T size={15}>{many(shown.length)}</T> : null}
                  </View>
                </StepIn>
              </View>
              {list ? (
                <ScrollView ref={chips} horizontal showsHorizontalScrollIndicator={false} overScrollMode="never" style={{ marginTop: 16, width: "100%", maxWidth: WIDEST, alignSelf: "center" }} contentContainerStyle={{ paddingHorizontal: SIDE, gap: 8 }}>
                  {others.map((k) => (
                    // Opened on a kind further along, the row begins where that one is.
                    <View key={k} onLayout={k === kind ? (e) => chips.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 60), animated: false }) : undefined}>
                      <Pill on={k === kind} label={k === "All" ? "All" : lookOf(k).name} onPress={() => (k === kind ? undefined : onKind(k))} />
                    </View>
                  ))}
                </ScrollView>
              ) : null}
            </Animated.View>
          </OnTone>
        }
        ListEmptyComponent={unread ? <CantRead trying={trying} onRetry={onRetry} /> : list ? null : <RowsComing />}
      />
      <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, backgroundColor: paint, opacity: strip.opacity }} />
    </View>
  );
}

const TRY = ["Swap", "Stake", "Borrow", "Earn"];

/** Finding an app by its name or by what it is for, and the way to any site by its address. */
function Search({ list, unread, trying, ratings, onRetry, onBack, onLook, onOpen }: { list: App[] | undefined; unread: boolean; trying: boolean; ratings: Ratings; onRetry: () => void; onBack: () => void; onLook: (app: App) => void; onOpen: (url: string, id: string) => void }) {
  const insets = useSafeAreaInsets();
  const page = useGround();
  const short = useShort();
  const [typed, setTyped] = useState("");
  const words = typed.trim();
  const found = useMemo(() => findApps(list ?? [], typed), [list, typed]);
  const address = useMemo(() => addressIn(typed), [typed]);
  const openIt = () => address && onOpen(address, `web:${new URL(address).host}`);
  const rows = useRef<FlatList<App>>(null);
  useEffect(() => rows.current?.scrollToOffset({ offset: 0, animated: false }), [typed]);
  useEffect(() => {
    if (!words || !list) return;
    const timer = setTimeout(() => AccessibilityInfo.announceForAccessibility(found.length ? many(found.length) : "Nothing found"), 700);
    return () => clearTimeout(timer);
  }, [words, list, found.length]);
  const draw = useCallback(
    ({ item }: { item: App }) => (
      <View style={COLUMN}>
        <AppRow app={item} rating={ratings.get(item.id)} onOpen={onLook} />
      </View>
    ),
    [onLook, ratings],
  );

  return (
    <View style={{ flex: 1, backgroundColor: page.paint }}>
      <OnTone tone={ALL.tint}>
        <View style={{ backgroundColor: ALL.tint, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden", paddingTop: insets.top + 8, paddingBottom: 18 }}>
          <Rings />
          <View style={COLUMN}>
            <View style={{ height: 44, flexDirection: "row", justifyContent: "space-between" }}>
              <Round icon="back" label="Back" onPress={onBack} />
              {typed ? <Pill label="Clear" onPress={() => setTyped("")} /> : null}
            </View>
            <BigField autoFocus label="Search apps, or type a site's address" empty="Search" value={typed} onValue={setTyped} max={short ? 56 : 84} least={26} autoCapitalize="none" returnKeyType="go" onSubmitEditing={() => void openIt()} />
            {typed ? null : (
              <>
                <T size={16.5} lh={1.3} style={{ marginTop: 14 }}>
                  An app&apos;s name, what you want to do, or any site&apos;s address.
                </T>
                <View style={{ marginTop: 14, flexDirection: "row", gap: 8 }}>
                  {TRY.map((word) => (
                    <Pill key={word} label={word} onPress={() => setTyped(word)} />
                  ))}
                </View>
              </>
            )}
          </View>
        </View>
      </OnTone>
      <FlatList
        ref={rows}
        data={found}
        keyExtractor={(a) => a.id}
        renderItem={draw}
        initialNumToRender={6}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        contentContainerStyle={{ paddingTop: 12, paddingBottom: insets.bottom + NAV_SPACE + 12 }}
        ListHeaderComponent={
          address ? (
            <View style={{ ...COLUMN, paddingBottom: 8 }}>
              <OpenSite address={address} onOpen={openIt} />
            </View>
          ) : !words && list ? (
            <View style={{ ...COLUMN, paddingTop: 6 }}>
              <T w="black" size={24} track={-0.03} accessibilityRole="header">
                The biggest
              </T>
            </View>
          ) : null
        }
        ListEmptyComponent={
          unread ? (
            <CantRead trying={trying} onRetry={onRetry} />
          ) : !list ? (
            <RowsComing rows={5} />
          ) : address ? null : (
            <View style={{ ...COLUMN, paddingTop: 10 }}>
              <Sentence size={32}>{`Nothing called “${words.length > 24 ? `${words.slice(0, 23)}…` : words}”.`}</Sentence>
              <T size={17} color="soft" lh={1.35} style={{ marginTop: 10 }}>
                Try what you want to do, like swap or stake, or type a site&apos;s address.
              </T>
            </View>
          )
        }
      />
    </View>
  );
}

/** Any site opens in ReeF's browser: who it belongs to is for the person to know. */
function OpenSite({ address, onOpen }: { address: string; onOpen: () => void }) {
  const g = useGround();
  return (
    <Tap scale={0.98} accessibilityLabel={`Open ${address}`} onPress={onOpen} style={{ borderRadius: 26, paddingVertical: 18, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: g.ink }}>
      <View style={{ flex: 1 }}>
        <T w="black" size={23} color="onInk" numberOfLines={2}>
          Open {address.replace(/^https:\/\//, "").replace(/\/$/, "")}
        </T>
        <T size={15} lh={1.35} color="onInk" style={{ marginTop: 6 }}>
          Any site opens here, with your wallet ready to connect. Open only ones you trust.
        </T>
      </View>
      <Glyph name="go" size={24} color={g.onInk} />
    </Tap>
  );
}
