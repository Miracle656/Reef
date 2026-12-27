import { useMemo } from "react";
import { Animated } from "react-native";
import Svg, { Path } from "react-native-svg";

/**
 * The top of the water: a swell as wide as the screen, twice over, so that it
 * can slide on for ever without a seam. It goes by a part of a screen for every
 * whole step of `at`, and rests in between: a screen that never stands still is
 * tiring to look at, and a screen reader can't read it.
 */
export function Swell({ width, height, paint, at, step }: { width: number; height: number; paint: string; at: Animated.Value; /** how much of a screen it goes; less than nothing is the other way */ step: number }) {
  const wide = Math.ceil(width);
  const d = useMemo(() => {
    const [mid, up] = [height * 0.48, height * 0.57];
    const to = (x: number, y: number) => `${(x * wide).toFixed(1)} ${y.toFixed(1)}`;
    const one = (from: number) => `C${to(from + 0.16, mid - up)} ${to(from + 0.34, mid - up)} ${to(from + 0.5, mid)}S${to(from + 0.84, mid + up)} ${to(from + 1, mid)}`;
    return `M0 ${mid.toFixed(1)}${one(0)}${one(1)}V${height}H0Z`;
  }, [height, wide]);
  const x = useMemo(() => Animated.modulo(Animated.multiply(at, Math.abs(step)), 1).interpolate({ inputRange: [0, 1], outputRange: step < 0 ? [-wide, 0] : [0, -wide] }), [at, step, wide]);
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, transform: [{ translateX: x }] }}>
      <Svg width={wide * 2} height={height}>
        <Path d={d} fill={paint} />
      </Svg>
    </Animated.View>
  );
}
