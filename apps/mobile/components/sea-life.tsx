/**
 * The water the wallet sits in: small fish crossing and bubbles rising behind
 * the cards, the phone's version of the web's sea-life.tsx. It is scenery, so
 * it is only on the screens with the bottom bar (never where someone is
 * checking an amount), never takes a touch, stops when the screen isn't in
 * front and isn't there when the phone asks for less motion. Every movement
 * runs on the native side.
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useMotionAllowed, useOnScreen } from "@/lib/motion";
import { useWalletTheme } from "@/lib/wallet-theme";

const COLORS = ["#18c2c2", "#7cfcd8", "#ff8a5b", "#ffd166", "#4da2ff"];
const FISH = 9;
const BUBBLES = 16;

const between = (a: number, b: number) => a + Math.random() * (b - a);

/** A fish facing right. */
export function Fish({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size * 2.6} height={size * 1.8} viewBox="-16 -10 27 20">
      <Path d="M-8 0 L-15.5 -5.5 Q-12.5 0 -15.5 5.5 Z" fill={color} />
      <Path d="M10 0 C5 -7.5 -5 -6.5 -9 0 C-5 6.5 5 7.5 10 0 Z" fill={color} />
      <Path d="M-2 -4.5 Q-1 -9.5 3 -4.5 Z" fill={color} />
      <Circle cx={5.5} cy={-1.2} r={1.1} fill="#0b1216" />
    </Svg>
  );
}

function Swimmer({ index, width, height, opacity }: { index: number; width: number; height: number; opacity: number }) {
  const look = useRef({ size: between(10, 17), color: COLORS[index % COLORS.length]!, leftward: index % 2 === 1 }).current;
  const across = useRef(new Animated.Value(0)).current;
  const depth = useRef(new Animated.Value(between(80, height - 180))).current;
  const bob = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let off = false;
    // the first crossing starts part way, so the water isn't empty to begin with
    const cross = (from: number) => {
      across.setValue(from);
      Animated.timing(across, { toValue: 1, duration: (1 - from) * between(11_000, 21_000), easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => {
        if (!finished || off) return;
        depth.setValue(between(80, height - 180));
        cross(0);
      });
    };
    cross(between(0, 0.8));
    const bobbing = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: between(1600, 2600), easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: between(1600, 2600), easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    bobbing.start();
    return () => {
      off = true;
      across.stopAnimation();
      bobbing.stop();
    };
  }, [across, depth, bob, height]);

  const x = across.interpolate({ inputRange: [0, 1], outputRange: look.leftward ? [width + 30, -60] : [-60, width + 30] });
  const y = Animated.add(depth, bob.interpolate({ inputRange: [0, 1], outputRange: [-9, 9] }));
  return (
    <Animated.View style={{ position: "absolute", left: 0, top: 0, opacity, transform: [{ translateX: x }, { translateY: y }, { scaleX: look.leftward ? -1 : 1 }] }}>
      <Fish size={look.size} color={look.color} />
    </Animated.View>
  );
}

/** A bubble that rises from below `height` to the top of its box, again and again, somewhere new each time. */
export function Bubble({ width, height, color, scale = 1 }: { width: number; height: number; color: string; scale?: number }) {
  const size = useRef(between(4, 15) * scale).current;
  const rise = useRef(new Animated.Value(0)).current;
  const left = useRef(new Animated.Value(between(0, width - 16))).current;

  useEffect(() => {
    let off = false;
    const up = () => {
      rise.setValue(0);
      left.setValue(between(0, Math.max(width - 16, 1)));
      Animated.timing(rise, { toValue: 1, duration: between(4500, 11_000) * scale, delay: between(0, 2600), easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => {
        if (finished && !off) up();
      });
    };
    up();
    return () => {
      off = true;
      rise.stopAnimation();
    };
  }, [rise, left, width, scale]);

  const y = rise.interpolate({ inputRange: [0, 1], outputRange: [height + 20, -20] });
  const sway = rise.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 6, 0, -6, 0] });
  const fade = rise.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.6, 0.45, 0] });
  return (
    <Animated.View style={{ position: "absolute", left: 0, top: 0, width: size, height: size, borderRadius: size / 2, borderWidth: 1.2, borderColor: color, opacity: fade, transform: [{ translateX: Animated.add(left, sway) }, { translateY: y }] }}>
      <View style={{ position: "absolute", left: size * 0.18, top: size * 0.18, width: size * 0.2, height: size * 0.2, borderRadius: size, backgroundColor: "#fff" }} />
    </Animated.View>
  );
}

/** Put it first inside a screen, so everything else is drawn over it. */
export function SeaLife() {
  const { width, height } = useWindowDimensions();
  const t = useWalletTheme();
  const allowed = useMotionAllowed();
  const onScreen = useOnScreen();
  if (!allowed || !onScreen) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      {Array.from({ length: FISH }, (_, i) => (
        <Swimmer key={i} index={i} width={width} height={height} opacity={t.dark ? 0.75 : 0.85} />
      ))}
      {Array.from({ length: BUBBLES }, (_, i) => (
        <Bubble key={i} width={width} height={height} color={t.dark ? "#7cfcd8" : "#0c8f95"} />
      ))}
    </View>
  );
}
