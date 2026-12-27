import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, PixelRatio, Text, View, useWindowDimensions, type TextProps, type TextStyle } from "react-native";
import { SMALL, TRACK, below, ems, glyph, sizeIn } from "@umbra/ui/big-type";
import { useGround, type Ground } from "./ground";

/** The app's weights, by name. */
export const FAMILY = { regular: "Expose", medium: "Expose-Medium", bold: "Expose-Bold", black: "Expose-Black", mono: "Space-Mono", monoBold: "Space-Mono-Bold" } as const;

/** What a screen keeps free at its sides. */
export const SIDE = 16;

/** How wide something inside those sides may be. A tablet gets the same page, no wider than reads well. */
export const WIDEST = 560;
export const useRoom = (less = 0) => Math.min(useWindowDimensions().width, WIDEST) - SIDE * 2 - less;

export interface TProps extends TextProps {
  w?: keyof typeof FAMILY;
  size?: number;
  /** of its size; words are 1.3, a title 1 */
  lh?: number;
  /** letter spacing, of its size; heavy type is set tight by itself */
  track?: number;
  /** one of the ground's, or any other */
  color?: keyof Ground | (string & {});
  center?: boolean;
  style?: TextProps["style"];
}

/**
 * Room under a line for the tails of its letters, as a whole number of the
 * screen's own pixels: Android draws into a Text's padding only when its height
 * comes out to the pixel, and cuts the tails off otherwise. (The crumb on top
 * keeps the padding from being rounded down a pixel; it is too small to count
 * as a part of one.)
 */
const under = (dp: number): number => (Math.ceil(dp * PixelRatio.get()) + 0.00004) / PixelRatio.get();

/** Words. Everything written in the new screens is one of these, or `Big`. */
export function T({ w = "medium", size = 16, lh, track, color = "ink", center, style, ...rest }: TProps) {
  const g = useGround();
  const heavy = w === "black";
  const height = lh ?? (heavy && size >= 22 ? 1.04 : 1.3);
  return (
    <Text
      // A phone set to larger text gets it, up to where the layout still holds. Titles are large already.
      maxFontSizeMultiplier={size >= 22 ? 1 : 1.25}
      {...rest}
      style={[
        {
          fontFamily: FAMILY[w],
          fontSize: size,
          lineHeight: Math.round(size * height),
          letterSpacing: (track ?? (heavy ? (size >= 22 ? -0.03 : -0.015) : 0)) * size,
          color: (g[color as keyof Ground] as string | null | undefined) ?? color,
          includeFontPadding: false,
          ...(center ? { textAlign: "center" as const } : {}),
          // Set this tight, the tail of a y reaches under its line, where a phone cuts it: room for it, that takes no place.
          ...(size >= 22 && height < 1.25 ? { paddingBottom: under(size * 0.18), marginBottom: -under(size * 0.18) } : {}),
        },
        style,
      ]}
    />
  );
}

/**
 * Very large type is set tight, but not after a point or a comma: the digit
 * that follows would run into it. Each piece is a `Text` of its own, so that a
 * naira sign in it is lent (lib/letters.tsx).
 */
function Tight({ text }: { text: string }) {
  return (
    <>
      {text.split(/([.,])/).map((part, i) =>
        part ? (
          <Text key={i} style={i % 2 ? { letterSpacing: 0 } : undefined}>
            {part}
          </Text>
        ) : null,
      )}
    </>
  );
}

/** The line height of one large line, of its size. */
const LINE = 0.98;

const bigStyle = (size: number, color: string): TextStyle => ({
  fontFamily: FAMILY.black,
  fontSize: size,
  lineHeight: Math.round(size * LINE),
  letterSpacing: TRACK * size,
  color,
  includeFontPadding: false,
  // The last letter leans a little out of its own width, and a phone cuts it there.
  paddingRight: size * 0.05,
  marginRight: -size * 0.05,
});

/**
 * One line, as large as its space allows, in its natural shape. `small` follows
 * it at under half the size. `room` is how wide its place is: the screen inside
 * its sides, unless said.
 */
export function Big({ text, small = "", max = 170, room, steady = false, color, style }: { text: string; small?: string; max?: number; room?: number; /** its digits keep changing: the size is the widest ones', so it doesn't jump */ steady?: boolean; color?: string; style?: TextStyle }) {
  const g = useGround();
  const page = useRoom();
  const measured = steady ? text.replace(/\d/g, "0") : text;
  const size = Math.floor(sizeIn(ems(measured) + ems(small) * SMALL, room ?? page, max));
  return (
    <Text allowFontScaling={false} numberOfLines={1} ellipsizeMode="clip" accessibilityLabel={text + small} style={[bigStyle(size, color ?? g.ink), { paddingBottom: under(below(text, LINE) * size) }, style]}>
      <Tight text={text} />
      {small ? (
        <Text style={{ fontSize: size * SMALL, letterSpacing: TRACK * size * SMALL }}>
          <Tight text={small} />
        </Text>
      ) : null}
    </Text>
  );
}

// ---- a number that rolls ---------------------------------------------------------

const CELLS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "•"];

/** One place of the number: a wheel of digits turning to the one it shows. */
function Wheel({ cell, size, color, delay }: { cell: number; size: number; color: string; delay: number }) {
  const height = Math.round(size);
  const at = useRef(new Animated.Value(cell)).current;
  useEffect(() => {
    const roll = Animated.timing(at, { toValue: cell, duration: 900, delay, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true });
    roll.start();
    return () => roll.stop();
  }, [at, cell, delay]);
  return (
    <View style={{ width: glyph(CELLS[cell]!) * size, height, overflow: "hidden" }}>
      <Animated.View style={{ position: "absolute", left: 0, top: 0, transform: [{ translateY: at.interpolate({ inputRange: [0, CELLS.length - 1], outputRange: [0, -height * (CELLS.length - 1)] }) }] }}>
        {CELLS.map((c) => (
          <Text key={c} allowFontScaling={false} style={{ ...bigStyle(size, color), lineHeight: height, height }}>
            {c}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

function Rolling({ text, from, size, color }: { text: string; from: string; size: number; color: string }) {
  // Shown first as it was, then turned to what it is.
  const [shown, setShown] = useState(from);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(text));
    return () => cancelAnimationFrame(frame);
  }, [text]);
  const chars = [...shown];
  return (
    <View style={{ flexDirection: "row" }}>
      {chars.map((ch, i) => {
        // Counted from the right, so 1,250 becoming 1,300 turns two wheels and leaves the rest still.
        const key = chars.length - i;
        const cell = CELLS.indexOf(ch);
        return cell < 0 ? (
          <Text key={`s${key}`} allowFontScaling={false} style={{ ...bigStyle(size, color), lineHeight: Math.round(size), width: glyph(ch) * size + size * 0.05 }}>
            {ch}
          </Text>
        ) : (
          <Wheel key={`d${key}`} cell={cell} size={size} color={color} delay={Math.min(key, 6) * 18} />
        );
      })}
    </View>
  );
}

const zeroed = (text: string) => text.replace(/\d/g, "0");
const dotted = (text: string) => text.replace(/[\d,]/g, "•");

/**
 * A dollar balance as large as the screen allows, whose digits roll to it: from
 * what it read the last time, or from zero. `text` is "1,234.56".
 */
export function BigBalance({ text, from, hidden = false, max = 230, room }: { text: string; from?: string; hidden?: boolean; max?: number; room?: number }) {
  const g = useGround();
  const page = useRoom();
  const [whole = "0", cents = "00"] = text.split(".");
  const [wholeFrom, centsFrom] = (from ?? zeroed(text)).split(".");
  const show = (t: string) => (hidden ? dotted(t) : t);
  const size = Math.floor(sizeIn(ems(`$${show(whole)}`) + ems(`.${show(cents)}`) * SMALL, room ?? page, max));
  const small = Math.round(size * SMALL);
  return (
    <View accessible accessibilityLabel={hidden ? "Balance hidden" : `$${text}`} style={{ flexDirection: "row", alignItems: "flex-end", minHeight: Math.round(size) }}>
      <Rolling text={`$${show(whole)}`} from={hidden ? `$${show(whole)}` : `$${wholeFrom}`} size={size} color={g.ink} />
      {/* Its foot on the same line as the large ones': the large line has .15 of its size under it, the small one .15 of its own. */}
      <View style={{ marginBottom: Math.round((size - small) * 0.15) }}>
        <Rolling text={`.${show(cents)}`} from={hidden || !centsFrom ? `.${show(cents)}` : `.${centsFrom}`} size={small} color={g.ink} />
      </View>
    </View>
  );
}

/** An amount in a coin, split for `Big`: dollars as "$20" and ".50", anything else as "0.3" and " SUI". */
export function bigCoin(stable: boolean, symbol: string, amount: string): { text: string; small: string } {
  if (!stable) return { text: amount, small: ` ${symbol}` };
  const [whole, cents] = amount.split(".");
  return { text: `$${whole}`, small: cents ? `.${cents}` : "" };
}

/** Naira split for `Big`, "₦15,000.50": the kobo small. */
export function bigNaira(text: string): { text: string; small: string } {
  const dot = text.lastIndexOf(".");
  return dot < 0 ? { text, small: "" } : { text: text.slice(0, dot), small: text.slice(dot) };
}

/** What `sizeIn` needs to know about a figure being typed, sign and coin included. */
export const useAmountSize = (text: string, suffix: string, max: number, room?: number) => {
  const page = useRoom();
  return useMemo(() => Math.floor(sizeIn(ems(text) + 0.1 + (suffix ? ems(` ${suffix}`) * SMALL : 0), room ?? page, max)), [text, suffix, max, room, page]);
};
