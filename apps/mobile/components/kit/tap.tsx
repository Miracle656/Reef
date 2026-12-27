import { useRef } from "react";
import { Animated, Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { touch, type Feel } from "@/lib/touch";

const Pressed = Animated.createAnimatedComponent(Pressable);

/** Anything that can be tapped: it gives a little under the finger, and is felt. */
export function Tap({ style, onPress, scale = 0.97, feel = "press", disabled, children, ...rest }: Omit<PressableProps, "style" | "children"> & { style?: StyleProp<ViewStyle>; /** how far it gives */ scale?: number; feel?: Feel; children?: React.ReactNode }) {
  const size = useRef(new Animated.Value(1)).current;
  const to = (toValue: number) => Animated.spring(size, { toValue, speed: 50, bounciness: toValue === 1 ? 7 : 0, useNativeDriver: true }).start();
  return (
    <Pressed
      accessibilityRole="button"
      {...rest}
      disabled={disabled}
      accessibilityState={{ disabled: Boolean(disabled), ...rest.accessibilityState }}
      onPressIn={() => to(scale)}
      onPressOut={() => to(1)}
      onPress={
        onPress
          ? (e: GestureResponderEvent) => {
              touch[feel]();
              onPress(e);
            }
          : undefined
      }
      style={[style, { transform: [{ scale: size }] }]}
    >
      {children}
    </Pressed>
  );
}
