import { memo, useEffect, useMemo, useRef } from "react";
import { Animated, Easing, PanResponder, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import Svg, { Line, Path } from "react-native-svg";
import { T, useGround, useRoom } from "@/components/kit";
import type { Points } from "@/lib/sui-price";
import { touch } from "@/lib/touch";

/**
 * SUI's price over time, drawn as large as its place and flat, from one edge of
 * its colour to the other. The phone's version of the web's
 * components/sui-price.tsx. Display only: nothing that moves money is worked
 * out from it.
 */

/** Room over the line for the highest price, and under it for the lowest. */
const TOP = 38;
const FOOT = 46;
/** How wide the place is that a price is written in, over or under its point. */
const MARK = 96;

/** How far something has to go past the sides of a job to reach the edges of its colour. */
function useEdges() {
  const { width } = useWindowDimensions();
  return { width, side: (width - useRoom()) / 2 };
}

/** The line, with what is under it a shade darker down to the bottom. */
const Drawing = memo(function Drawing({ d, width, height, ink }: { d: string; width: number; height: number; ink: string }) {
  return (
    <Svg width={width} height={height}>
      <Path d={`${d} V${height} H0 Z`} fill={ink} opacity={0.13} />
      <Path d={d} fill="none" stroke={ink} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
});

/**
 * A finger along it picks a moment (`at`), and the page says what the price was
 * and when. Moved up or down instead, the finger scrolls the page as anywhere else.
 */
export function PriceChart({ points, at: asked, onAt, label, say, money, height, old = false }: { points: Points; at: number | null; onAt: (at: number | null) => void; /** what it shows, for somebody who can't see it */ label: string; /** one moment in words */ say: (at: number) => string; money: (price: number) => string; height: number; /** the line of the last choice, still up while the next one loads */ old?: boolean }) {
  const { ink, onInk } = useGround();
  const { width, side } = useEdges();
  const last = points.length - 1;
  // A refreshed line can have a point less than the one the finger is on.
  const at = asked === null ? null : Math.min(asked, last);
  const prices = useMemo(() => points.map((p) => p[1]), [points]);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const x = (i: number) => (i / last) * width;
  const y = (price: number) => TOP + (hi === lo ? 0.5 : 1 - (price - lo) / (hi - lo)) * (height - TOP - FOOT);
  const d = useMemo(() => prices.map((price, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(price).toFixed(1)}`).join(" "), [prices, width, height]);

  // A new line settles into its shape; the one it takes over from fades first.
  const settle = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(settle, { toValue: old ? 0 : 1, duration: old ? 160 : 420, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }).start();
  }, [old, settle]);

  // A finger that rests on it, or goes sideways, is looking; one that goes up or down is only scrolling past.
  const from = useRef<{ x: number; y: number; rests: ReturnType<typeof setTimeout> } | null>(null);
  const looking = useRef(false);
  const look = (pageX: number) => {
    if (!looking.current) touch.choose();
    looking.current = true;
    onAt(Math.round(Math.min(Math.max(pageX / width, 0), 1) * last));
  };
  const stop = () => {
    if (from.current) clearTimeout(from.current.rests);
    from.current = null;
    looking.current = false;
    onAt(null);
  };
  const start = ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
    if (from.current) clearTimeout(from.current.rests);
    from.current = { x: pageX, y: pageY, rests: setTimeout(() => look(pageX), 120) };
  };
  const move = ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
    const across = from.current ? Math.abs(pageX - from.current.x) : 0;
    if (looking.current || (across > 3 && from.current && across > Math.abs(pageY - from.current.y))) look(pageX);
  };
  useEffect(() => () => clearTimeout(from.current?.rests), []);
  // Once it goes sideways the page under it holds still.
  const hold = useMemo(() => PanResponder.create({ onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 3 && Math.abs(g.dx) > Math.abs(g.dy), onPanResponderTerminationRequest: () => false }), []);

  /** Over or under the point it names, never cut by the edge, and out of the way of the finger's own line. */
  const mark = (i: number) => {
    const left = Math.min(Math.max(x(i) - MARK / 2, 4), width - MARK - 4);
    return { position: "absolute", width: MARK, left, opacity: at !== null && Math.abs(x(at) - left - MARK / 2) < 34 ? 0 : 1 } as const;
  };
  const price = at === null ? undefined : prices[at];

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: say(at ?? last) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => onAt(Math.min(Math.max((at ?? last) + (e.nativeEvent.actionName === "increment" ? 1 : -1), 0), last))}
      pointerEvents={old ? "none" : "auto"}
      onTouchStart={start}
      onTouchMove={move}
      onTouchEnd={stop}
      onTouchCancel={stop}
      {...hold.panHandlers}
      style={{ height, marginHorizontal: -side }}
    >
      <Animated.View pointerEvents="none" style={{ opacity: settle.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }), transform: [{ scaleY: settle.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }) }], transformOrigin: "50% 100%" }}>
        <Drawing d={d} width={width} height={height} ink={ink} />
      </Animated.View>
      {/* The prices only come and go: writing keeps its shape. */}
      <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, opacity: settle }}>
        <T w="bold" size={15} center numberOfLines={1} style={[mark(prices.indexOf(hi)), { top: 7 }]}>
          {money(hi)}
        </T>
        {hi > lo ? (
          <T w="bold" size={15} center numberOfLines={1} style={[mark(prices.indexOf(lo)), { bottom: 11 }]}>
            {money(lo)}
          </T>
        ) : null}
      </Animated.View>
      {at !== null && price !== undefined ? (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: Math.min(Math.max(x(at), 12), width - 12) }}>
          <View style={{ position: "absolute", top: 0, bottom: 0, left: -1, width: 2, backgroundColor: ink, opacity: 0.35 }} />
          <View style={{ position: "absolute", top: y(price) - 12, left: -12, width: 24, height: 24, borderRadius: 12, borderWidth: 6, borderColor: ink, backgroundColor: onInk }} />
        </View>
      ) : null}
    </View>
  );
}

/** A price that doesn't move: a dollar coin's. */
export function FlatLine({ children }: { children: string }) {
  const { ink } = useGround();
  const { width, side } = useEdges();
  return (
    <View style={{ height: 104, marginHorizontal: -side, paddingHorizontal: side, justifyContent: "flex-end", paddingBottom: 22 }}>
      <View style={{ position: "absolute", left: 0, bottom: 0 }}>
        <Drawing d={`M0 ${TOP} H${width}`} width={width} height={104} ink={ink} />
      </View>
      <T w="bold" size={17}>
        {children}
      </T>
    </View>
  );
}

/** A small price line for the old trading screens, with the price a bet is on (`strike`) drawn across it. */
export function Sparkline({ values, color, height = 120, strike }: { values: number[]; color?: string; height?: number; strike?: number }) {
  const g = useGround();
  if (values.length < 2) {
    return (
      <View style={{ height, alignItems: "center", justifyContent: "center" }}>
        <T size={14} color={color ?? "faint"}>
          Collecting prices…
        </T>
      </View>
    );
  }
  const ink = color ?? g.ink;
  const low = Math.min(...values);
  const high = Math.max(...values);
  // The line floats in the middle, with a little room over and under it; a strike outside that is drawn at the edge.
  const pad = (high - low || high * 0.002 || 1) * 0.22;
  const y = (v: number) => Math.max(2, Math.min(98, 100 - ((v - low + pad) / (high - low + pad * 2)) * 100));
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * 100).toFixed(2)} ${y(v).toFixed(2)}`).join(" ");
  return (
    <Svg width="100%" height={height} viewBox="0 0 100 100" preserveAspectRatio="none">
      <Path d={`${d} V100 H0 Z`} fill={ink} opacity={0.16} />
      <Path d={d} fill="none" stroke={ink} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {strike !== undefined ? <Line x1={0} x2={100} y1={y(strike)} y2={y(strike)} stroke={ink} strokeWidth={1.5} strokeDasharray="4,4" opacity={0.6} vectorEffect="non-scaling-stroke" /> : null}
    </Svg>
  );
}
