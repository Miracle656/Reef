import { memo, useEffect, useRef, useState } from "react";
import { Animated, Easing, View } from "react-native";
import Svg, { Circle, Ellipse, G, Path } from "react-native-svg";
import { TONE, type Tone } from "@umbra/ui/tones";
import { Glyph, ReefMark, T, type GlyphName } from "./kit";

/**
 * The walrus: ReeF's animal, up to his chest in the water with a coin on his
 * flipper. One drawing of 424 by 330, in ink and flat colour; from `SHOWN` down
 * he is under water.
 */

const INK = "#15151a";
const IVORY = "#f6f5f1";
const SKIN = "#98f0e4";
const LINE = 7.5;

export const WALRUS = { width: 424, height: 330, shown: 296, coin: { x: 348, y: 96, r: 68, mark: 92 } } as const;

/** All of him but what moves. His eyes are behind his glasses, until those slide down. */
const Body = memo(function Body({ k }: { k: number }) {
  return (
    <Svg width={WALRUS.width * k} height={WALRUS.height * k} viewBox={`0 0 ${WALRUS.width} ${WALRUS.height}`}>
      <G stroke={INK} strokeWidth={LINE} strokeLinejoin="round" strokeLinecap="round">
        <Path fill={SKIN} d="M256 214C290 220 306 206 313 181C317 158 348 154 356 176C370 214 348 268 288 292Z" />
        <Path fill={SKIN} d="M18 380C18 268 46 200 56 124C64 50 104 10 156 10C208 10 248 50 256 124C266 200 294 268 294 380Z" />
        <Path fill={IVORY} d="M112 184L117 252Q119 272 130 272Q141 272 142 252L147 184ZM165 184L170 252Q171 272 182 272Q193 272 195 252L200 184Z" />
        <Path fill={INK} d="M140 184Q156 218 172 184Z" />
        <Path fill={SKIN} d="M156 114C134 94 80 100 78 148C76 194 130 206 156 180C182 206 236 194 234 148C232 100 178 94 156 114Z" />
        <Path fill="none" d="M156 122V178M96 146L36 136M96 160L34 168M216 146L276 136M216 160L278 168" />
        <Ellipse cx={156} cy={120} rx={17} ry={11} fill={INK} />
        <Path fill="none" strokeWidth={6} d="M98 69Q112 59 126 67M186 67Q200 59 214 69" />
      </G>
      <Circle cx={114} cy={87} r={10.5} fill={INK} />
      <Circle cx={198} cy={87} r={10.5} fill={INK} />
    </Svg>
  );
});

/** What his glasses are drawn in: a piece of the same square. */
const FRAME = { x: 54, y: 52, width: 204, height: 70 } as const;
/** How far they slide down his nose when he looks over them. */
const PEEK = 38;

/** What is on the coin: ReeF's mark, a sign, or a figure. */
export interface Face {
  tone: Tone | "paper";
  sign: "mark" | "₦" | "%" | GlyphName;
}

function Sign({ sign, k }: { sign: Face["sign"]; k: number }) {
  if (sign === "mark") return <ReefMark size={WALRUS.coin.mark * k} color={INK} />;
  if (sign === "₦" || sign === "%")
    return (
      <T w="black" size={(sign === "%" ? 84 : 94) * k} lh={1.3} color={INK} allowFontScaling={false}>
        {sign}
      </T>
    );
  return <Glyph name={sign} size={78 * k} width={2.6} color={INK} />;
}

/** The coin turns over when what is on it changes. */
function Coin({ face, k, blank, still }: { face: Face; k: number; /** its sign is still on its way (lib/opening.ts) */ blank: boolean; still: boolean }) {
  const [shown, setShown] = useState(face);
  const wide = useRef(new Animated.Value(1)).current;
  const same = shown.sign === face.sign;
  useEffect(() => {
    if (same) return;
    if (still) return setShown(face);
    // Edge on, it changes its face.
    Animated.timing(wide, { toValue: 0, duration: 130, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(({ finished }) => {
      if (!finished) return;
      setShown(face);
      Animated.spring(wide, { toValue: 1, speed: 9, bounciness: 13, useNativeDriver: true }).start();
    });
  }, [face, same, still, wide]);
  const { r } = WALRUS.coin;
  const size = (r * 2 + LINE) * k;
  return (
    <Animated.View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: LINE * k, borderColor: INK, backgroundColor: shown.tone === "paper" ? IVORY : TONE[shown.tone], alignItems: "center", justifyContent: "center", transform: [{ scaleX: wide }] }}>
      <View style={{ opacity: blank ? 0 : 1 }}>
        <Sign sign={shown.sign} k={k} />
      </View>
    </Animated.View>
  );
}

export function Walrus({ k, face, peek, coin, blank = false, still = false }: { /** how large, of the drawing's own size */ k: number; face: Face; /** he looks over his glasses */ peek: boolean; /** the coin coming into his flipper, 0 to 1 */ coin: Animated.Value; blank?: boolean; still?: boolean }) {
  const slid = useRef(new Animated.Value(peek ? 1 : 0)).current;
  useEffect(() => {
    if (still) return slid.setValue(peek ? 1 : 0);
    Animated.spring(slid, { toValue: peek ? 1 : 0, speed: 10, bounciness: 10, useNativeDriver: true }).start();
  }, [peek, slid, still]);
  const { x, y, r } = WALRUS.coin;
  const edge = r + LINE / 2;
  return (
    <View style={{ width: WALRUS.width * k, height: WALRUS.height * k }}>
      <Body k={k} />
      <Animated.View style={{ position: "absolute", left: FRAME.x * k, top: FRAME.y * k, transform: [{ translateY: slid.interpolate({ inputRange: [0, 1], outputRange: [0, PEEK * k] }) }] }}>
        <Svg width={FRAME.width * k} height={FRAME.height * k} viewBox={`${FRAME.x} ${FRAME.y} ${FRAME.width} ${FRAME.height}`}>
          <Path fill={INK} stroke={INK} strokeWidth={LINE} strokeLinejoin="round" d="M62 60Q156 72 250 60L246 88Q242 114 212 114L196 114Q172 112 166 90L162 82H150L146 90Q140 112 116 114L100 114Q70 114 66 88Z" />
          <Path stroke={IVORY} strokeWidth={8} strokeLinecap="round" d="M94 76L84 96M114 78L106 94M202 78L192 96M220 78L212 94" />
        </Svg>
      </Animated.View>
      <Animated.View style={{ position: "absolute", left: (x - edge) * k, top: (y - edge) * k, transform: [{ scale: coin }] }}>
        <Coin face={face} k={k} blank={blank} still={still} />
      </Animated.View>
    </View>
  );
}
