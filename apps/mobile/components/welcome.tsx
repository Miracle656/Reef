import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TRACK, ems, glyph, sizeIn } from "@umbra/ui/big-type";
import { TONE } from "@umbra/ui/tones";
import { useLessMotion } from "@/lib/less-motion";
import { LANDS, setSpot, usePhase } from "@/lib/opening";
import { touch } from "@/lib/touch";
import { Clock, FAMILY, Main, Notice, OnTone, Pill, Quiet, SIDE, T, WIDEST, useRoom } from "./kit";
import { PasskeySheet } from "./passkey-sheet";
import { Swell } from "./sea";
import { toast } from "./toaster";
import { WALRUS, Walrus, type Face } from "./walrus";

/**
 * The first thing anybody sees of ReeF: what a dollar here can do, one very
 * large word after the other, the walrus with a coin that turns with them, and
 * the two ways in on the water under him. The app opens into it: its launch
 * picture is this blue, and that picture's mark lands on his coin.
 */

const EASE = Easing.bezier(0.22, 1, 0.36, 1);
/** The home blue, a little deeper. */
const WATER = "#5ea9fb";
const SWELL = 36;
/** How long a word is there for. */
const EACH = 4600;

interface Saying {
  over: string;
  word: string;
  line: string;
  face: Face;
}

const MARK: Face = { tone: "paper", sign: "mark" };

/** The landing page's own words. */
const DOLLARS: readonly Saying[] = [
  { word: "send", line: "To anyone on Sui. The network fee is $0.", face: { tone: "send", sign: "send" } as Face },
  { word: "cash out", line: "As naira, into your own bank account.", face: { tone: "cashout", sign: "₦" } as Face },
  { word: "gift", line: "In a link, to someone with no wallet at all.", face: { tone: "link", sign: "link" } as Face },
  { word: "lend", line: "For a rate that moves. Take them back when you like.", face: { tone: "earn", sign: "%" } as Face },
  { word: "hold", line: "In a wallet that only you can open.", face: MARK },
].map((say) => ({ ...say, over: "Dollars you can" }));

/** The build that signs in with Google has the feed in it, and no dollars. */
const FEED: readonly Saying[] = [{ over: "Say it", word: "on Sui", line: "The feed is a preview, on Sui's test network. No money moves there.", face: MARK }];

/** While the phone's own passkey prompts are open. */
const ASKS = {
  create: { over: "Your phone asks", word: "twice", line: "Once to make your passkey, once to check that it opens your wallet.", face: { tone: "safe", sign: "lock" } },
  open: { over: "Your phone asks", word: "twice", line: "ReeF has no record of your passkey, so it takes two to tell which wallet is yours.", face: { tone: "safe", sign: "lock" } },
} satisfies Record<string, Saying>;

/**
 * A very large word coming up letter by letter, with a line about it. Each has
 * its own values, and goes with them: setting one back while the next is drawn
 * leaves it unseen now and then.
 */
function Spoken({ say, label, size, max, on, still, leaving, onGone }: { say: Saying; label: string; size: number; /** as large as any of them */ max: number; /** not before the opening has let go */ on: boolean; still: boolean; leaving: boolean; onGone: () => void }) {
  const letters = useMemo(() => [...say.word], [say.word]);
  const up = useRef(letters.map(() => new Animated.Value(still ? 1 : 0))).current;
  useEffect(() => {
    if (still) return up.forEach((v) => v.setValue(1));
    if (!on) return;
    const rise = Animated.stagger(28, up.map((v) => Animated.timing(v, { toValue: 1, duration: 480, easing: EASE, useNativeDriver: true })));
    rise.start();
    return () => rise.stop();
  }, [on, still, up]);

  const here = useRef(new Animated.Value(1)).current;
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    if (leaving && still) return gone.current();
    const move = Animated.timing(here, { toValue: leaving ? 0 : 1, duration: 130, easing: Easing.in(Easing.quad), useNativeDriver: true });
    move.start(({ finished }) => finished && leaving && gone.current());
    return () => move.stop();
  }, [here, leaving, still]);

  const line = Math.min(20, Math.max(17, max * 0.13));
  return (
    <Animated.View style={{ opacity: here, transform: [{ translateY: here.interpolate({ inputRange: [0, 1], outputRange: [-size * 0.1, 0] }) }] }}>
      <View accessible accessibilityRole="header" accessibilityLabel={label} style={{ height: Math.round(max * 0.98) }}>
        {/* The foot of its letters is always at the same height, whatever its size. */}
        <View style={{ position: "absolute", left: -size * 0.03, bottom: max * 0.2 - size * 0.3, flexDirection: "row" }}>
          {letters.map((letter, i) =>
            letter === " " ? (
              <View key={i} style={{ width: glyph(" ") * size }} />
            ) : (
              <Animated.View key={i} style={{ opacity: up[i]!.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: "clamp" }), transform: [{ translateY: up[i]!.interpolate({ inputRange: [0, 1], outputRange: [size * 0.42, 0] }) }] }}>
                {/* A letter that leans out of its own width is cut there, unless it has room that takes no place. */}
                <T w="black" size={size} lh={1.3} track={TRACK} allowFontScaling={false} style={{ paddingRight: size * 0.1, marginRight: -size * 0.1 }}>
                  {letter}
                </T>
              </Animated.View>
            ),
          )}
        </View>
      </View>
      {/* Two lines of room whether it takes them or not, so that he stays where he is. */}
      <T w="bold" size={line} lh={1.2} track={-0.015} maxFontSizeMultiplier={1.12} style={{ minHeight: line * 2.4, marginTop: max * 0.04 }}>
        {say.line}
      </T>
    </Animated.View>
  );
}

export function Welcome({
  onGoogle,
  loading,
  configured,
  passkey,
}: {
  onGoogle: () => void;
  loading: boolean;
  configured: boolean;
  /** the wallet build: sign in with a passkey instead of Google */
  passkey?: { create: () => Promise<void>; open: () => Promise<void> };
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const room = useRoom();
  const still = useLessMotion();
  const phase = usePhase();
  const on = phase !== "shut";

  const [asking, setAsking] = useState<keyof typeof ASKS | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [explain, setExplain] = useState(false);
  const enter = (how: keyof typeof ASKS) => {
    if (!passkey || asking) return;
    setWrong(null);
    setAsking(how);
    passkey[how]()
      .then(() => {
        touch.done();
        toast("Your wallet is ready ✓");
      })
      .catch((e) => {
        touch.wrong();
        setWrong(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setAsking(null));
  };

  // ---- what is said, and on the coin
  const says = passkey ? DOLLARS : FEED;
  const [turn, setTurn] = useState(0);
  const want = asking ? ASKS[asking] : says[turn % says.length]!;
  const [shown, setShown] = useState<Saying>(want);
  useEffect(() => {
    if (asking) AccessibilityInfo.announceForAccessibility(`${ASKS[asking].over} ${ASKS[asking].word}. ${ASKS[asking].line}`);
  }, [asking]);

  const [front, setFront] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFront(true);
      return () => setFront(false);
    }, []),
  );
  const next = () => setTurn((n) => n + 1);
  const waits = still || Boolean(asking) || explain || !front || phase !== "open" || says.length < 2;
  useEffect(() => {
    if (waits) return;
    const timer = setTimeout(next, EACH);
    return () => clearTimeout(timer);
  }, [turn, waits]);

  // ---- where everything is
  const max = Math.min(170, Math.max(100, height * 0.17));
  // Set letter by letter it is a little wider than the type would set it.
  const size = Math.floor(sizeIn(ems(shown.word) * 1.02, room, max));
  const small = Math.min(38, Math.max(26, max * 0.235));
  // Something said over the buttons lifts the water, not the walrus: he stays where he was measured without it.
  const [scene, setScene] = useState<{ y: number; height: number } | null>(null);
  const measure = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    if (!wrong) setScene((was) => (was && was.y === layout.y && was.height === layout.height ? was : { y: layout.y, height: layout.height }));
  };
  const art = useMemo(() => {
    if (!scene) return null;
    const k = Math.min((scene.height + SWELL / 2) / WALRUS.shown, width / 428, WIDEST / 428);
    return k < 0.24 ? null : { k, left: (width - WALRUS.width * k) / 2, top: scene.height + SWELL / 2 - WALRUS.shown * k };
  }, [scene, width]);

  useEffect(() => {
    // With no room for him, the mark goes out where he would have been.
    if (scene) setSpot(art ? { x: art.left + WALRUS.coin.x * art.k, y: scene.y + art.top + WALRUS.coin.y * art.k, size: WALRUS.coin.mark * art.k } : { x: width / 2, y: scene.y, size: 0 });
  }, [art, scene, width]);
  useEffect(() => () => setSpot(null), []);

  // ---- coming in: the water from under the screen's edge, and he out of the water, just as the mark reaches his coin
  const first = still ? 1 : 0;
  const [{ sea, him, coin, talk, wave, bob }] = useState(() => ({ sea: new Animated.Value(first), him: new Animated.Value(first), coin: new Animated.Value(first), talk: new Animated.Value(first), wave: new Animated.Value(0), bob: new Animated.Value(0) }));
  const [here, setHere] = useState(still);
  useEffect(() => {
    if (here || (!still && (!on || !scene))) return;
    if (still) {
      [sea, him, coin, talk].forEach((v) => v.setValue(1));
      return setHere(true);
    }
    const come = (v: Animated.Value, from: number, to: number, easing = EASE) => Animated.timing(v, { toValue: 1, delay: from, duration: to - from, easing, useNativeDriver: true });
    const all = Animated.parallel([come(sea, 0, LANDS), come(talk, 60, 480), come(him, 40, LANDS - 130, Easing.out(Easing.back(1.2))), come(coin, LANDS - 330, LANDS, Easing.out(Easing.back(2)))]);
    all.start(({ finished }) => finished && setHere(true));
    return () => all.stop();
  }, [coin, here, him, on, scene, sea, still, talk]);
  // A wave goes by with every word, and he goes up and down on it. Then all of it rests.
  const waves = useRef(0);
  useEffect(() => {
    if (still || !on) return;
    Animated.timing(wave, { toValue: ++waves.current, duration: 1900, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    if (waves.current === 1) return;
    const swing = (toValue: number, duration: number) => Animated.timing(bob, { toValue, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    Animated.sequence([swing(1, 380), swing(-0.45, 560), swing(0, 620)]).start();
  }, [bob, on, shown, still, wave]);
  const drop = Math.max(320, height * 0.46);
  const waterY = sea.interpolate({ inputRange: [0, 1], outputRange: [drop, 0] });
  const above = Math.max(insets.bottom, 10) + 8;

  return (
    <OnTone tone="home">
      <View style={{ flex: 1, backgroundColor: TONE.home, overflow: "hidden" }}>
        <Clock />
        <Animated.View style={{ width: "100%", maxWidth: WIDEST, alignSelf: "center", paddingHorizontal: SIDE, paddingTop: insets.top + 8, opacity: talk, transform: [{ translateY: talk.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>
          <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <T w="black" size={27} track={-0.045}>
              ReeF
            </T>
            {passkey ? <Pill label="What is a passkey?" onPress={() => setExplain(true)} /> : null}
          </View>
          <T accessible={false} importantForAccessibility="no" w="black" size={small} track={-0.035} lh={1} numberOfLines={1} style={{ marginTop: max * 0.12 }}>
            {shown.over}
          </T>
          <Spoken key={shown.word} say={shown} label={shown.over === DOLLARS[0]!.over ? "Dollars you can send, cash out, gift, lend and hold" : `${shown.over} ${shown.word}`} size={size} max={max} on={on} still={still} leaving={want !== shown} onGone={() => setShown(want)} />
        </Animated.View>

        <View onLayout={measure} style={{ flex: 1, minHeight: 0 }}>
          {art ? (
            <>
              <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: -4, height: SWELL * 2.3, transform: [{ translateY: waterY }] }}>
                <Swell width={width} height={SWELL} paint="#9bcbff" at={wave} step={-0.35} />
                <View style={{ position: "absolute", left: 0, right: 0, top: SWELL - 1, bottom: 0, backgroundColor: "#9bcbff" }} />
              </Animated.View>
              <Animated.View
                style={{
                  position: "absolute",
                  left: art.left,
                  top: art.top,
                  transform: [
                    { translateY: him.interpolate({ inputRange: [0, 1], outputRange: [drop + WALRUS.shown * art.k, 0] }) },
                    { translateY: bob.interpolate({ inputRange: [-1, 1], outputRange: [-9, 9] }) },
                    { rotate: bob.interpolate({ inputRange: [-1, 1], outputRange: ["2deg", "-2deg"] }) },
                  ],
                }}
              >
                {/* Tapping him turns his coin to the next word. */}
                <Pressable
                  importantForAccessibility="no-hide-descendants"
                  accessibilityElementsHidden
                  disabled={Boolean(asking) || says.length < 2}
                  onPress={() => {
                    touch.choose();
                    next();
                  }}
                >
                  <Walrus k={art.k} face={asking ? want.face : turn === 0 ? MARK : want.face} peek={Boolean(asking)} coin={coin} blank={phase !== "open"} still={still} />
                </Pressable>
              </Animated.View>
            </>
          ) : null}
        </View>

        <Animated.View style={{ transform: [{ translateY: waterY }] }}>
          <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 1 - SWELL, height: SWELL }}>
            <Swell width={width} height={SWELL} paint={WATER} at={wave} step={0.5} />
          </View>
          <View style={{ backgroundColor: WATER }}>
            <View style={{ width: "100%", maxWidth: WIDEST, alignSelf: "center", paddingHorizontal: SIDE, paddingTop: 2, paddingBottom: above, gap: 10 }}>
              {wrong ? (
                <Notice tone="shop">{wrong}</Notice>
              ) : (
                <T size={15.5} lh={1.3} style={{ marginBottom: 4 }}>
                  {passkey ? "Your wallet opens with a passkey: a key your phone keeps, that only your fingerprint, face or screen lock can use. There is no password to remember." : "You sign in with your own Google account. There is no new password to remember."}
                </T>
              )}
              {passkey ? (
                <>
                  <Main label="Create my wallet" busy={asking === "create"} disabled={loading || Boolean(asking)} onPress={() => enter("create")} />
                  <Quiet label="I already have a wallet" disabled={loading || Boolean(asking)} onPress={() => enter("open")} />
                </>
              ) : (
                <Main label={configured ? "Continue with Google" : "Sign-in not configured"} busy={loading} disabled={!configured} onPress={onGoogle} />
              )}
              <T size={13} lh={1.2} center>
                from <Text style={{ fontFamily: FAMILY.black }}>Divinity Labs</Text>
              </T>
            </View>
          </View>
        </Animated.View>
      </View>
      <PasskeySheet open={explain} onClose={() => setExplain(false)} />
    </OnTone>
  );
}
