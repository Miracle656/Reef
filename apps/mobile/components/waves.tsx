import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Easing, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";

/** One swell, twice over, so sliding it left by half its width loops without a seam. */
const WAVE = "M0 60 C150 20 450 100 600 60 C750 20 1050 100 1200 60 C1350 20 1650 100 1800 60 C1950 20 2250 100 2400 60 V140 H0Z";

function Layer({ color, height, seconds, width }: { color: string; height: number; seconds: number; width: number }) {
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let off = false;
    // People who ask their phone for less motion get still water.
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced || off) return;
      loop = Animated.loop(Animated.timing(slide, { toValue: 1, duration: seconds * 1000, easing: Easing.linear, useNativeDriver: true }));
      loop.start();
    });
    return () => {
      off = true;
      loop?.stop();
    };
  }, [slide, seconds]);
  // the drawing is two screens wide; one full slide moves it one screen
  const translateX = slide.interpolate({ inputRange: [0, 1], outputRange: [0, -width] });
  return (
    <Animated.View style={{ position: "absolute", left: 0, bottom: 0, width: width * 2, height, transform: [{ translateX }] }}>
      <Svg width="100%" height="100%" viewBox="0 0 2400 140" preserveAspectRatio="none">
        <Path d={WAVE} fill={color} />
      </Svg>
    </Animated.View>
  );
}

/** Slow water along the bottom of the balance card: the same three layers as the web wallet. Decoration only. */
export function Waves({ colors }: { colors: readonly [string, string, string] }) {
  const { width } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 120, overflow: "hidden" }}>
      <Layer color={colors[0]} height={108} seconds={19} width={width} />
      <Layer color={colors[1]} height={88} seconds={13} width={width} />
      <Layer color={colors[2]} height={60} seconds={9} width={width} />
    </View>
  );
}
