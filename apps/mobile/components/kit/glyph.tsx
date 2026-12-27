import Svg, { Circle, G, Path } from "react-native-svg";
import { GLYPH } from "@umbra/ui/glyphs";
import { useGround } from "./ground";

export type GlyphName = keyof typeof GLYPH;

/** One of ReeF's signs, drawn with one stroke. */
export function Glyph({ name, size = 20, width = 2.4, color }: { name: GlyphName; size?: number; width?: number; color?: string }) {
  const g = useGround();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={GLYPH[name]} stroke={color ?? g.ink} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const line = { fill: "none", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Amounts shown, or hidden. */
export function Eye({ off, size = 21 }: { off: boolean; size?: number }) {
  const { ink } = useGround();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" stroke={ink} {...line} />
      <Circle cx={12} cy={12} r={3} stroke={ink} {...line} />
      {off ? <Path d="M4 4l16 16" stroke={ink} {...line} /> : null}
    </Svg>
  );
}

/** Light, or dark. */
export function SunMoon({ dark, size = 21 }: { dark: boolean; size?: number }) {
  const { ink } = useGround();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {dark ? (
        <>
          <Circle cx={12} cy={12} r={4} stroke={ink} {...line} />
          <Path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" stroke={ink} {...line} />
        </>
      ) : (
        <Path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" stroke={ink} {...line} />
      )}
    </Svg>
  );
}

/** One of the mark's four drops, pointing up from the centre (the same drawing as assets/brand and the web's components/reef-mark.tsx). */
export const DROP = "M0,-98 C10,-80 38,-62 38,-40 A38 38 0 1 1 -38,-40 C-38,-62 -10,-80 0,-98 Z";

/** ReeF's mark. */
export function ReefMark({ size = 34, color }: { size?: number; color?: string }) {
  const { ink } = useGround();
  return (
    <Svg width={size} height={size} viewBox="-100 -100 200 200" accessibilityLabel="ReeF">
      <G fill={color ?? ink}>
        {[0, 90, 180, 270].map((turn) => (
          <Path key={turn} d={DROP} transform={`rotate(${turn})`} />
        ))}
      </G>
    </Svg>
  );
}
