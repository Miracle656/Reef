/**
 * Money received, as a picture: the amount over rising water with the sender
 * written on it. Positions are the web's (lib/share-picture.ts), on its
 * 1080 x 1350 page. The words and the waves come from `@umbra/core`.
 *
 * On screen it is alive (the water rises and rolls, a fish crosses, the amount
 * counts up). `still` draws the picture at rest, which is what gets shared.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { cashout } from "@umbra/core";
import { useArrival, useMotionAllowed, useOnScreen } from "@/lib/motion";
import { Bubble, Fish } from "./sea-life";
import { HEIGHT, ReefMark, WIDTH } from "./share-picture";
import { MONO } from "./ui";

/** 0 to 1 and round again, for as long as it is mounted. */
function useLoop(ms: number, back: boolean) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const to = (toValue: number) => Animated.timing(value, { toValue, duration: ms, easing: back ? Easing.inOut(Easing.sin) : Easing.linear, useNativeDriver: true });
    const loop = Animated.loop(back ? Animated.sequence([to(1), to(0)]) : to(1));
    loop.start();
    return () => loop.stop();
  }, [value, ms, back]);
  return value;
}

/** Slides its contents to and fro. */
function Roll({ ms, by, up, children }: { ms: number; by: number; up: number; children: ReactNode }) {
  const t = useLoop(ms, true);
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [-by, by] });
  const translateY = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-up, up, -up] });
  return <Animated.View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, transform: [{ translateX }, { translateY }] }}>{children}</Animated.View>;
}

/** The fish in the water: across and back for good. */
function Crossing({ width, top, size, bob }: { width: number; top: number; size: number; bob: number }) {
  const trip = useLoop(24_000, false);
  const up = useLoop(2400, true);
  const off = size * 2.6;
  const translateX = trip.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-off, width, -off] });
  // turns round at each end
  const scaleX = trip.interpolate({ inputRange: [0, 0.499, 0.501, 1], outputRange: [1, 1, -1, -1] });
  const translateY = up.interpolate({ inputRange: [0, 1], outputRange: [-bob, bob] });
  return (
    <Animated.View style={{ position: "absolute", left: 0, top, transform: [{ translateX }, { translateY }, { scaleX }] }}>
      <Fish size={size} color="#ffd166" />
    </Animated.View>
  );
}

/** Rides the water. */
function Bob({ by, children }: { by: number; children: ReactNode }) {
  const t = useLoop(1850, true);
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [-by, by] });
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, transform: [{ translateY }] }}>
      {children}
    </Animated.View>
  );
}

/** The sender: bobbing while the picture moves, laid flat when it is still. */
function Riding({ moving, by, children }: { moving: boolean; by: number; children: ReactNode }) {
  return moving ? <Bob by={by}>{children}</Bob> : <>{children}</>;
}

/** `k` shrinks everything together on a screen narrower than the design. */
export function ReceivedPicture({ card, tone, k, still }: { card: cashout.ReceivedCard; tone: cashout.SharePictureTone; k: number; still: boolean }) {
  const allowed = useMotionAllowed();
  const onScreen = useOnScreen();
  const moving = allowed && onScreen && !still;
  const arrival = useArrival(allowed);
  const arrived = still ? 1 : cashout.easeOut(arrival);
  const colors = cashout.SHARE_PICTURE[tone];
  const tide = cashout.TIDE;
  /** the web's pixels, on this screen */
  const u = (n: number) => (n * k) / 3;
  const w = WIDTH * k;
  const h = HEIGHT * k;
  const text = (size: number, color: string, family = "Expose") => ({ fontFamily: family, fontSize: u(size), color }) as const;
  /** one line of text placed by where the web draws its baseline */
  const line = (baseline: number, size: number) => ({ position: "absolute", top: u(baseline - size * 0.93), left: u(88), right: u(88), lineHeight: u(size * 1.2) }) as const;

  return (
    <View style={{ width: w, height: h, backgroundColor: colors.ground, overflow: "hidden" }}>
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: h - u(tide.top), transform: [{ translateY: (1 - arrived) * u(340) }] }}>
        {tide.waves.map(([outline, strength], i) => {
          // wider than the page while it rolls, so no edge shows
          const extra = moving ? w * 0.08 : 0;
          const wave = (
            <Svg width={w + extra * 2} height={h - u(tide.top) + u(16)} viewBox={`0 0 ${tide.box.width} ${tide.box.height}`} preserveAspectRatio="none" style={{ position: "absolute", left: -extra, top: 0 }}>
              <Path d={outline} fill={tide.color} opacity={strength} />
            </Svg>
          );
          if (!moving) return <View key={outline} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>{wave}</View>;
          return (
            <Roll key={outline} ms={[4500, 2900, 2100][i]!} by={u(70) * (i === 1 ? -1 : 1)} up={u(14)}>
              {wave}
            </Roll>
          );
        }).flatMap((wave, i) => (moving && i === 1 ? [wave, <Crossing key="fish" width={w} top={u(1000 - tide.top) - u(31)} size={u(34)} bob={u(28)} />] : [wave]))}
      </View>
      {moving ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, top: u(1060), width: w, height: h - u(1060), overflow: "hidden" }}>
          {Array.from({ length: 9 }, (_, i) => (
            <Bubble key={i} width={w} height={h - u(1060)} color="#eafffb" scale={k * 0.8} />
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: u(88), paddingTop: u(88) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: u(18) }}>
          <ReefMark size={u(51)} />
          <Text allowFontScaling={false} style={text(45, colors.ink, "Expose-Black")}>
            ReeF
          </Text>
        </View>
        <Text allowFontScaling={false} style={text(34, colors.soft)}>
          {card.date}
        </Text>
      </View>

      <Text allowFontScaling={false} style={{ ...text(40, colors.soft), ...line(440, 40), textAlign: "center" }}>
        Money came in
      </Text>
      <Text allowFontScaling={false} adjustsFontSizeToFit numberOfLines={1} style={{ ...text(312, colors.ink, "Expose-Black"), ...line(750, 312), textAlign: "center" }}>
        {cashout.countUp(card.whole, arrived)}
        <Text style={{ fontSize: u(112), color: colors.soft }}>{card.cents}</Text>
      </Text>
      <Text allowFontScaling={false} style={{ ...text(40, colors.soft), ...line(850, 40), textAlign: "center" }}>
        {card.coin}
      </Text>

      {card.from ? (
        <Riding moving={moving} by={u(9)}>
          <Text allowFontScaling={false} style={{ ...text(32, tide.ink), ...line(1128, 32) }}>
            From
          </Text>
          <Text allowFontScaling={false} adjustsFontSizeToFit numberOfLines={1} style={{ ...text(72, tide.ink, "Expose-Black"), ...line(1204, 72) }}>
            {card.from}
          </Text>
        </Riding>
      ) : null}
      {card.reference ? (
        <Text allowFontScaling={false} style={{ ...text(28, tide.ink, MONO), ...line(1282, 28) }}>
          {card.reference}
        </Text>
      ) : null}
      <Text allowFontScaling={false} style={{ ...text(34, tide.ink, "Expose-Bold"), ...line(1282, 34), textAlign: "right" }}>
        intodreef.xyz
      </Text>
    </View>
  );
}
