/**
 * Sharing a receipt's picture from the phone. A picture is laid out as ordinary
 * views and photographed, so the preview is what gets shared, as an image or as
 * a PDF. Same designs and colours as the web's (lib/share-picture.ts), at a
 * third of its 1080-wide measurements. The cash-out's picture is here: one
 * sentence in naira with the reef colour rising from the bottom and the time it
 * took, huge and faint. Money received is in received-picture.tsx.
 */
import { useRef, useState, type ReactNode } from "react";
import { PixelRatio, Platform, Pressable, Text, useWindowDimensions, View } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import Svg, { Defs, Ellipse, G, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { fromBase64 } from "@mysten/sui/utils";
import { cashout } from "@umbra/core";
import type { WalletTheme } from "@/lib/wallet-theme";
import { MONO } from "./ui";
import { Primary } from "./wallet-kit";

type Format = "image" | "pdf";

export const WIDTH = 360;
export const HEIGHT = 450;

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
function Picture({ card, tone, k }: { card: cashout.ShareCard; tone: cashout.SharePictureTone; k: number }) {
  const colors = cashout.SHARE_PICTURE[tone];
  const w = WIDTH * k;
  const h = HEIGHT * k;
  const pad = 29 * k;
  const text = (size: number, color: string, family = "Expose") => ({ fontFamily: family, fontSize: size * k, color }) as const;
  return (
    <View style={{ width: w, height: h, backgroundColor: colors.ground, overflow: "hidden" }}>
      <Svg width={w} height={h} style={{ position: "absolute" }}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={colors.glow[0]} />
            <Stop offset="0.45" stopColor={colors.glow[1]} />
            <Stop offset="1" stopColor={colors.ground} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width={w} height={h} fill={colors.ground} />
        <Ellipse cx={w * 0.3} cy={h * 1.08} rx={w * 1.1} ry={h * 0.82} fill="url(#glow)" />
      </Svg>
      <Text allowFontScaling={false} numberOfLines={1} style={{ ...text(207, colors.mark, "Expose-Black"), position: "absolute", left: -15 * k, bottom: -50 * k, width: w * 2 }}>
        {card.mark}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: pad, paddingTop: pad }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 * k }}>
          <ReefMark size={17 * k} />
          <Text allowFontScaling={false} style={text(15, colors.ink, "Expose-Black")}>
            ReeF
          </Text>
        </View>
        <Text allowFontScaling={false} style={text(11.5, colors.soft)}>
          {card.day}
        </Text>
      </View>
      <View style={{ paddingHorizontal: pad, marginTop: 47 * k }}>
        <Text allowFontScaling={false} adjustsFontSizeToFit numberOfLines={5} style={{ ...text(33, colors.ink, "Expose-Bold"), lineHeight: 40 * k }}>
          {card.words.map((word, i) => (
            // a no-break space keeps a number beside its unit
            <Text key={i} style={word.strong ? { color: colors.strong } : undefined}>
              {word.text.replace(/ /g, " ")}
              {i < card.words.length - 1 ? " " : ""}
            </Text>
          ))}
        </Text>
        <View style={{ height: 1, backgroundColor: colors.rule, marginTop: 20 * k, marginBottom: 14 * k }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          {card.facts.map(([label, value], i) => (
            <View key={label} style={{ alignItems: i === card.facts.length - 1 ? "flex-end" : "flex-start" }}>
              <Text allowFontScaling={false} style={text(10, colors.soft)}>
                {label}
              </Text>
              <Text allowFontScaling={false} style={{ ...text(14.5, colors.ink, "Expose-Bold"), marginTop: 2 * k }}>
                {value}
              </Text>
            </View>
          ))}
        </View>
        <Text allowFontScaling={false} style={{ ...text(10, colors.soft, MONO), marginTop: 9 * k }}>
          {card.reference}
        </Text>
      </View>
      <Text allowFontScaling={false} style={{ ...text(11.5, colors.ink, "Expose-Bold"), position: "absolute", right: pad, bottom: pad - 3 * k }}>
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

/** A picture with the choices a person has about it (light or dark, image or PDF, one thing to hide) and the button that shares it. */
export function ShareSheet({
  t,
  fileStem,
  hide,
  waiting = false,
  children,
}: {
  t: WalletTheme;
  fileStem: string;
  hide: { label: string; checked: boolean; onChange: (next: boolean) => void };
  /** something the picture will say is still being looked up */
  waiting?: boolean;
  /** `still` is asked for while the picture is photographed: nothing may be part way */
  children: (tone: cashout.SharePictureTone, k: number, still: boolean) => ReactNode;
}) {
  const view = useRef<View>(null);
  /** the picture follows the app's theme until the person picks one for it */
  const [picked, setPicked] = useState<cashout.SharePictureTone | null>(null);
  const tone = picked ?? (t.dark ? "dark" : "light");
  const [format, setFormat] = useState<Format>("image");
  const [busy, setBusy] = useState(false);
  const [still, setStill] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const screen = useWindowDimensions();
  const k = Math.min(1, (screen.width - 32) / WIDTH);

  async function share() {
    setBusy(true);
    setError(null);
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error("This phone can't share files.");
      // let the picture come to rest and be laid out that way before the photograph
      setStill(true);
      await new Promise((resolve) => setTimeout(resolve, 120));
      // 1080 pixels wide: Android takes pixels here, iOS takes points
      const unit = Platform.OS === "ios" ? PixelRatio.get() : 1;
      const size = { width: 1080 / unit, height: (HEIGHT * 3) / unit };
      if (format === "image") {
        const uri = await captureRef(view, { format: "png", result: "tmpfile", ...size });
        await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png" });
      } else {
        const jpeg = await captureRef(view, { format: "jpg", quality: 0.95, result: "base64", ...size });
        const file = new File(Paths.cache, `reef-${fileStem.toLowerCase()}.pdf`);
        file.create({ overwrite: true });
        // Android wraps long base64 in lines
        file.write(cashout.pdfOfPicture(fromBase64(jpeg.replace(/\s/g, ""))));
        await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
      }
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith("This phone") ? e.message : "The receipt couldn't be shared. Try again.");
    } finally {
      setStill(false);
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Picture theme" style={{ flexDirection: "row", gap: 6 }}>
          <Chip t={t} on={tone === "light"} label="Light" onPress={() => setPicked("light")} />
          <Chip t={t} on={tone === "dark"} label="Dark" onPress={() => setPicked("dark")} />
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel="File type" style={{ flexDirection: "row", gap: 6 }}>
          <Chip t={t} on={format === "image"} label="Image" onPress={() => setFormat("image")} />
          <Chip t={t} on={format === "pdf"} label="PDF" onPress={() => setFormat("pdf")} />
        </View>
      </View>
      <View style={{ alignSelf: "center", borderRadius: 18, overflow: "hidden" }}>
        {/* collapsable off: Android drops a plain view otherwise, and then there is nothing to photograph */}
        <View ref={view} collapsable={false}>
          {children(tone, k, still)}
        </View>
      </View>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: hide.checked }} onPress={() => hide.onChange(!hide.checked)} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
        <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: hide.checked ? t.accent : t.faint, backgroundColor: hide.checked ? t.accent : "transparent", alignItems: "center", justifyContent: "center" }}>
          {hide.checked ? <Text style={{ color: "#fff", fontSize: 12, lineHeight: 14 }}>✓</Text> : null}
        </View>
        <Text style={{ fontFamily: "Expose-Bold", fontSize: 13.5, color: t.ink }}>{hide.label}</Text>
      </Pressable>
      {error ? <Text style={{ fontSize: 13.5, color: t.danger }}>{error}</Text> : null}
      <Primary t={t} label={format === "pdf" ? "Share PDF" : "Share picture"} busy={busy} disabled={waiting} onPress={() => void share()} />
    </View>
  );
}

export function SharePicture({ t, order, onBack }: { t: WalletTheme; order: cashout.CashoutOrderView; onBack: () => void }) {
  const [hideMoney, setHideMoney] = useState(false);
  const card = cashout.shareCardOf(order, { hideMoney });
  if (!card) return null;

  return (
    <View style={{ gap: 12 }}>
      <Text onPress={onBack} style={{ alignSelf: "flex-start", fontFamily: "Expose-Bold", fontSize: 14, color: t.accent, paddingVertical: 8 }}>
        Back to receipt
      </Text>
      <ShareSheet t={t} fileStem={card.reference} hide={{ label: "Hide my dollars and rate", checked: hideMoney, onChange: setHideMoney }}>
        {(tone, k) => <Picture card={card} tone={tone} k={k} />}
      </ShareSheet>
    </View>
  );
}
