import { PixelRatio, View, type StyleProp, type ViewStyle } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { ReefMark } from "./kit";

const INK = "#15151a";
const WHITE = "#ffffff";

/** How many characters fit in a code that still reads with a quarter of it covered: in one of 21 dots a side, and in each of the next, four dots wider. */
const HOLDS = [11, 20, 32, 46, 60, 74, 86, 108, 130, 151, 177, 203];
/** The empty edge a camera needs around a code, in dots. */
const EDGE = 4;

/**
 * A code to scan: ink on white in light and in dark, its empty edge around it.
 * ReeF's mark in the middle covers less than the code can spare; a code for a
 * long text, whose dots are small, goes without.
 */
export function Code({ value, label, size, style }: { value: string; label: string; size: number; style?: StyleProp<ViewStyle> }) {
  const at = HOLDS.findIndex((n) => value.length <= n);
  const dots = at < 0 ? null : 21 + 4 * at;
  // Each dot a whole number of the screen's own pixels, so they are all as large and as sharp.
  const dot = dots ? PixelRatio.roundToNearestPixel(size / (dots + EDGE * 2) - 0.5 / PixelRatio.get()) : 0;
  const code = dots ? dot * dots : Math.floor(size * 0.86);
  // An odd number of dots, about a fifth of the code across: it starts and ends where a dot does.
  const mark = dots ? dot * (2 * Math.floor(dots * 0.105) + 1) : 0;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={[{ alignSelf: "center", width: size, height: size, borderRadius: Math.round(size * 0.1), backgroundColor: WHITE, alignItems: "center", justifyContent: "center" }, style]}>
      <QRCode value={value} size={code} color={INK} backgroundColor={WHITE} ecl={dots ? "Q" : "M"} />
      {dots ? (
        <View style={{ position: "absolute", width: mark, height: mark, borderRadius: mark * 0.24, backgroundColor: WHITE, alignItems: "center", justifyContent: "center" }}>
          <ReefMark size={mark * 0.8} color={INK} />
        </View>
      ) : null}
    </View>
  );
}
