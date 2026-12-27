import { Image, View } from "react-native";
import { useGround } from "./ground";
import { T } from "./type";

const LOGO: Record<string, number> = {
  USDC: require("../../assets/usdc.png"),
  USDSUI: require("../../assets/usdc.png"),
  SUI: require("../../assets/sui.png"),
};

/** The Sui droplet on white, with room around it (the file is the bare mark, edge to edge). */
const Droplet = ({ size }: { size: number }) => (
  <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}>
    <Image source={LOGO.SUI} style={{ width: size * 0.62, height: size * 0.62, resizeMode: "contain" }} />
  </View>
);

/**
 * A coin's picture. Sui Dollar (USDSUI) is a dollar on Sui, so it is the dollar
 * logo with a small Sui badge at its foot. `ring` is what it stands on, when
 * the badge or its neighbour has to stand out from it.
 */
export function CoinIcon({ symbol, size = 44, ring }: { symbol: string; size?: number; ring?: string }) {
  const g = useGround();
  if (symbol === "SUI") return <Droplet size={size} />;
  if (LOGO[symbol]) {
    const badge = Math.round(size * 0.46);
    return (
      <View style={{ width: size, height: size }}>
        <Image source={LOGO[symbol]} style={{ width: size, height: size, borderRadius: size / 2 }} />
        {symbol === "USDSUI" ? (
          <View style={{ position: "absolute", right: -3, bottom: -3, borderRadius: badge, padding: 2, backgroundColor: ring ?? g.paint }}>
            <Droplet size={badge} />
          </View>
        ) : null}
      </View>
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: g.muted, alignItems: "center", justifyContent: "center" }}>
      <T w="black" size={size * 0.3}>
        {symbol.slice(0, 3)}
      </T>
    </View>
  );
}
