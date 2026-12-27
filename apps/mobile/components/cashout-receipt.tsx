import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Linking, View } from "react-native";
import Svg, { Line, Path } from "react-native-svg";
import { cashout, wallet } from "@umbra/core";
import { walletConfig } from "@/lib/config";
import { Big, Main, Quiet, ReefMark, Sheet, T, useGround, useRoom } from "./kit";
import { SharePicture } from "./share-picture";

/**
 * A cash-out's receipt: a paper slip that speaks naira, stamped with where the
 * money is. It lies on cash-out's colour, so it is paper in the dark too. The
 * words come from `@umbra/core` `cashout.receiptOf`, the same as the web's.
 */

const PAPER = "#fffdf8";
const PAD = 22;
/** No wider than a slip of paper looks right. */
const WIDEST = 400;

function Row({ label, value, sub, mono = false }: { label: string; value: string; sub?: string; mono?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 18, paddingVertical: 7 }}>
      <T size={15} color="faint">
        {label}
      </T>
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        <T w={mono ? "monoBold" : "bold"} size={15.5} style={{ textAlign: "right" }}>
          {value}
        </T>
        {sub ? (
          <T size={13.5} color="faint" style={{ textAlign: "right" }}>
            {sub}
          </T>
        ) : null}
      </View>
    </View>
  );
}

/** The dashed line between the slip's parts (a border dashed on one side doesn't draw on Android). */
function Dash({ width }: { width: number }) {
  const g = useGround();
  return (
    <Svg width={width} height={2} style={{ marginTop: 14, marginBottom: 7 }}>
      <Line x1={0} y1={1} x2={width} y2={1} stroke={g.border} strokeWidth={2} strokeDasharray="6 4" />
    </Svg>
  );
}

/** The torn foot: paper with half circles bitten out of it. */
function Tear({ width }: { width: number }) {
  const bites = Math.round(width / 18);
  const each = width / bites;
  let edge = `M0 0H${width}V9`;
  for (let i = bites - 1; i >= 0; i--) edge += `L${(i * each + each - 1).toFixed(2)} 9A${(each / 2 - 1).toFixed(2)} 8 0 0 0 ${(i * each + 1).toFixed(2)} 9`;
  return (
    <Svg width={width} height={10}>
      <Path d={`${edge}L0 9Z`} fill={PAPER} />
    </Svg>
  );
}

/** Where the money is, across the slip's corner. A new one comes down on the paper. */
function Stamp({ receipt, width }: { receipt: cashout.Receipt; width: number }) {
  const { x, top, size, tilt, opacity } = cashout.RECEIPT_STAMP;
  const color = cashout.RECEIPT_STAMP_COLORS.light[receipt.tone];
  const at = useRef(new Animated.Value(1)).current;
  const was = useRef(receipt.stamp);
  useEffect(() => {
    if (was.current === receipt.stamp) return;
    was.current = receipt.stamp;
    at.setValue(1.7);
    Animated.spring(at, { toValue: 1, speed: 22, bounciness: 7, useNativeDriver: true }).start();
  }, [at, receipt.stamp]);
  // never so far right that it runs off a narrow screen
  const centre = Math.min(width * x, width - 114);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: centre - 160, top: top - 60, width: 320, height: 120, alignItems: "center", justifyContent: "center", opacity }}>
      <Animated.View style={{ transform: [{ rotate: `${tilt}deg` }, { scale: at }], borderWidth: 1.5, borderColor: color, borderRadius: 13, padding: 2.5 }}>
        <View style={{ borderWidth: 5, borderColor: color, borderRadius: 10, paddingTop: 9, paddingBottom: 6, paddingLeft: 19, paddingRight: 13 }}>
          <T w="black" size={size} lh={1.1} track={0.14} color={color} allowFontScaling={false}>
            {receipt.stamp}
          </T>
        </View>
      </Animated.View>
    </View>
  );
}

export function Slip({ order }: { order: cashout.CashoutOrderView }) {
  const width = Math.min(useRoom(), WIDEST);
  const inner = width - PAD * 2;
  const r = cashout.receiptOf(order);
  const corners = { borderTopLeftRadius: 28, borderTopRightRadius: 28 };
  return (
    // the room above is for the stamp, which hangs off the slip
    <View style={{ width, alignSelf: "center", paddingTop: 10 }}>
      <View style={{ ...corners, backgroundColor: PAPER, paddingHorizontal: PAD, paddingTop: 22, paddingBottom: 6 }}>
        {r.took ? (
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ ...corners, position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden" }}>
            <T w="black" size={190} lh={1} track={-0.05} color="rgba(10,114,232,0.09)" allowFontScaling={false} numberOfLines={1} style={{ position: "absolute", left: 6, bottom: -34 }}>
              {r.took.short}
            </T>
          </View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <ReefMark size={20} color="#18c2c2" />
            <T w="black" size={17} maxFontSizeMultiplier={1}>
              ReeF
            </T>
          </View>
          <T size={13.5} color="faint" maxFontSizeMultiplier={1.1}>
            {r.date}
          </T>
        </View>
        <View style={{ marginTop: 26, alignItems: "center" }}>
          <Big text={r.nairaWhole} small={r.nairaKobo} max={92} room={inner} />
          {r.note ? (
            <T size={15.5} color="soft" center style={{ marginTop: 8 }}>
              {r.note}
            </T>
          ) : null}
        </View>
        <Dash width={inner} />
        <Row label="To" value={r.name} sub={`${r.bank} ${r.account}`} />
        <Row label={r.paidLabel} value={r.dollars} sub={r.rate} />
        <Dash width={inner} />
        <Row label="Reference" value={r.reference} mono />
        <Stamp receipt={r} width={width} />
      </View>
      <Tear width={width} />
    </View>
  );
}

/** What can be done with a receipt: a paid one is passed on as a picture, and the dollars' own transfer can be looked up by anybody. */
export function ReceiptFoot({ order, digest = order.depositDigest, children }: { order: cashout.CashoutOrderView; /** the transfer, when the list it was opened from knows it */ digest?: string | null; children?: ReactNode }) {
  const [sharing, setSharing] = useState(false);
  return (
    <>
      {children}
      {cashout.receiptOf(order).canShare ? <Main icon="share" label="Share" onPress={() => setSharing(true)} /> : null}
      {digest && walletConfig ? <Quiet icon="out" label="View the transfer on Sui" onPress={() => void Linking.openURL(wallet.explorerTxUrl(walletConfig!.network, digest))} /> : null}
      <SharePicture order={order} open={sharing} onClose={() => setSharing(false)} />
    </>
  );
}

/** The receipt as a pop-up, over the screen it belongs to. */
export function ReceiptSheet({ order, onClose }: { order: cashout.CashoutOrderView | null; onClose: () => void }) {
  // The slip is still there while the pop-up goes down.
  const last = useRef(order);
  if (order) last.current = order;
  const shown = last.current;
  return <Sheet open={order !== null} onClose={onClose} tone="cashout" title="Receipt" top={shown ? <Slip order={shown} /> : null} foot={shown ? <ReceiptFoot key={shown.id} order={shown} /> : undefined} />;
}
