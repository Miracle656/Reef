import { useRef, useState } from "react";
import { PixelRatio, Text, View, useWindowDimensions, type TextLayoutEvent } from "react-native";
import * as Sharing from "expo-sharing";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";
import { captureRef } from "react-native-view-shot";
import { cashout } from "@umbra/core";
import { ems } from "@umbra/ui/big-type";
import { touch } from "@/lib/touch";
import { Main, ReefMark, Sheet, Switch, T, Tabs, Wrong, useRoom, type FAMILY } from "./kit";

/**
 * The picture a paid cash-out is shared as: one sentence in naira on a dark
 * ground with a blue glow rising from the bottom and the time it took, huge
 * and faint, cut off by the edge. The web's own (apps/web/lib/share-picture.ts),
 * measure for measure, laid out in ordinary views and photographed. What it
 * says is decided in `@umbra/core`.
 */

type Shape = "chat" | "status";

/** Measures are the file's own pixels. */
const W = 1080;
const HEIGHT: Record<Shape, number> = { chat: 1350, status: 1920 };
const PAD = 88;
const ROOM = W - PAD * 2;
/** One of them on this phone, so the picture is laid out at the size it is shared in, on a cheap screen too. */
const PX = 1 / PixelRatio.get();

const GROUND = "#0e1116";
const INK = "#f3f7f8";
const STRONG = "#7cfcd8";
const SOFT = "#9fb3bd";

/** How far under the top of a line its letters stand, of their size, at a line height of 1.2. */
const FOOT = 0.95;

/** One line whose letters stand on `y`, as a canvas sets them. */
function Line({ y, size, x, right, w = "regular", color = SOFT, children }: { y: number; size: number; x?: number; right?: number; w?: keyof typeof FAMILY; color?: string; children: string }) {
  return (
    <T w={w} size={size * PX} lh={1.2} track={0} color={color} allowFontScaling={false} numberOfLines={1} style={{ position: "absolute", lineHeight: size * 1.2 * PX, top: (y - size * FOOT) * PX, ...(right === undefined ? { left: (x ?? PAD) * PX } : { right: right * PX }) }}>
      {children}
    </T>
  );
}

function Picture({ card, shape }: { card: cashout.ShareCard; shape: Shape }) {
  const H = HEIGHT[shape];
  // A long name is set smaller, so the sentence keeps to its space.
  const [size, setSize] = useState(() => Math.max(52, Math.min(100, Math.floor(ROOM / Math.max(...card.words.map((word) => ems(word.text)))))));
  const fit = (e: TextLayoutEvent) => {
    if (e.nativeEvent.lines.length > 4) setSize((s) => Math.max(52, s - 6));
  };
  const mark = shape === "status" ? 760 : 620;
  const last = card.facts.length - 1;
  return (
    <View style={{ width: W * PX, height: H * PX, overflow: "hidden", backgroundColor: GROUND }}>
      {/* a little larger than the picture: a phone rounds a drawing's size down, which left a line at the edge */}
      <Svg width={(W + 8) * PX} height={(H + 8) * PX} viewBox={`0 0 ${W + 8} ${H + 8}`} style={{ position: "absolute" }}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#0a72e8" />
            <Stop offset="0.45" stopColor="#0b3566" />
            <Stop offset="1" stopColor={GROUND} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx={W * 0.3} cy={H * 1.08} rx={W * 1.1} ry={H * 0.82} fill="url(#glow)" />
      </Svg>
      <T w="black" size={mark * PX} lh={1.2} track={0} color="rgba(255,255,255,0.075)" allowFontScaling={false} numberOfLines={1} ellipsizeMode="clip" style={{ position: "absolute", left: -44 * PX, top: (H + 70 - mark * FOOT) * PX, width: W * 2 * PX }}>
        {card.mark}
      </T>

      <View style={{ position: "absolute", left: PAD * PX, top: PAD * PX }}>
        <ReefMark size={48 * PX} color="#18c2c2" />
      </View>
      <Line x={PAD + 64} y={PAD + 39} size={44} w="black" color={INK}>
        ReeF
      </Line>
      <Line right={PAD} y={PAD + 36} size={34}>
        {card.day}
      </Line>

      <View style={{ position: "absolute", left: 0, top: ((shape === "status" ? 600 : 345) - size * FOOT) * PX, width: W * PX }}>
        <T w="bold" size={size * PX} lh={1.2} track={0} color={INK} allowFontScaling={false} onTextLayout={fit} style={{ lineHeight: size * 1.2 * PX, marginLeft: PAD * PX, width: ROOM * PX }}>
          {card.words.map((word, i) => (
            // a no-break space keeps a number beside its unit
            <Text key={i} style={word.strong ? { color: STRONG } : undefined}>
              {word.text.replace(/ /g, "\u00a0") + (i < card.words.length - 1 ? " " : "")}
            </Text>
          ))}
        </T>
        <View style={{ height: 2 * PX, marginTop: (110 - size * (1.2 - FOOT)) * PX, marginHorizontal: PAD * PX, backgroundColor: "rgba(255,255,255,0.16)" }} />
        {/* the facts, measured from that line */}
        <View style={{ height: 220 * PX }}>
          {card.facts.flatMap(([label, value], i) => [
            <Line key={label} y={66} size={30} x={PAD + i * 340} right={i === last ? PAD : undefined}>
              {label}
            </Line>,
            <Line key={`${label} is`} y={124} size={44} w="bold" color={INK} x={PAD + i * 340} right={i === last ? PAD : undefined}>
              {value}
            </Line>,
          ])}
          <Line y={196} size={30} w="mono">
            {card.reference}
          </Line>
        </View>
      </View>
      <Line right={PAD} y={H - PAD + 10} size={34} w="bold" color={INK}>
        intodreef.xyz
      </Line>
    </View>
  );
}

/** The picture, before it goes: its shape, whether the dollars are on it, and the phone's own share sheet. */
export function SharePicture({ order, open, onClose }: { order: cashout.CashoutOrderView; open: boolean; onClose: () => void }) {
  const picture = useRef<View>(null);
  const { height } = useWindowDimensions();
  const room = useRoom();
  const [shape, setShape] = useState<Shape>("chat");
  const [hideMoney, setHideMoney] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const card = cashout.shareCardOf(order, { hideMoney });
  // Only money that arrived can be shown to anybody.
  if (!card) return null;
  // As tall as leaves the switch and the button in sight, and as tall in both shapes.
  const tall = Math.max(280, Math.min(height * 0.92 - 372, room * (HEIGHT.chat / W)));
  const scale = tall / (HEIGHT[shape] * PX);

  async function share() {
    setBusy(true);
    setError(null);
    try {
      if (!(await Sharing.isAvailableAsync())) return setError("This phone can't share pictures.");
      const uri = await captureRef(picture, { format: "png", result: "tmpfile", fileName: `reef-${card!.reference.toLowerCase()}-` });
      await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png" });
    } catch {
      touch.wrong();
      setError("The picture couldn't be shared. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      tone="cashout"
      title="Share it"
      top={
        <>
          <Tabs
            label="Picture size"
            value={shape}
            onChange={setShape}
            options={[
              { value: "chat", show: "For a chat" },
              { value: "status", show: "For a status" },
            ]}
          />
          <View accessible accessibilityRole="image" accessibilityLabel={card.words.map((word) => word.text).join(" ")} style={{ alignSelf: "center", marginTop: 14, width: W * PX * scale, height: tall, borderRadius: 24, overflow: "hidden" }}>
            {/* What is seen is the file itself, shown smaller. */}
            <View style={{ width: W * PX, height: HEIGHT[shape] * PX, transform: [{ scale }], transformOrigin: "0% 0%" }}>
              {/* collapsable off: Android drops a plain view otherwise, and then there is nothing to photograph */}
              <View ref={picture} collapsable={false}>
                <Picture card={card} shape={shape} />
              </View>
            </View>
          </View>
        </>
      }
      foot={
        <>
          {error ? <Wrong>{error}</Wrong> : null}
          <Main icon="share" label="Share picture" busy={busy} onPress={() => void share()} />
        </>
      }
    >
      <Switch on={hideMoney} onChange={setHideMoney} title="Hide my dollars and rate" />
    </Sheet>
  );
}
