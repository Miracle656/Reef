import { useEffect, useRef } from "react";
import { Animated, Easing, Text, View, useWindowDimensions } from "react-native";
import { SMALL, TRACK } from "@umbra/ui/big-type";
import { touch } from "@/lib/touch";
import { Glyph } from "./glyph";
import { useGround } from "./ground";
import { Tap } from "./tap";
import { FAMILY, T, useAmountSize } from "./type";

/** A screen too short for everything at its full size (a small or an older phone). */
export const useShort = () => useWindowDimensions().height < 740;
/** Shorter still: the pad stays, and the quick amounts above it make way for what comes under them. */
export const useTiny = () => useWindowDimensions().height < 690;

/** What a key makes of the figure typed so far. No more digits after the point than the coin has. */
export function typed(cur: string, key: string, decimals: number): string {
  if (key === "back") return cur.slice(0, -1);
  if (key === ".") return decimals === 0 || cur.includes(".") ? cur : `${cur || "0"}.`;
  const [whole = "", part] = cur.split(".");
  if (part !== undefined) return part.length >= decimals ? cur : cur + key;
  if (whole === "0") return key;
  return whole.length >= 9 ? cur : cur + key;
}

const KEYS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  [".", "0", "back"],
] as const;

/**
 * The app's own number pad: amounts are typed on it, so the screen never jumps
 * for a keyboard. Holding the last key clears the figure.
 */
export function Pad({ value, onValue, decimals = 2, disabled = false }: { value: string; onValue: (value: string) => void; decimals?: number; disabled?: boolean }) {
  const short = useShort();
  const height = useTiny() ? 42 : short ? 46 : 56;
  const press = (key: string) => {
    const next = typed(value, key, decimals);
    if (next === value) return key === "back" ? undefined : touch.wrong();
    touch.key();
    onValue(next);
  };
  return (
    <View style={{ gap: 2, opacity: disabled ? 0.4 : 1 }} pointerEvents={disabled ? "none" : "auto"}>
      {KEYS.map((row) => (
        <View key={row[0]} style={{ flexDirection: "row", gap: 6 }}>
          {row.map((key) => (
            <Tap
              key={key}
              feel="none"
              scale={0.86}
              accessibilityLabel={key === "back" ? "Delete" : key === "." ? "Point" : key}
              onPress={() => press(key)}
              onLongPress={
                key === "back"
                  ? () => {
                      touch.press();
                      onValue("");
                    }
                  : undefined
              }
              style={{ flex: 1, height, borderRadius: height / 2, alignItems: "center", justifyContent: "center" }}
            >
              {key === "back" ? (
                <Glyph name="erase" size={28} width={2.2} />
              ) : (
                <T w="black" size={28} lh={1.2} maxFontSizeMultiplier={1}>
                  {key}
                </T>
              )}
            </Tap>
          ))}
        </View>
      ))}
    </View>
  );
}

/** The place where the next figure goes. */
function Caret({ size, color }: { size: number; color: string }) {
  const on = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const blink = Animated.loop(Animated.sequence([Animated.delay(520), Animated.timing(on, { toValue: 0, duration: 80, useNativeDriver: true }), Animated.delay(420), Animated.timing(on, { toValue: 1, duration: 80, useNativeDriver: true })]));
    blink.start();
    return () => blink.stop();
  }, [on]);
  return <Animated.View style={{ width: Math.max(3, size * 0.03), height: size * 0.74, marginBottom: size * 0.14, marginLeft: size * 0.03, borderRadius: 2, backgroundColor: color, opacity: on }} />;
}

/**
 * The amount being typed on the pad, as large as its line allows: it gives way
 * as it gets longer, and never wraps.
 */
export function Amount({ value, prefix = "", suffix = "", label, max, room, active = true, line = true }: { value: string; prefix?: string; suffix?: string; label: string; max?: number; room?: number; active?: boolean; line?: boolean }) {
  const g = useGround();
  const short = useShort();
  const tiny = useTiny();
  const shown = value || "0";
  const size = useAmountSize(prefix + shown, suffix, max ?? (tiny ? 92 : short ? 112 : 150), room);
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
  const dim = value ? g.ink : g.tint ? "rgba(21,21,26,0.36)" : g.faint;
  const style = { fontFamily: FAMILY.black, fontSize: size, lineHeight: Math.round(size), letterSpacing: TRACK * size, color: dim, includeFontPadding: false } as const;
  return (
    <View accessible accessibilityLabel={`${label}: ${prefix}${shown}${suffix ? ` ${suffix}` : ""}`} accessibilityLiveRegion="polite" style={line ? { borderBottomWidth: 3, borderBottomColor: active ? g.ink : g.border, paddingBottom: 6 } : undefined}>
      <Animated.View style={{ flexDirection: "row", alignItems: "flex-end", height: Math.round(size), transform: [{ scale }], transformOrigin: "0% 100%" }}>
        <Text allowFontScaling={false} numberOfLines={1} ellipsizeMode="clip" style={{ ...style, paddingRight: size * 0.05, marginRight: -size * 0.05 }}>
          {prefix}
          {shown.split(/([.,])/).map((part, i) =>
            i % 2 ? (
              <Text key={i} style={{ letterSpacing: 0 }}>
                {part}
              </Text>
            ) : (
              part
            ),
          )}
        </Text>
        {active ? <Caret size={size} color={g.ink} /> : null}
        {suffix ? (
          <Text allowFontScaling={false} style={{ ...style, color: g.ink, fontSize: size * SMALL, lineHeight: Math.round(size * SMALL), letterSpacing: TRACK * size * SMALL, marginLeft: size * 0.09, marginBottom: Math.round((size - size * SMALL) * 0.15) }}>{suffix}</Text>
        ) : null}
      </Animated.View>
    </View>
  );
}
