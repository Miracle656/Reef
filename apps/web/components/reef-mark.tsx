import { useId } from "react";

/** One of the mark's four drops, pointing up from the centre. */
export const DROP = "M0,-98 C10,-80 38,-62 38,-40 A38 38 0 1 1 -38,-40 C-38,-62 -10,-80 0,-98 Z";

/**
 * ReeF's mark from the brand kit: four drops turned around a centre. The same
 * drawing as apps/mobile/assets/brand/reef-mark-*.svg, inline so it is sharp at
 * any size. `tone` is the brand's "ocean" gradient, plain white (on colour), or
 * whatever the text colour is.
 */
export function ReefMark({ size = 40, tone = "ocean", className = "" }: { size?: number; tone?: "ocean" | "white" | "current"; className?: string }) {
  const id = useId();
  const fill = tone === "ocean" ? `url(#${id})` : tone === "white" ? "#ffffff" : "currentColor";
  return (
    <svg width={size} height={size} viewBox="-100 -100 200 200" className={className} role="img" aria-label="ReeF">
      {tone === "ocean" ? (
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0.9" y2="1">
            <stop offset="0" stopColor="#7CFCD8" />
            <stop offset="0.5" stopColor="#18C2C2" />
            <stop offset="1" stopColor="#0A84FF" />
          </linearGradient>
        </defs>
      ) : null}
      <g fill={fill}>
        {[0, 90, 180, 270].map((turn) => (
          <path key={turn} d={DROP} transform={`rotate(${turn})`} />
        ))}
      </g>
    </svg>
  );
}
