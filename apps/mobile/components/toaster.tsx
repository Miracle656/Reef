import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLessMotion } from "@/lib/less-motion";
import { Glyph, SIDE, T, Tap, useGround, useKeyboardRoom } from "./kit";

/**
 * A word about something that just happened: ink, over the nav bar and over the
 * keyboard, with a tick or a cross. A tap puts it away. The phone's version of
 * the web's components/toaster.tsx.
 */

interface Toast {
  id: number;
  msg: string;
}

let listeners: ((msg: string) => void)[] = [];

/** Fire a transient toast from anywhere. A trailing "✓" marks it as a success. */
export function toast(msg: string) {
  listeners.forEach((l) => l(msg));
}

/** Long enough to read: what went wrong stays longer than what went well. */
const showFor = (msg: string) => Math.min(9000, (msg.includes("✓") ? 3000 : 4500) + Math.max(0, msg.length - 36) * 45);
/** The tick is drawn, so it isn't written as well. */
const wordsOf = (msg: string) => msg.replace(/\s*✓\s*$/, "").replace(/\s*✓\s*[—–-]\s*/, ", ");

/** Mount once near the root; renders every toast raised via `toast()`. */
export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardRoom();

  useEffect(() => {
    let id = 0;
    const show = (msg: string) => {
      AccessibilityInfo.announceForAccessibility(wordsOf(msg));
      // The same words again take the place of the first.
      setItems((all) => [...all.filter((t) => t.msg !== msg), { id: ++id, msg }]);
    };
    listeners.push(show);
    return () => {
      listeners = listeners.filter((l) => l !== show);
    };
  }, []);

  if (items.length === 0) return null;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: SIDE, right: SIDE, bottom: keyboard ? keyboard + 12 : Math.max(bottom, 10) + 80, alignItems: "center", gap: 8, zIndex: 100, elevation: 100 }}>
      {items.map((t) => (
        <Said key={t.id} msg={t.msg} onGone={() => setItems((all) => all.filter((x) => x.id !== t.id))} />
      ))}
    </View>
  );
}

function Said({ msg, onGone }: { msg: string; onGone: () => void }) {
  const g = useGround();
  const still = useLessMotion();
  const good = msg.includes("✓");
  const at = useRef(new Animated.Value(still ? 1 : 0)).current;
  const gone = useRef(onGone);
  gone.current = onGone;
  const leave = useRef(() => Animated.timing(at, { toValue: 0, duration: 190, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => gone.current())).current;
  useEffect(() => {
    if (!still) Animated.spring(at, { toValue: 1, speed: 15, bounciness: 9, useNativeDriver: true }).start();
    const timer = setTimeout(leave, showFor(msg));
    return () => clearTimeout(timer);
  }, [at, leave, msg, still]);
  return (
    <Animated.View style={{ maxWidth: 460, opacity: at.interpolate({ inputRange: [0, 0.5], outputRange: [0, 1], extrapolate: "clamp" }), transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }, { scale: at.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }}>
      <Tap feel="none" accessibilityHint="Puts it away" onPress={leave} style={{ minHeight: 56, borderRadius: 28, backgroundColor: g.ink, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingLeft: 8, paddingRight: 20 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: good ? "#74e6c3" : "#ffd166" }}>
          <Glyph name={good ? "check" : "close"} size={20} width={3.4} color="#15151a" />
        </View>
        <T w="bold" size={16} lh={1.25} color="onInk" style={{ flexShrink: 1 }}>
          {wordsOf(msg)}
        </T>
      </Tap>
    </Animated.View>
  );
}
