import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, PanResponder, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ems, sizeIn } from "@umbra/ui/big-type";
import { FEATURED, KIND, lineOf, pageTint } from "@umbra/ui/app-looks";
import { heldBy, shortName, type App } from "@/lib/apps";
import { touch } from "@/lib/touch";
import { AppIcon, EVENLY } from "./app-icon";
import { Big, Bone, OnTone, Rings, Round, SIDE, StepIn, T, Tap, WIDEST, useGround, useRoom, useShort } from "./kit";

/** How long each app is shown. */
const STAY_MS = 6_000;
/** The largest a name is set, of the screen's width: a short one stays near the others. */
const BIGGEST = 0.38;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const COLUMN = { width: "100%", maxWidth: WIDEST, alignSelf: "center", paddingHorizontal: SIDE } as const;
const mod = (n: number, by: number) => ((n % by) + by) % by;

/** An app shown large, with the name, the line and the colour it has there. */
type Shown = { app: App; name: string; line: string; tint: string };
/** The ones picked by hand (app-looks); if none of them is listed any more, the biggest. */
const pick = (list: App[]): Shown[] => {
  const picked = FEATURED.flatMap(({ id, name, line, tint }) => list.filter((a) => a.id === id).map((app) => ({ app, name, line, tint })));
  return picked.length ? picked : list.slice(0, 6).map((app) => ({ app, name: shortName(app), line: lineOf(app), tint: pageTint(app) }));
};

/**
 * What turns the front page's apps, one after the other and round again. The
 * page holds it, because the strip behind the phone's clock takes the same
 * colour at the same moment.
 */
export function useTurn(list: App[] | undefined, run: boolean) {
  const shown = useMemo(() => pick(list ?? []), [list]);
  const n = shown.length;
  /** Counted in apps: 2.5 is halfway from the third to the fourth. It only counts on, and each app knows its own place in the round. */
  const at = useRef(new Animated.Value(0)).current;
  const to = useRef(0);
  const [now, setNow] = useState(0);
  const [held, setHeld] = useState(false);
  const [still, setStill] = useState(false);
  useEffect(() => void AccessibilityInfo.isReduceMotionEnabled().then((less) => less && setStill(true)), []);

  const go = useCallback(
    (place: number, ms = 900) => {
      to.current = place;
      setNow(mod(place, Math.max(1, n)));
      Animated.timing(at, { toValue: place, duration: ms, easing: EASE, useNativeDriver: true }).start();
    },
    [at, n],
  );
  useEffect(() => {
    if (!run || held || still || n < 2) return;
    const timer = setTimeout(() => go(to.current + 1), STAY_MS);
    return () => clearTimeout(timer);
  }, [run, held, still, n, now, go]);

  const paint = useMemo(() => {
    const tints = n ? shown.map((s) => s.tint) : [FEATURED[0]!.tint];
    return Animated.modulo(at, tints.length).interpolate({ inputRange: [...tints.keys(), tints.length], outputRange: [...tints, tints[0]!] });
  }, [at, n, shown]);

  return { shown, at, to, now, still, setStill, setHeld, go, paint };
}

/** One app: its icon, and its name as wide as the screen. It comes in from the side the finger pulls from, the icon a little ahead of the name. */
const Card = memo(function Card({ it, i, n, at, icon, tall }: { it: Shown; i: number; n: number; at: Animated.Value; icon: number; tall: number }) {
  const { width } = useWindowDimensions();
  const room = useRoom();
  const { slide, ahead, size } = useMemo(() => {
    const here = Animated.modulo(Animated.add(at, n / 2 - i), n);
    const from = (before: number, mid: number, past: number) => here.interpolate({ inputRange: [n / 2 - 1, n / 2, n / 2 + 1], outputRange: [before, mid, past], extrapolate: "clamp" });
    return { slide: from(width, 0, -width), ahead: from(width * 1.35, 0, -width * 1.35), size: from(0.72, 1, 0.72) };
  }, [at, i, n, width]);
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center" }}>
      <Animated.View style={{ transform: [{ translateX: ahead }, { scale: size }] }}>
        <AppIcon app={it.app} size={icon} lifted />
      </Animated.View>
      <Animated.View style={{ height: tall, justifyContent: "center", marginTop: 8, transform: [{ translateX: slide }] }}>
        <Big text={it.name} max={room * BIGGEST} />
      </Animated.View>
    </View>
  );
});

/** One of the row of small icons: which app is being shown, and the way to any of them. */
function Pick({ it, on, onPress }: { it: Shown; on: boolean; onPress: () => void }) {
  const { ink } = useGround();
  const at = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(at, { toValue: on ? 1 : 0, speed: 16, bounciness: 8, useNativeDriver: true }).start();
  }, [at, on]);
  return (
    <Tap feel="choose" scale={0.88} accessibilityLabel={`Show ${it.name}`} accessibilityState={{ selected: on }} onPress={onPress} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }}>
        <AppIcon app={it.app} size={36} />
        <Animated.View style={{ position: "absolute", top: -3.5, left: -3.5, right: -3.5, bottom: -3.5, borderRadius: 13.5, borderWidth: 2.5, borderColor: ink, opacity: at }} />
      </Animated.View>
    </Tap>
  );
}

function Look({ name, onPress }: { name: string; onPress: () => void }) {
  const g = useGround();
  return (
    <Tap accessibilityLabel={`Take a look at ${name}`} scale={0.94} onPress={onPress} style={{ height: 50, borderRadius: 25, paddingHorizontal: 20, justifyContent: "center", backgroundColor: g.ink }}>
      <T w="black" size={15.5} color="onInk" maxFontSizeMultiplier={1.1}>
        Take a look
      </T>
    </Tap>
  );
}

/**
 * The front of the Apps page: six apps, one at a time, each filling the top of
 * the screen with its own colour. They turn by themselves, or under a finger.
 */
export function AppHero({ turn, count, onOpen, onSearch }: { turn: ReturnType<typeof useTurn>; count: number | null; onOpen: (app: App) => void; onSearch: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const room = useRoom();
  const short = useShort();
  const { shown, at, to, now, still, setStill, setHeld, go, paint } = turn;
  const n = shown.length;
  const icon = Math.round(Math.min(208, height * (short ? 0.18 : 0.225), width * 0.56));
  const tall = useMemo(() => Math.ceil(Math.max(...FEATURED.map((f) => sizeIn(ems(f.name), room, room * BIGGEST))) * 1.1), [room]);

  const from = useRef(0);
  const pull = useMemo(() => {
    const done = (dx: number, vx: number) => {
      setHeld(false);
      const on = Math.abs(dx) > width * 0.2 || Math.abs(vx) > 0.35 ? -Math.sign(dx) : 0;
      if (on) touch.choose();
      go(to.current + on, 480);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => n > 1 && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        setHeld(true);
        from.current = to.current;
        // Caught on its way to the next one, it stays under the finger where it is.
        at.stopAnimation((v) => {
          from.current = v;
        });
      },
      onPanResponderMove: (_, g) => at.setValue(from.current - g.dx / width),
      onPanResponderRelease: (_, g) => done(g.dx, g.vx),
      onPanResponderTerminate: () => done(0, 0),
    });
  }, [at, go, n, setHeld, to, width]);

  const it = shown[now % Math.max(1, n)];
  return (
    <OnTone tone={it?.tint ?? FEATURED[0]!.tint}>
      <Animated.View style={{ backgroundColor: paint, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden", paddingTop: insets.top + 8, paddingBottom: 14 }}>
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: insets.top + 8 + 44 + 10, height: icon }}>
          <Rings x={50} y={50} />
        </View>
        <View style={{ ...COLUMN, height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View accessible accessibilityRole="header" accessibilityLabel={count ? `Apps, ${count} of them` : "Apps"} style={{ flexDirection: "row" }}>
            <T w="black" size={30} track={-0.035}>
              Apps
            </T>
            {count ? (
              <T w="bold" size={14} lh={1.1} style={{ marginLeft: 5 }}>
                {count}
              </T>
            ) : null}
          </View>
          <Round icon="search" label="Search apps" onPress={onSearch} />
        </View>
        {it ? (
          <>
            <View {...pull.panHandlers} style={{ marginTop: 10 }}>
              <Tap accessibilityLabel={`${it.name}. ${it.line}`} onPress={() => onOpen(it.app)} style={{ height: icon + 8 + tall }}>
                {shown.map((s, i) => (
                  <Card key={s.app.id} it={s} i={i} n={n} at={at} icon={icon} tall={tall} />
                ))}
              </Tap>
            </View>
            <View style={COLUMN}>
              <View style={{ marginTop: 6, minHeight: 66, flexDirection: "row", alignItems: "center", gap: 14 }}>
                <View style={{ flex: 1 }}>
                  <StepIn id={it.name}>
                    <T {...EVENLY} w="bold" size={17.5} lh={1.18} track={-0.015}>
                      {it.line}
                    </T>
                    <T size={14.5} style={{ marginTop: 3 }}>
                      {[KIND[it.app.category].name, heldBy(it.app)].filter(Boolean).join(" · ")}
                    </T>
                  </StepIn>
                </View>
                <Look name={it.name} onPress={() => onOpen(it.app)} />
              </View>
              <View style={{ marginTop: 10, marginHorizontal: -4, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                {shown.map((s, i) => (
                  // The nearer way round, so the last one is a step from the first.
                  <Pick key={s.app.id} it={s} on={i === now} onPress={() => go(to.current + mod(i - now + n / 2, n) - n / 2, 700)} />
                ))}
                {n > 1 ? <Round icon={still ? "play" : "pause"} label={still ? "Turn by itself" : "Stop turning"} onPress={() => setStill(!still)} /> : null}
              </View>
            </View>
          </>
        ) : (
          <View accessibilityLabel="Loading" style={{ ...COLUMN, marginTop: 10, alignItems: "center" }}>
            <Bone width={icon} height={icon} radius={Math.round(icon * 0.28)} />
            <Bone width="82%" height={Math.round(tall * 0.62)} radius={26} style={{ marginTop: 8 + Math.round(tall * 0.19), marginBottom: Math.round(tall * 0.19) }} />
            <View style={{ alignSelf: "stretch", marginTop: 6, height: 66, justifyContent: "center", gap: 10 }}>
              <Bone width="58%" height={16} />
              <Bone width="36%" height={13} />
            </View>
            <View style={{ alignSelf: "stretch", marginTop: 10, height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <Bone key={i} width={36} height={36} radius={10} />
              ))}
            </View>
          </View>
        )}
      </Animated.View>
    </OnTone>
  );
}
