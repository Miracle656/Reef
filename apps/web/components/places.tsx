import { cn } from "@/lib/utils";
import { DROP } from "./reef-mark";

/** Which way each place of a mark points, in the order they are taken: down, left, up, and the last one right. */
const TURNS = [180, 270, 0, 90] as const;

/**
 * An invite, drawn: ReeF's mark is four drops, and here each drop is somebody.
 * Whoever joined fills one. The next is only outlined: a place that is kept.
 */
export function Places({ taken, open = true, you = false, className = "" }: { /** how many of the four are filled */ taken: number; /** the next one is somebody's to take */ open?: boolean; /** and it says so */ you?: boolean; className?: string }) {
  return (
    <svg viewBox="-103 -103 206 206" className={cn("block", className)} aria-hidden>
      {TURNS.map((turn, i) => (
        <g key={turn} transform={`rotate(${turn})`}>
          {i < taken ? (
            <path d={DROP} fill="currentColor" className="place-in" style={{ animationDelay: `${i * 90}ms` }} />
          ) : (
            <path d={DROP} fill="none" stroke="currentColor" strokeWidth={4.6} strokeLinecap="round" strokeDasharray="3 3.25" pathLength={100} className={open && i === taken ? "place-open" : "opacity-40"} />
          )}
        </g>
      ))}
      {/* where the filled ones meet they leave a pinhole, which shows at this size */}
      {taken >= 3 ? <circle r={6} fill="currentColor" className="place-in" style={{ animationDelay: `${taken * 90}ms` }} /> : null}
      {you && taken === 3 ? (
        <text x={56} y={7} textAnchor="middle" fontSize={25} fontWeight={900} letterSpacing="-0.02em" fill="currentColor">
          you
        </text>
      ) : null}
    </svg>
  );
}
