import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TONE } from "@umbra/ui/tones";
import { useAuth } from "@/lib/auth";
import { useLessMotion } from "@/lib/less-motion";
import { LANDS, setPhase, useSpot, type Spot } from "@/lib/opening";
import { FAMILY, OnTone, ReefMark, SIDE, T, WIDEST } from "./kit";

/**
 * The opening. It starts as the phone's own launch picture, to the pixel: the
 * mark in the middle of the home blue. As soon as there is a screen behind it,
 * the mark goes to its place there, the walrus's coin on Welcome or the corner
 * of the wallet, and the blue lifts. Nobody waits for it: it holds nothing up,
 * and what is behind it can be used while it leaves.
 */

/** The mark is 122 wide in that picture (assets/brand/splash-mark.png), and drawn 196 wide on a square of 200. */
const MARK = 124.8;
/** Until this has passed, a slow start may still be one; then whatever there is, is shown. */
const LATEST = 3000;
const STEPS = Array.from({ length: 13 }, (_, i) => i / 12);

type Leaving = { to: Spot | null; how: "welcome" | "home" | "screen" };

export function Splash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const { address, refresh } = useAuth();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const spot = useSpot();
  const less = useLessMotion();
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  /** whether a wallet is open on this phone has been read */
  const [known, setKnown] = useState(false);
  const [late, setLate] = useState(false);
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const [turn, go, seen] = useState(() => [new Animated.Value(0), new Animated.Value(0), new Animated.Value(1)] as const)[0];

  // It is drawn: the picture it stands behind can go. That takes the phone a moment, and nothing may move under it until it has.
  const drawn = Boolean(box);
  const [clear, setClear] = useState(false);
  useEffect(() => {
    if (!drawn) return;
    requestAnimationFrame(() => requestAnimationFrame(() => SplashScreen.hide()));
    const timer = setTimeout(() => setClear(true), 150);
    return () => clearTimeout(timer);
  }, [drawn]);

  useEffect(() => {
    void refresh()
      .catch(() => undefined)
      .then(() => setKnown(true));
    const timer = setTimeout(() => setLate(true), LATEST);
    return () => clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (leaving || !box || !clear || !(ready || late) || !(known || late)) return;
    if (path !== "/") setLeaving({ how: "screen", to: null });
    else if (address) setLeaving({ how: "home", to: { x: (box.width - Math.min(box.width, WIDEST)) / 2 + SIDE + 17, y: insets.top + 30, size: 34 } });
    else if (spot) setLeaving({ how: "welcome", to: spot });
    else if (late) setLeaving({ how: "screen", to: null });
  }, [address, box, clear, insets.top, known, late, leaving, path, ready, spot]);

  // Still waiting: it turns by quarters, and stands as it stood after each.
  useEffect(() => {
    if (leaving || less) return;
    const run = Animated.loop(Animated.sequence([Animated.delay(450), Animated.timing(turn, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.cubic), useNativeDriver: true })]));
    run.start();
    return () => run.stop();
  }, [leaving, less, turn]);

  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!leaving) return;
    if (less) {
      setPhase("open");
      Animated.timing(seen, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => done.current());
      return;
    }
    setPhase("opening");
    Animated.timing(turn, { toValue: 1, duration: 260, useNativeDriver: true }).start();
    Animated.timing(go, { toValue: 1, duration: LANDS, easing: Easing.bezier(0.5, 0, 0.15, 1), useNativeDriver: true }).start(() => {
      // Its own mark is there before this one goes.
      setPhase("open");
      requestAnimationFrame(() => requestAnimationFrame(() => done.current()));
    });
  }, [go, leaving, less, seen, turn]);

  const to = leaving?.to;
  // On its way to the corner it stays ahead of the edge of the blue, which would leave it over what is written there.
  const ahead = leaving?.how === "home" ? (p: number) => 1 - (1 - Math.min(1, p / 0.8)) ** 1.7 : (p: number) => p;
  const along = (f: (p: number) => number) => go.interpolate({ inputRange: STEPS, outputRange: STEPS.map((p) => f(ahead(p))) });
  const [dx, dy] = to && box ? [to.x - box.width / 2, to.y - box.height / 2] : [0, 0];
  const hop = leaving?.how === "welcome" ? 64 : 0;
  const lift = -((box?.height ?? 0) + 40);
  const lifted = go.interpolate({ inputRange: [0, 1], outputRange: [0, lift] });

  return (
    <Animated.View pointerEvents={leaving ? "none" : "auto"} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onLayout={({ nativeEvent: { layout } }) => setBox({ width: layout.width, height: layout.height })} style={[StyleSheet.absoluteFill, { zIndex: 999, elevation: 999, opacity: seen }]}>
      <OnTone tone="home">
        {/* Welcome is on this blue itself: it only needs the mark. */}
        {leaving?.how === "welcome" && !less ? null : (
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: TONE.home, borderBottomLeftRadius: leaving ? 34 : 0, borderBottomRightRadius: leaving ? 34 : 0, justifyContent: "flex-end", paddingBottom: Math.max(insets.bottom, 10) + 8, transform: [{ translateY: lifted }] }]}>
            {leaving && ready ? (
              <T size={13} lh={1.2} center>
                from <Text style={{ fontFamily: FAMILY.black }}>Divinity Labs</Text>
              </T>
            ) : null}
          </Animated.View>
        )}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Animated.View
            style={{
              transform: to
                ? [{ translateX: along((p) => dx * p) }, { translateY: along((p) => dy * p - hop * 4 * p * (1 - p)) }, { scale: along((p) => 1 + (to.size / MARK - 1) * p) }, { rotate: go.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }, { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "90deg"] }) }]
                : [{ translateY: lifted }, { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "90deg"] }) }],
            }}
          >
            <ReefMark size={MARK} />
          </Animated.View>
        </View>
      </OnTone>
    </Animated.View>
  );
}
