/**
 * A cash-out's receipt on the phone: a paper slip that speaks naira, stamped
 * with where the money is. A paid one can be shared as a picture or a PDF. The words
 * come from `@umbra/core` `cashout.receiptOf`, the same as the web wallet's.
 */
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Linking, Text, View } from "react-native";
import Svg, { Line as SvgLine, Path } from "react-native-svg";
import { cashout, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { useArrival, useMotionAllowed } from "@/lib/motion";
import type { WalletTheme } from "@/lib/wallet-theme";
import { ReefMark, SharePicture } from "./share-picture";
import { MONO } from "./ui";
import { Primary } from "./wallet-kit";

const PAD = 22;

function Row({ t, label, value, sub, mono }: { t: WalletTheme; label: string; value: string; sub?: string; mono?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 8 }}>
      <Text style={{ fontSize: 14, color: t.faint }}>{label}</Text>
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        <Text style={{ fontFamily: mono ? MONO : "Expose-Bold", fontSize: 14, color: t.ink, textAlign: "right" }}>{value}</Text>
        {sub ? <Text style={{ fontSize: 12.5, color: t.faint, textAlign: "right" }}>{sub}</Text> : null}
      </View>
    </View>
  );
}

/** The dashed rule between the slip's parts (a one-sided dashed border doesn't draw on Android). */
function Dash({ t, width }: { t: WalletTheme; width: number }) {
  return (
    <Svg width={width} height={2} style={{ marginTop: 16, marginBottom: 8 }}>
      <SvgLine x1={0} y1={1} x2={width} y2={1} stroke={t.dark ? "rgba(255,255,255,0.14)" : "rgba(21,21,26,0.12)"} strokeWidth={2} strokeDasharray="6 4" />
    </Svg>
  );
}

/** The torn foot: paper with half circles bitten out of it. */
function Tear({ width, paper }: { width: number; paper: string }) {
  let edge = `M0 0H${width}V9`;
  for (let x = Math.floor(width / 18) * 18; x >= 0; x -= 18) edge += `L${Math.min(x + 17, width)} 9A8 8 0 0 0 ${x + 1} 9`;
  return (
    <Svg width={width} height={10}>
      <Path d={`${edge}L0 9Z`} fill={paper} />
    </Svg>
  );
}

/** When the stamp starts down, and how long it takes to land. */
const SLAM_AFTER = 550;
const SLAM = 350;

/** The stamp's fall (0 above the paper, 1 on it), the knock the paper takes, and the slow drift of the time behind. */
function useSlipMotion() {
  const moving = useMotionAllowed();
  const fall = useRef(new Animated.Value(moving ? 0 : 1)).current;
  const knock = useRef(new Animated.Value(0)).current;
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!moving) return fall.setValue(1);
    const step = (value: Animated.Value, toValue: number, duration: number, easing = Easing.inOut(Easing.sin)) => Animated.timing(value, { toValue, duration, easing, useNativeDriver: true });
    const slam = Animated.sequence([Animated.delay(SLAM_AFTER), step(fall, 1, SLAM, Easing.in(Easing.cubic)), step(knock, 1, 90), step(knock, 0, 160)]);
    const sway = Animated.loop(Animated.sequence([step(drift, 1, 7000), step(drift, 0, 7000)]));
    slam.start();
    sway.start();
    return () => {
      slam.stop();
      sway.stop();
    };
  }, [moving, fall, knock, drift]);
  return { moving, fall, knock, drift };
}

function Stamp({ receipt, dark, width, fall }: { receipt: cashout.Receipt; dark: boolean; width: number; fall: Animated.Value }) {
  const stamp = cashout.RECEIPT_STAMP;
  const color = cashout.RECEIPT_STAMP_COLORS[dark ? "dark" : "light"][receipt.tone];
  // never so far right that it runs off a narrow screen
  const centre = Math.min(width * stamp.x, width - 114);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: centre - 160,
        top: stamp.top - 60,
        width: 320,
        height: 120,
        alignItems: "center",
        justifyContent: "center",
        opacity: fall.interpolate({ inputRange: [0, 1], outputRange: [0, stamp.opacity] }),
        transform: [{ scale: fall.interpolate({ inputRange: [0, 1], outputRange: [2.6, 1] }) }],
      }}
    >
      <View style={{ transform: [{ rotate: `${stamp.tilt}deg` }], borderWidth: 1.5, borderColor: color, borderRadius: 13, padding: 2.5 }}>
        <View style={{ borderWidth: 5, borderColor: color, borderRadius: 10, paddingTop: 9, paddingBottom: 6, paddingLeft: 19, paddingRight: 13 }}>
          <Text allowFontScaling={false} style={{ fontFamily: "Expose-Black", fontSize: stamp.size, lineHeight: stamp.size * 1.1, letterSpacing: stamp.size * 0.14, color }}>
            {receipt.stamp}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}

function Slip({ t, order }: { t: WalletTheme; order: cashout.CashoutOrderView }) {
  const [width, setWidth] = useState(0);
  const r = cashout.receiptOf(order);
  const paper = t.dark ? "#1b1b20" : "#fffdf8";
  const inner = Math.max(width - PAD * 2, 0);
  const { moving, fall, knock, drift } = useSlipMotion();
  const counted = cashout.countUp(r.nairaWhole, cashout.easeOut(useArrival(moving)));
  return (
    // the room above is for the stamp, which hangs off the slip
    <Animated.View style={{ paddingTop: 12, transform: [{ translateY: knock.interpolate({ inputRange: [0, 1], outputRange: [0, 4] }) }] }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ backgroundColor: paper, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: PAD, paddingTop: 24, paddingBottom: 8 }}>
        {r.took ? (
          <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden", borderTopLeftRadius: 26, borderTopRightRadius: 26 }}>
            <Animated.Text
              allowFontScaling={false}
              numberOfLines={1}
              style={{
                position: "absolute",
                left: -10,
                bottom: -46,
                fontFamily: "Expose-Black",
                fontSize: 190,
                letterSpacing: -8,
                color: t.dark ? "rgba(77,162,255,0.13)" : "rgba(10,114,232,0.09)",
                transform: [
                  { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [0, 26] }) },
                  { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -12] }) },
                ],
              }}
            >
              {r.took.short}
            </Animated.Text>
          </View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <ReefMark size={18} />
            <Text style={{ fontFamily: "Expose-Black", fontSize: 15, color: t.ink }}>ReeF</Text>
          </View>
          <Text style={{ fontSize: 12.5, color: t.faint }}>{r.date}</Text>
        </View>
        <View style={{ marginTop: 28, alignItems: "center" }}>
          <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontFamily: "Expose-Black", fontSize: 44, color: t.ink }}>
            {counted}
            <Text style={{ fontSize: 22, color: t.faint }}>{r.nairaKobo}</Text>
          </Text>
          {r.note ? <Text style={{ fontSize: 13, lineHeight: 18, color: t.soft, textAlign: "center", marginTop: 8 }}>{r.note}</Text> : null}
        </View>
        <Dash t={t} width={inner} />
        <Row t={t} label="To" value={r.name} sub={`${r.bank} ${r.account}`} />
        <Row t={t} label={r.paidLabel} value={r.dollars} sub={r.rate} />
        <Row t={t} label="Network fee" value="Free" />
        <Dash t={t} width={inner} />
        <Row t={t} label="Reference" value={r.reference} mono />
        {width > 0 ? <Stamp receipt={r} dark={t.dark} width={width} fall={fall} /> : null}
      </View>
      {width > 0 ? <Tear width={width} paper={paper} /> : null}
    </Animated.View>
  );
}

export function CashoutReceipt({ t, order }: { t: WalletTheme; order: cashout.CashoutOrderView }) {
  const [sharing, setSharing] = useState(false);
  const r = cashout.receiptOf(order);

  // Only money that arrived is shareable.
  if (sharing && r.canShare) return <SharePicture t={t} order={order} onBack={() => setSharing(false)} />;

  return (
    <View style={{ gap: 12 }}>
      <Slip t={t} order={order} />
      {r.canShare ? <Primary t={t} label="Share" onPress={() => setSharing(true)} /> : null}
      {order.depositDigest && walletConfig ? (
        <Text onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, order.depositDigest!))} style={{ textAlign: "center", fontFamily: "Expose-Bold", fontSize: 13, color: t.faint, padding: 4 }}>
          View the transfer on Sui
        </Text>
      ) : null}
    </View>
  );
}
