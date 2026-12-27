/**
 * A fingerprint: arches round one centre, each with longer legs than the one
 * outside it, all leaning the same way so they never touch. `r` is the arch,
 * `l` and `right` how far down its two legs go, `gap` where its line is broken
 * (degrees; 270 is the top).
 */
export const RIDGES = [
  { r: 110, l: 152, right: 178, gap: [236, 250] },
  { r: 86, l: 198, right: 214 },
  { r: 62, l: 228, right: 238, gap: [306, 324] },
  { r: 38, l: 248, right: 256 },
  { r: 14, l: 260, right: 266 },
].flatMap(({ r, l, right, gap }) => {
  const [x, y] = [120, 118];
  const at = (deg: number) => `${(x + r * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(y + r * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
  const foot = (side: number, to: number) => `${(x + side * r - 0.0012 * (to - y) ** 2).toFixed(1)} ${to}`;
  const start = `M${foot(-1, l)}Q${x - r} ${(y + l) / 2} ${at(180)}`;
  const end = `Q${x + r} ${(y + right) / 2} ${foot(1, right)}`;
  const arc = (to: number, big = 0) => `A${r} ${r} 0 ${big} 1 ${at(to)}`;
  return gap ? [start + arc(gap[0]!), `M${at(gap[1]!)}${arc(360)}${end}`] : [start + arc(360) + end];
});

/** It draws itself, one ridge after the other: as it appears, or once `drawn` says so. */
export const Fingerprint = ({ drawn = true, className = "" }: { drawn?: boolean; className?: string }) => (
  <svg aria-hidden viewBox="2 0 236 276" className={`${className} ${drawn ? "land-drawn" : ""}`} fill="none" stroke="currentColor" strokeWidth="12.5" strokeLinecap="round">
    {RIDGES.map((d, i) => (
      <path key={d} d={d} pathLength={1} className="land-ridge" style={{ animationDelay: `${0.25 + i * 0.1}s` }} />
    ))}
  </svg>
);
