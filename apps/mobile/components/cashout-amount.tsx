import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import { SMALL, below, ems, sizeIn } from "@umbra/ui/big-type";
import { Big, T, Tap, useGround, useRoom } from "./kit";

/** The line height `Big` sets, and how far over its foot the figures stand. */
const LINE = 0.98;
const FOOT = LINE / 2 - 0.35;

/** Where the next figure goes. */
function Caret({ size, foot }: { size: number; foot: number }) {
  const g = useGround();
  const on = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const blink = Animated.loop(Animated.sequence([Animated.delay(520), Animated.timing(on, { toValue: 0, duration: 80, useNativeDriver: true }), Animated.delay(420), Animated.timing(on, { toValue: 1, duration: 80, useNativeDriver: true })]));
    blink.start();
    return () => blink.stop();
  }, [on]);
  return <Animated.View style={{ width: Math.max(3, size * 0.03), height: size * 0.74, marginBottom: foot, marginLeft: size * 0.03, borderRadius: 2, backgroundColor: g.ink, opacity: on }} />;
}

/**
 * One side of a cash-out: the naira the bank gets, or the dollars that are sent.
 * The one being typed has the caret; the other is worked out from it, and a tap
 * moves the caret there. It takes as much height as its largest figure would,
 * so nothing under it moves while it is typed.
 */
export function Side({ label, sign, value, on, max, aside, onPress }: { label: string; sign: string; /** "20000.5" as typed, or null while it can't be worked out */ value: string | null; on: boolean; max: number; /** at the far end of its line */ aside?: string; onPress: () => void }) {
  const g = useGround();
  const page = useRoom();
  const [whole, part] = (value || "0").split(".");
  const text = `${sign}${value === null ? "…" : (whole || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
  const small = part === undefined ? "" : `.${part}`;
  const size = Math.floor(sizeIn(ems(text) + ems(small) * SMALL + 0.1, aside ? page * 0.56 : page, max));
  // It slides to its new size instead of jumping there.
  const scale = useRef(new Animated.Value(1)).current;
  const was = useRef(size);
  if (was.current !== size) {
    scale.setValue(was.current / size);
    was.current = size;
  }
  useEffect(() => {
    Animated.timing(scale, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [scale, size]);
  // The room a comma's tail needs, so that it hangs clear of the line below.
  const tail = Math.round(max * 0.09) + 5;
  return (
    <Tap
      feel="choose"
      scale={on ? 1 : 0.985}
      accessibilityLabel={`${label}: ${text}${small}`}
      accessibilityState={{ selected: on }}
      accessibilityLiveRegion="polite"
      onPress={on ? undefined : onPress}
      style={{ height: Math.round(max * LINE) + tail + 3, paddingBottom: tail + 3, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}
    >
      {/* a line of its own: Android draws a border too thick once its colour has changed */}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: on ? g.ink : g.border }} />
      <Animated.View style={{ flexDirection: "row", alignItems: "flex-end", transform: [{ scale }], transformOrigin: "0% 100%" }}>
        <Big text={text} small={small} max={size} color={value ? undefined : g.tint ? "rgba(21,21,26,0.36)" : g.faint} style={{ marginBottom: -below(text, LINE) * size }} />
        {on ? <Caret size={small ? size * SMALL : size} foot={size * FOOT} /> : null}
      </Animated.View>
      {aside ? (
        <View style={{ flex: 1, marginBottom: Math.max(0, size * FOOT - 5) }}>
          <T size={14.5} color="soft" lh={1.25} style={{ textAlign: "right" }}>
            {aside}
          </T>
        </View>
      ) : null}
    </Tap>
  );
}
