import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, View, type StyleProp, type ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";
import { claimLink } from "@umbra/core";
import { CARD_HEIGHT, CARD_WIDTH, DESIGNS, cardPieces, cardSvg, faded, onCard, type CardSays } from "@umbra/ui/claim-art";

let made = 0;

/**
 * A money link's card: the very drawing a chat will show, with this amount on
 * it. `bare` leaves out the writing, for a thumbnail. The markup is our own
 * drawing; no text anyone typed is in it (packages/ui/src/claim-art/poster.ts).
 */
export const ClaimCard = memo(function ClaimCard({ look, amount = "", used = false, bare = false, radius = 24, style }: { look: claimLink.LinkLook; amount?: string; used?: false | "collected" | "back"; bare?: boolean; radius?: number; style?: StyleProp<ViewStyle> }) {
  const id = useMemo(() => `c${++made}`, []);
  const svg = useMemo(() => {
    const design = used ? faded(DESIGNS[look.card]) : DESIGNS[look.card];
    const says: CardSays = bare ? null : used ? { line: used === "back" ? "Taken back" : "Already collected" } : look.surprise ? { line: "Open it to see how much" } : amount ? { amount } : null;
    return cardSvg(design, says, id, true);
  }, [look.card, look.surprise, amount, used, bare, id]);
  const title = claimLink.cardFor(look.card).title;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={used ? `${title}. ${used === "back" ? "Taken back" : "Already collected"}` : look.surprise || !amount ? title : `${title}: ${amount}`}
      style={[{ width: "100%", aspectRatio: CARD_WIDTH / CARD_HEIGHT, borderRadius: radius, overflow: "hidden" }, style]}
    >
      <SvgXml xml={svg} width="100%" height="100%" />
    </View>
  );
});

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
const HIDDEN = "Open it to see how much";

/** The card while its amount is being typed: only the amount is drawn again, the sheets stay as they are. */
export const TypedCard = memo(function TypedCard({ card, amount, style }: { card: claimLink.CardSlug; amount: string; style?: StyleProp<ViewStyle> }) {
  const id = useMemo(() => `t${++made}`, []);
  const still = useMemo(() => {
    const p = cardPieces(DESIGNS[card], { amount: "$0" }, id, true);
    return { ground: onCard(p.ground), sheets: onCard(p.top + p.bottom + p.notes) };
  }, [card, id]);
  const money = useMemo(() => onCard(cardPieces(DESIGNS[card], { amount }, `${id}m`, true).money), [card, amount, id]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${claimLink.cardFor(card).title}: ${amount}`} style={[{ aspectRatio: CARD_WIDTH / CARD_HEIGHT, borderRadius: 24, overflow: "hidden" }, style]}>
      {[still.ground, money, still.sheets].map((xml, i) => (
        <View key={i} style={FILL}>
          <SvgXml xml={xml} width="100%" height="100%" />
        </View>
      ))}
    </View>
  );
});

/**
 * The same card in its pieces. Going `open`, it parts and the money comes
 * forward; going `closed`, the two sheets come back together over it and it is
 * the very card a chat shows. It moves once, when it appears.
 */
export function MovingCard({ look, amount, to }: { look: claimLink.LinkLook; amount: string; to: "open" | "closed" }) {
  const id = useMemo(() => `m${++made}`, []);
  const [height, setHeight] = useState(0);
  const parted = useRef(new Animated.Value(to === "open" ? 0 : 1)).current;
  const pressed = useRef(new Animated.Value(1)).current;
  const layers = useMemo(() => {
    const p = cardPieces(DESIGNS[look.card], look.surprise ? { line: HIDDEN } : { amount }, id, true);
    return (["ground", "money", "top", "bottom", "notes"] as const).flatMap((name) => (p[name] ? [{ name, xml: onCard(p[name]) }] : []));
  }, [look.card, look.surprise, amount, id]);
  useEffect(() => {
    const go =
      to === "open"
        ? Animated.timing(parted, { toValue: 1, delay: 250, duration: 850, easing: Easing.bezier(0.3, 1.22, 0.4, 1), useNativeDriver: true })
        : Animated.sequence([
            Animated.timing(parted, { toValue: 0, delay: 450, duration: 500, easing: Easing.bezier(0.6, 0, 0.2, 1), useNativeDriver: true }),
            Animated.timing(pressed, { toValue: 0.965, duration: 170, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.timing(pressed, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          ]);
    go.start();
    return () => go.stop();
  }, [parted, pressed, to]);
  const by = (from: number, until: number) => parted.interpolate({ inputRange: [0, 1], outputRange: [from, until] });
  const moves = { ground: undefined, money: [{ scale: by(1, 1.6) }], top: [{ translateY: by(0, -height * 0.23) }], bottom: [{ translateY: by(0, height * 0.23) }], notes: [{ scale: by(1, 1.12) }] };
  const title = claimLink.cardFor(look.card).title;
  return (
    <Animated.View
      accessible
      accessibilityRole="image"
      accessibilityLabel={look.surprise ? title : `${title}: ${amount}`}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      style={{ width: "100%", aspectRatio: CARD_WIDTH / CARD_HEIGHT, borderRadius: 24, overflow: "hidden", transform: [{ scale: pressed }] }}
    >
      {layers.map((l) => (
        <Animated.View key={l.name} style={[FILL, moves[l.name] ? { transform: moves[l.name] } : null]}>
          <SvgXml xml={l.xml} width="100%" height="100%" />
        </Animated.View>
      ))}
    </Animated.View>
  );
}
