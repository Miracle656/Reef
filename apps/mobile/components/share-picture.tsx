/**
 * The picture a paid cash-out is shared as, on the phone: one sentence in naira
 * on a dark ground with a blue glow rising from the bottom and the time it
 * took, huge and faint, cut off by the edge. It is laid out as ordinary views
 * and photographed, so the preview is the file that gets shared. Same design as
 * the web's (lib/share-picture.ts), at a third of its 1080-wide measurements.
 */
import { useRef, useState } from "react";
import { PixelRatio, Platform, Pressable, Text, useWindowDimensions, View } from "react-native";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import Svg, { Defs, Ellipse, G, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { cashout } from "@umbra/core";
import type { WalletTheme } from "@/lib/wallet-theme";
import { MONO } from "./ui";
import { Primary } from "./wallet-kit";

type Shape = "chat" | "status";

const WIDTH = 360;
const HEIGHT: Record<Shape, number> = { chat: 450, status: 640 };
const INK = "#f3f7f8";
const STRONG = "#7cfcd8";
const SOFT = "#9fb3bd";

/** The brand mark: one drop, turned four times. */
export function ReefMark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="-100 -100 200 200">
      {[0, 90, 180, 270].map((turn) => (
        <G key={turn} rotation={turn} originX={0} originY={0}>
          <Path d="M0,-98 C10,-80 38,-62 38,-40 A38 38 0 1 1 -38,-40 C-38,-62 -10,-80 0,-98 Z" fill="#18c2c2" />
        </G>
      ))}
    </Svg>
  );
}

/** `k` shrinks everything together on a screen narrower than the design. */
function Picture({ card, shape, k }: { card: cashout.ShareCard; shape: Shape; k: number }) {
  const w = WIDTH * k;
  const h = HEIGHT[shape] * k;
  const pad = 29 * k;
  const text = (size: number, color: string, family = "Expose") => ({ fontFamily: family, fontSize: size * k, color }) as const;
  return (
    <View style={{ width: w, height: h, backgroundColor: "#0e1116", overflow: "hidden" }}>
      <Svg width={w} height={h} style={{ position: "absolute" }}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#0a72e8" />
            <Stop offset="0.45" stopColor="#0b3566" />
            <Stop offset="1" stopColor="#0e1116" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width={w} height={h} fill="#0e1116" />
        <Ellipse cx={w * 0.3} cy={h * 1.08} rx={w * 1.1} ry={h * 0.82} fill="url(#glow)" />
      </Svg>
      <Text allowFontScaling={false} numberOfLines={1} style={{ ...text(shape === "status" ? 253 : 207, "rgba(255,255,255,0.075)", "Expose-Black"), position: "absolute", left: -15 * k, bottom: -(shape === "status" ? 62 : 50) * k, width: w * 2 }}>
        {card.mark}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: pad, paddingTop: pad }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 * k }}>
          <ReefMark size={17 * k} />
          <Text allowFontScaling={false} style={text(15, INK, "Expose-Black")}>
            ReeF
          </Text>
        </View>
        <Text allowFontScaling={false} style={text(11.5, SOFT)}>
          {card.day}
        </Text>
      </View>
      <View style={{ paddingHorizontal: pad, marginTop: (shape === "status" ? 132 : 47) * k }}>
        <Text allowFontScaling={false} adjustsFontSizeToFit numberOfLines={5} style={{ ...text(33, INK, "Expose-Bold"), lineHeight: 40 * k }}>
          {card.words.map((word, i) => (
            // a no-break space keeps a number beside its unit
            <Text key={i} style={word.strong ? { color: STRONG } : undefined}>
              {word.text.replace(/ /g, " ")}
              {i < card.words.length - 1 ? " " : ""}
            </Text>
          ))}
        </Text>
        <View style={{ height: 1, backgroundColor: "rgba(255,255,255,0.16)", marginTop: 20 * k, marginBottom: 14 * k }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          {card.facts.map(([label, value], i) => (
            <View key={label} style={{ alignItems: i === card.facts.length - 1 ? "flex-end" : "flex-start" }}>
              <Text allowFontScaling={false} style={text(10, SOFT)}>
                {label}
              </Text>
              <Text allowFontScaling={false} style={{ ...text(14.5, INK, "Expose-Bold"), marginTop: 2 * k }}>
                {value}
              </Text>
            </View>
          ))}
        </View>
        <Text allowFontScaling={false} style={{ ...text(10, SOFT, MONO), marginTop: 9 * k }}>
          {card.reference}
        </Text>
      </View>
      <Text allowFontScaling={false} style={{ ...text(11.5, INK, "Expose-Bold"), position: "absolute", right: pad, bottom: pad - 3 * k }}>
        intodreef.xyz
      </Text>
    </View>
  );
}

function Chip({ t, on, label, onPress }: { t: WalletTheme; on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress} style={{ paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999, backgroundColor: on ? t.ink : t.muted }}>
      <Text style={{ fontFamily: "Expose-Bold", fontSize: 12.5, color: on ? t.background : t.ink }}>{label}</Text>
    </Pressable>
  );
}

export function SharePicture({ t, order, onBack }: { t: WalletTheme; order: cashout.CashoutOrderView; onBack: () => void }) {
  const view = useRef<View>(null);
  const [shape, setShape] = useState<Shape>("chat");
  const [hideMoney, setHideMoney] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const screen = useWindowDimensions();
  const card = cashout.shareCardOf(order, { hideMoney });
  if (!card) return null;
  const k = Math.min(1, (screen.width - 32) / WIDTH);

  async function share() {
    setBusy(true);
    setError(null);
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error("This phone can't share pictures.");
      // 1080 pixels wide: Android takes pixels here, iOS takes points
      const unit = Platform.OS === "ios" ? PixelRatio.get() : 1;
      const uri = await captureRef(view, { format: "png", result: "tmpfile", width: 1080 / unit, height: (HEIGHT[shape] * 3) / unit });
      await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png" });
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith("This phone") ? e.message : "The picture couldn't be shared. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text onPress={onBack} style={{ fontFamily: "Expose-Bold", fontSize: 14, color: t.accent, paddingVertical: 8 }}>
          Back to receipt
        </Text>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Chip t={t} on={shape === "chat"} label="For a chat" onPress={() => setShape("chat")} />
          <Chip t={t} on={shape === "status"} label="For a status" onPress={() => setShape("status")} />
        </View>
      </View>
      <View style={{ alignSelf: "center", borderRadius: 18, overflow: "hidden" }}>
        {/* collapsable off: Android drops a plain view otherwise, and then there is nothing to photograph */}
        <View ref={view} collapsable={false}>
          <Picture card={card} shape={shape} k={k} />
        </View>
      </View>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: hideMoney }} onPress={() => setHideMoney((v) => !v)} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
        <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: hideMoney ? t.accent : t.faint, backgroundColor: hideMoney ? t.accent : "transparent", alignItems: "center", justifyContent: "center" }}>
          {hideMoney ? <Text style={{ color: "#fff", fontSize: 12, lineHeight: 14 }}>✓</Text> : null}
        </View>
        <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: t.ink }}>Hide my dollars and rate</Text>
      </Pressable>
      {error ? <Text style={{ fontSize: 13.5, color: t.danger }}>{error}</Text> : null}
      <Primary t={t} label="Share picture" busy={busy} onPress={() => void share()} />
    </View>
  );
}
