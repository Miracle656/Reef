import Svg, { G, Path, Rect } from "react-native-svg";
import { coloursOf } from "@umbra/ui/tones";
import { DROP } from "./kit/glyph";

/** A wallet's own picture: ReeF's mark in four colours that its address picks. It is there to look at, not to tell one address from another by. */
export function WalletMark({ address, size = 44, round = 74 }: { address: string; size?: number; /** its corners, on a side of 264 */ round?: number }) {
  const turned = (parseInt(address.slice(10, 12), 16) || 0) % 2 === 1;
  return (
    <Svg width={size} height={size} viewBox="-132 -132 264 264">
      <Rect x={-132} y={-132} width={264} height={264} rx={round} fill="#15151a" />
      <G rotation={turned ? 45 : 0}>
        {coloursOf(address).map((fill, i) => (
          <Path key={fill} d={DROP} fill={fill} rotation={i * 90} />
        ))}
      </G>
    </Svg>
  );
}
