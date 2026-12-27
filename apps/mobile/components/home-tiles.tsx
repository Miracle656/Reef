import { Image, View, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import QRCode from "react-native-qrcode-svg";
import type { Points } from "@/lib/sui-price";
import { ClaimCard } from "./claim-card";
import { Big, CoinIcon, Glyph, T, Tile, useGround } from "./kit";

/**
 * What else the wallet does, under its balance: a tile for each, in the colour
 * of the screen it opens (packages/ui/src/tones.ts), showing the real thing:
 * today's rate, today's price, the card a link opens on.
 */

const BANKS = [require("../assets/banks/058.png"), require("../assets/banks/100004.png"), require("../assets/banks/090405.png"), require("../assets/banks/090267.png"), require("../assets/banks/044.png")] as const;

type Go = { onPress: () => void; style?: ViewStyle; /** how wide it is inside */ room: number };

/** Cash out, with what a dollar is in naira right now. */
export function CashoutTile({ rate, line, room, ...go }: Go & { /** "₦1,462" */ rate: string | null; line: string }) {
  return (
    <Tile
      tone="cashout"
      name="Cash out"
      {...go}
      aside={
        <View style={{ flexDirection: "row", marginRight: -4, marginTop: -4 }}>
          {BANKS.map((logo, i) => (
            <View key={i} style={{ marginLeft: i ? -11 : 0, borderRadius: 23, padding: 3, backgroundColor: "#ff9d70" }}>
              <Image source={logo} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: "#fff" }} />
            </View>
          ))}
        </View>
      }
    >
      <View style={{ flexGrow: 1, justifyContent: "flex-end", paddingTop: 26 }}>
        <Big text={rate ?? "Naira"} max={170} room={room} />
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginTop: 6 }}>
          <T w="bold" size={16} lh={1.2} style={{ flex: 1 }}>
            {line}
          </T>
          <Glyph name="go" size={24} width={2.6} />
        </View>
      </View>
    </Tile>
  );
}

/** A small price line, with what is under it a shade darker. */
export function Spark({ points, height, bleed = 0 }: { points: Points; height: number; /** how far it runs out over the sides */ bleed?: number }) {
  const { ink } = useGround();
  if (points.length < 2) return null;
  const prices = points.map((p) => p[1]);
  const lo = Math.min(...prices);
  const span = Math.max(...prices) - lo || 1;
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"}${((i / (points.length - 1)) * 100).toFixed(1)} ${(3 + (1 - (p[1] - lo) / span) * 30).toFixed(1)}`).join(" ");
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: -bleed, right: -bleed, bottom: -bleed, height }}>
      <Svg width="100%" height="100%" viewBox="0 0 100 36" preserveAspectRatio="none">
        <Path d={`${d} V36 H0 Z`} fill={ink} opacity={0.13} />
        <Path d={d} fill="none" stroke={ink} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </Svg>
    </View>
  );
}

/** Swap, with SUI's price today and how it got there. */
export function SwapTile({ price, move, day, room, ...go }: Go & { /** "$3.4512" */ price: string | null; move: number | null; day: Points | undefined }) {
  return (
    <Tile tone="swap" name="Swap" {...go} line="SUI to dollars, and back">
      {day ? <Spark points={day} height={78} bleed={16} /> : null}
      <View style={{ flexGrow: 1, justifyContent: "flex-end", paddingTop: 18, paddingBottom: 60 }}>
        <Big text={price ?? "SUI"} max={104} room={room} />
        <T w="bold" size={14.5}>
          {price ? "SUI today" : "Swap to USDC"}
          {move !== null ? ` ${move >= 0 ? "+" : "−"}${Math.abs(move).toFixed(2)}%` : ""}
        </T>
      </View>
      {day ? null : (
        <View style={{ position: "absolute", left: 0, bottom: 0, flexDirection: "row" }}>
          <CoinIcon symbol="SUI" size={48} />
          <View style={{ marginLeft: -12 }}>
            <CoinIcon symbol="USDC" size={48} />
          </View>
        </View>
      )}
    </Tile>
  );
}

/** Money links, with the card one opens on. */
export function LinkTile({ room: _, ...go }: Go) {
  return (
    <Tile tone="link" name="Money links" {...go} line="Send money to anyone, in a chat. They don't need a wallet.">
      <View style={{ height: 104, marginTop: "auto" }}>
        <View style={{ position: "absolute", right: -40, bottom: -44, width: 238, transform: [{ rotate: "-9deg" }] }}>
          <ClaimCard look={{ card: "birthday", surprise: false }} bare radius={12} />
        </View>
      </View>
    </Tile>
  );
}

/** Add money, from a bank to dollars. */
export function AddTile({ room: _, ...go }: Go) {
  return (
    <Tile tone="add" name="Add money" {...go} line="Pay naira by bank transfer. Dollars land in this wallet.">
      <View style={{ marginTop: "auto", paddingTop: 22, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Image source={BANKS[2]} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "#fff" }} />
        <Glyph name="go" size={22} width={2.6} />
        <CoinIcon symbol="USDC" size={56} />
      </View>
    </Tile>
  );
}

/** Earn: dollars lent out, larger as they go. */
export function EarnTile({ room: _, ...go }: Go) {
  return (
    <Tile tone="earn" name="Earn" {...go} line="Lend your dollars on NAVI for a rate that moves.">
      <View style={{ marginTop: "auto", paddingTop: 22, flexDirection: "row", alignItems: "flex-end", gap: 5 }}>
        {[32, 46, 64].map((size) => (
          <CoinIcon key={size} symbol="USDC" size={size} />
        ))}
      </View>
    </Tile>
  );
}

/** Shop, with the sign for its counter. */
export function ShopTile({ room: _, ...go }: Go) {
  return (
    <Tile tone="shop" name="Shop" {...go} aside={null}>
      <T size={14.5} lh={1.27} style={{ marginTop: 8, maxWidth: "57%" }}>
        Sell and get paid in dollars. A page with your prices, a code for the counter, and every sale in one list.
      </T>
      <View style={{ marginTop: "auto", paddingTop: 16 }}>
        <Glyph name="go" size={24} width={2.6} />
      </View>
      <View style={{ position: "absolute", right: 18, bottom: -38, width: 128, borderRadius: 20, backgroundColor: "#fffdf8", padding: 12, alignItems: "center", transform: [{ rotate: "7deg" }] }}>
        <T w="black" size={14} style={{ marginBottom: 8 }}>
          Pay here
        </T>
        <QRCode value="https://intodreef.xyz" size={104} color="#15151a" backgroundColor="#fffdf8" />
      </View>
    </Tile>
  );
}
