import { useEffect, useRef } from "react";
import { Animated, Easing, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useLessMotion } from "@/lib/less-motion";
import { useGround } from "./kit";

/** A fingerprint in a few large ridges, the same drawing as the web's components/fingerprint.tsx: what opens a wallet. */
const RIDGES = [
  { r: 110, l: 152, right: 178, gap: [236, 250] as const },
  { r: 86, l: 198, right: 214 },
  { r: 62, l: 228, right: 238, gap: [306, 324] as const },
  { r: 38, l: 248, right: 256 },
  { r: 14, l: 260, right: 266 },
].flatMap(({ r, l, right, gap }) => {
  const [x, y] = [120, 118];
  const at = (deg: number) => `${(x + r * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(y + r * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
  const foot = (side: number, to: number) => `${(x + side * r - 0.0012 * (to - y) ** 2).toFixed(1)} ${to}`;
  const start = `M${foot(-1, l)}Q${x - r} ${(y + l) / 2} ${at(180)}`;
  const end = `Q${x + r} ${(y + right) / 2} ${foot(1, right)}`;
  const arc = (to: number, big = 0) => `A${r} ${r} 0 ${big} 1 ${at(to)}`;
  const long = (deg: number, leg: number) => (r * Math.PI * deg) / 180 + leg + 8;
  return gap
    ? [{ d: start + arc(gap[0]), long: long(gap[0] - 180, l - y) }, { d: `M${at(gap[1])}${arc(360)}${end}`, long: long(360 - gap[1], right - y) }]
    : [{ d: start + arc(360) + end, long: long(180, l - y + right - y) }];
});

const Drawn = Animated.createAnimatedComponent(Path);

export function Fingerprint({ width, draws = false, style }: { width: number; /** its ridges come one after the other */ draws?: boolean; style?: StyleProp<ViewStyle> }) {
  const { ink } = useGround();
  const moves = !useLessMotion() && draws;
  const ridges = useRef(RIDGES.map(() => new Animated.Value(moves ? 0 : 1))).current;
  useEffect(() => {
    if (!moves) return ridges.forEach((v) => v.setValue(1));
    const run = Animated.parallel(ridges.map((v, i) => Animated.timing(v, { toValue: 1, duration: 620, delay: 260 + i * 100, easing: Easing.bezier(0.3, 0, 0.2, 1), useNativeDriver: false })));
    run.start();
    return () => run.stop();
  }, [moves, ridges]);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={style}>
      <Svg width={width} height={(width * 276) / 236} viewBox="2 0 236 276" fill="none">
        {RIDGES.map(({ d, long }, i) => (
          <Drawn key={d} d={d} stroke={ink} strokeWidth={12.5} strokeLinecap="round" strokeDasharray={[long, long]} strokeDashoffset={ridges[i]!.interpolate({ inputRange: [0, 1], outputRange: [long, 0] })} strokeOpacity={ridges[i]!.interpolate({ inputRange: [0, 0.02], outputRange: [0, 1], extrapolate: "clamp" })} />
        ))}
      </Svg>
    </View>
  );
}
