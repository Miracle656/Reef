import { stack } from "@/lib/big-type";
import { cn } from "@/lib/utils";

/**
 * What a shop looks like, to its owner and to its customers: the name on a
 * sign as large as it goes, and the goods under a striped awning.
 */

/** A shop's name, or anybody's, over as many lines as set it largest. */
export function Sign({ text, tall = 56, max = 190, faint = false, steady = false }: { text: string; /** the most it may stand, in hundredths of its width */ tall?: number; max?: number; /** nothing has been written on it yet */ faint?: boolean; /** as tall whatever it says, so nothing under it moves while it is being written */ steady?: boolean }) {
  const { lines, size, height, over, under } = stack(text, tall);
  return (
    <span className="block w-full @container">
      <span className="flex flex-col justify-end" style={steady ? { height: `${tall}cqw` } : undefined}>
        <span className={cn("block font-black tracking-[-0.018em] transition-opacity", faint && "opacity-40")} style={{ fontSize: `min(${max}px, ${size.toFixed(2)}cqw)`, lineHeight: height.toFixed(3), padding: `${over.toFixed(3)}em 0 ${under.toFixed(3)}em` }}>
          {lines.map((line, i) => (
            <span key={i} className="block">
              {line}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

/** The awning. `dark` is for a coloured ground, where its own yellow would be lost. */
export const Awning = ({ dark = false, className = "" }: { dark?: boolean; className?: string }) => <div aria-hidden className={cn("awning", dark && "awning-dark", className)} />;
