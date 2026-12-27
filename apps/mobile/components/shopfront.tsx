import { useEffect, useRef } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import QRCode from "react-native-qrcode-svg";
import Svg, { Path, Rect } from "react-native-svg";
import { stack } from "@umbra/ui/big-type";
import { TONE } from "@umbra/ui/tones";
import { OnTone, ReefMark, T, useRoom } from "@/components/kit";

/**
 * What a shop looks like, to its owner and to its customers: the name on a
 * sign as large as it goes, the goods under a striped awning, and the sign for
 * its counter. The phone's version of the web's components/shopfront.tsx.
 */

const INK = "#15151a";
const PAPER = "#fffdf8";

/** A shop's name, or a few other words, over as many lines as set it largest. */
export function Sign({ text, tall = 56, max = 190, room, faint = false, steady = false }: { text: string; /** the most it may stand, in hundredths of its width */ tall?: number; max?: number; room?: number; /** nothing has been written on it yet */ faint?: boolean; /** as tall whatever it says, so nothing under it moves while it is being written */ steady?: boolean }) {
  const page = useRoom();
  const wide = room ?? page;
  const set = stack(text, tall);
  const size = Math.min(max, Math.floor((set.size / 100) * wide));
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={text} importantForAccessibility={faint ? "no-hide-descendants" : "auto"} style={steady ? { height: Math.ceil((tall / 100) * wide), justifyContent: "flex-end" } : undefined}>
      <View style={{ paddingTop: set.over * size, paddingBottom: set.under * size, opacity: faint ? 0.4 : 1 }}>
        {set.lines.map((line, i) => (
          <T key={i} w="black" size={size} lh={set.height} track={-0.018} numberOfLines={1} ellipsizeMode="clip" allowFontScaling={false} style={{ paddingRight: size * 0.05, marginRight: -size * 0.05 }}>
            {line}
          </T>
        ))}
      </View>
    </View>
  );
}

/** The awning, in stripes of an even width, as many as fit. `dark` is for a coloured ground, where its own yellow would be lost; `open` lets it down. */
export function Awning({ width, height = 62, dark = false, open = false, style }: { width: number; height?: number; dark?: boolean; open?: boolean; style?: StyleProp<ViewStyle> }) {
  const down = useRef(new Animated.Value(open ? 0 : 1)).current;
  useEffect(() => {
    if (open) Animated.spring(down, { toValue: 1, delay: 150, speed: 5, bounciness: 13, useNativeDriver: true }).start();
  }, [down, open]);
  const pairs = Math.max(2, Math.round((width * 62) / (height * 72)));
  const cloth = (from: number, every: number, drop: number) => Array.from({ length: (pairs * 2) / every }, (_, i) => `M${from + i * every * 36} 0h36v${drop}a18 18 0 0 1-36 0z`).join("");
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width, height, transformOrigin: "50% 0%", transform: [{ scaleY: down }] }, style]}>
      <Svg width={width} height={height} viewBox={`0 0 ${pairs * 72} 62`} preserveAspectRatio="none">
        <Path d={cloth(0, 1, 44)} fill={INK} opacity={0.16} />
        <Path d={cloth(0, 2, 39)} fill={dark ? INK : TONE.shop} />
        <Path d={cloth(36, 2, 39)} fill={dark ? "#f6f5f1" : "#fff0c4"} />
        <Rect y={37} width={pairs * 72} height={2} fill={INK} opacity={0.1} />
      </Svg>
    </Animated.View>
  );
}

/** How tall the counter's sign is at most, for its width: what a screen with other things on it has to keep for it. */
export const SIGN_TALL = 1.56;

/** The sign for a shop's counter: its name, and the code that opens its page. On paper in light and in dark, because it is also what gets printed. */
export function CounterSign({ name, url, width }: { name: string; url: string; width: number }) {
  const edge = Math.round(width * 0.07);
  const inner = width - edge * 2;
  return (
    <OnTone tone={PAPER}>
      <View style={{ width, backgroundColor: PAPER }}>
        <Awning dark width={width} height={Math.round(width * 0.15)} />
        <View style={{ paddingHorizontal: edge, paddingTop: Math.round(width * 0.035), paddingBottom: Math.round(width * 0.055) }}>
          <Sign text={name} room={inner} tall={25} max={64} />
          <T w="bold" size={width * 0.052} lh={1.25} allowFontScaling={false} style={{ marginTop: width * 0.012 }}>
            Scan to pay
          </T>
          <View style={{ marginVertical: Math.round(width * 0.045) }}>
            <QRCode value={url} size={inner} backgroundColor={PAPER} color={INK} ecl="M" />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <T w="bold" size={width * 0.042} lh={1.25} allowFontScaling={false} numberOfLines={1} style={{ flex: 1 }}>
              {url.replace(/^https?:\/\//, "")}
            </T>
            <ReefMark size={Math.round(width * 0.07)} />
          </View>
        </View>
      </View>
    </OnTone>
  );
}
