import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, View } from "react-native";
import type { Tone } from "@umbra/ui/tones";
import { Glyph, Tap, paintOf, useGround } from "@/components/kit";
import { useWalletTheme } from "@/lib/wallet-theme";

/**
 * What stands on the line where a job's colour ends (`seam` of `Job`): the
 * arrows that turn a swap round, and in a review the way the money goes.
 */

/** A disc of the page's ink, so that it stands out on the page as well as on the colour. Without `onPress` it is only there to be seen. */
function Disc({ label, onPress, disabled, children }: { label?: string; onPress?: () => void; disabled?: boolean; children: ReactNode }) {
  const look = { width: 56, height: 56, borderRadius: 28, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: useGround().ink } as const;
  return onPress ? (
    <Tap scale={0.9} hitSlop={8} accessibilityLabel={label} disabled={disabled} onPress={onPress} style={look}>
      {children}
    </Tap>
  ) : (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={look}>
      {children}
    </View>
  );
}

/** Drawn in the job's own colour, but not in the dark: ink is light there, and the colour would hardly show on it. */
function Sign({ tone, name, size }: { tone: Tone; name: "flip" | "down" | "up"; size: number }) {
  const { onInk } = useGround();
  return <Glyph name={name} size={size} width={2.7} color={useWalletTheme().dark ? onInk : paintOf(tone)} />;
}

/** What is above and what is below change places, and the arrows turn with them. */
export function Flip({ tone, label, onFlip, disabled }: { tone: Tone; label: string; onFlip: () => void; disabled?: boolean }) {
  const turns = useRef(0);
  const turn = useRef(new Animated.Value(0)).current;
  return (
    <Disc
      label={label}
      disabled={disabled}
      onPress={() => {
        turns.current += 1;
        Animated.spring(turn, { toValue: turns.current, speed: 14, bounciness: 7, useNativeDriver: true }).start();
        onFlip();
      }}
    >
      <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
        <Sign tone={tone} name="flip" size={26} />
      </Animated.View>
    </Disc>
  );
}

/** Which way the money goes, `up` or down. While it is on its way the arrow keeps passing through. */
export function Passing({ tone, going, up = false }: { tone: Tone; going: boolean; up?: boolean }) {
  const pass = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!going) return;
    const run = Animated.loop(Animated.timing(pass, { toValue: 1, duration: 950, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }));
    run.start();
    return () => {
      run.stop();
      pass.setValue(0);
    };
  }, [going, pass]);
  const out = up ? -46 : 46;
  return (
    <Disc>
      <Animated.View style={{ transform: [{ translateY: pass.interpolate({ inputRange: [0, 0.5, 0.501, 1], outputRange: [0, out, -out, 0] }) }] }}>
        <Sign tone={tone} name={up ? "up" : "down"} size={24} />
      </Animated.View>
    </Disc>
  );
}
