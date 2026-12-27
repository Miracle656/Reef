import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing } from "react-native";

/** The rows of a list come up one after the other when it opens. One that is there already stays put when the list is read again. */
export function Rise({ at, children }: { at: number; children: ReactNode }) {
  const up = useRef(new Animated.Value(0)).current;
  const wait = useRef(Math.min(at, 7) * 45).current;
  useEffect(() => {
    const rise = Animated.timing(up, { toValue: 1, duration: 420, delay: wait, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true });
    rise.start();
    return () => rise.stop();
  }, [up, wait]);
  return <Animated.View style={{ opacity: up, transform: [{ translateY: up.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>{children}</Animated.View>;
}
