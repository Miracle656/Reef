import { useEffect } from "react";
import { Animated, Easing, View, type DimensionValue, type ViewStyle } from "react-native";
import type { WalletTheme } from "@/lib/wallet-theme";

/**
 * What shows while something is being read: grey shapes where the real thing
 * will be, breathing slowly, so the screen keeps its layout and nothing jumps
 * when the numbers arrive. Used for anything that is loading; a button that is
 * busy doing what was just tapped keeps its own spinner.
 */

// One animation drives every shape on the screen, so they breathe together.
const pulse = new Animated.Value(1);
let showing = 0;
let loop: Animated.CompositeAnimation | null = null;

function usePulse() {
  useEffect(() => {
    showing += 1;
    if (!loop) {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 0.45, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
      );
      loop.start();
    }
    return () => {
      showing -= 1;
      if (showing === 0 && loop) {
        loop.stop();
        loop = null;
        pulse.setValue(1);
      }
    };
  }, []);
}

const tone = (t: WalletTheme) => (t.dark ? "rgba(255,255,255,0.10)" : "rgba(21,21,26,0.10)");

/** One grey shape. */
export function Bone({ t, width, height = 14, radius = 7, style }: { t: WalletTheme; width: DimensionValue; height?: number; radius?: number; style?: ViewStyle }) {
  usePulse();
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width, height, borderRadius: radius, backgroundColor: tone(t), opacity: pulse }, style]} />;
}

/** Rows of a list still loading: a round icon, two lines, and an amount on the right. Fits the coin list and the history. */
export function RowsSkeleton({ t, rows = 3 }: { t: WalletTheme; rows?: number }) {
  return (
    <View accessibilityLabel="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 11 }}>
          <Bone t={t} width={44} height={44} radius={22} />
          <View style={{ flex: 1, gap: 8 }}>
            <Bone t={t} width={i % 2 ? "48%" : "62%"} height={13} />
            <Bone t={t} width="34%" height={10} />
          </View>
          <View style={{ alignItems: "flex-end", gap: 8 }}>
            <Bone t={t} width={62} height={13} />
            <Bone t={t} width={44} height={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** A form still loading: the coin choices, a big amount box, a field and the button. */
export function FormSkeleton({ t }: { t: WalletTheme }) {
  return (
    <View accessibilityLabel="Loading" style={{ gap: 16 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Bone t={t} width={68} height={34} radius={17} />
        <Bone t={t} width={82} height={34} radius={17} />
        <Bone t={t} width={56} height={34} radius={17} />
      </View>
      <View style={{ gap: 8 }}>
        <Bone t={t} width={70} height={10} />
        <Bone t={t} width="100%" height={62} radius={16} />
        <Bone t={t} width="46%" height={11} />
      </View>
      <View style={{ gap: 8 }}>
        <Bone t={t} width={30} height={10} />
        <Bone t={t} width="100%" height={48} radius={16} />
      </View>
      <Bone t={t} width="100%" height={56} radius={28} />
    </View>
  );
}

/** A price chart still loading. */
export function ChartSkeleton({ t, height = 214 }: { t: WalletTheme; height?: number }) {
  return (
    <View accessibilityLabel="Loading" style={{ height, justifyContent: "flex-end", gap: 10, paddingVertical: 12 }}>
      <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", gap: 6 }}>
        {[38, 52, 44, 60, 48, 70, 58, 76, 64, 82, 72, 90].map((h, i) => (
          <Bone key={i} t={t} width={`${100 / 12 - 2}%` as DimensionValue} height={Math.round(((height - 60) * h) / 100)} radius={6} />
        ))}
      </View>
      <Bone t={t} width="100%" height={10} />
    </View>
  );
}
