/**
 * Money received, as a picture: the amount over rising water with the sender
 * written on it. Positions are the web's (lib/share-picture.ts), on its
 * 1080 x 1350 page. The words and the waves come from `@umbra/core`.
 */
import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { cashout } from "@umbra/core";
import { HEIGHT, ReefMark, WIDTH } from "./share-picture";
import { MONO } from "./ui";

/** `k` shrinks everything together on a screen narrower than the design. */
export function ReceivedPicture({ card, tone, k }: { card: cashout.ReceivedCard; tone: cashout.SharePictureTone; k: number }) {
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
      <Svg width={w} height={h - u(tide.top)} viewBox={`0 0 ${tide.box.width} ${tide.box.height}`} preserveAspectRatio="none" style={{ position: "absolute", left: 0, bottom: 0 }}>
        {tide.waves.map(([outline, strength]) => (
          <Path key={outline} d={outline} fill={tide.color} opacity={strength} />
        ))}
      </Svg>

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
        {card.whole}
        <Text style={{ fontSize: u(112), color: colors.soft }}>{card.cents}</Text>
      </Text>
      <Text allowFontScaling={false} style={{ ...text(40, colors.soft), ...line(850, 40), textAlign: "center" }}>
        {card.coin}
      </Text>

      {card.from ? (
        <>
          <Text allowFontScaling={false} style={{ ...text(32, tide.ink), ...line(1128, 32) }}>
            From
          </Text>
          <Text allowFontScaling={false} adjustsFontSizeToFit numberOfLines={1} style={{ ...text(72, tide.ink, "Expose-Black"), ...line(1204, 72) }}>
            {card.from}
          </Text>
        </>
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
