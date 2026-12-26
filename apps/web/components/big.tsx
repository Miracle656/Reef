import { SMALL, ems, fill } from "@/lib/big-type";
import { cn } from "@/lib/utils";

/** Very large type is set tight, but not after a point or a comma: the digit that follows would run into it. */
export const Tight = ({ text }: { text: string }) => text.split(/([.,])/).map((part, i) => (i % 2 ? <span key={i} className="tracking-normal">{part}</span> : part));

/** One line, as large as its space allows. `small` follows it at under half the size. A comma's tail gets its own room, or it lands on the line below. */
export function Big({ text, small = "", max = 150, steady = false, className = "" }: { text: string; small?: string; max?: number; /** its digits keep changing: the size is the widest ones', so it doesn't jump */ steady?: boolean; className?: string }) {
  const size = steady ? text.replace(/\d/g, "0") : text;
  return (
    <span className={cn("block w-full @container", className)}>
      <span className={cn("block whitespace-nowrap font-black leading-[0.98] tracking-[-0.018em]", text.includes(",") && "pb-[0.08em]")} style={{ fontSize: fill(ems(size) + ems(small) * SMALL, max) }}>
        <Tight text={text} />
        {small ? (
          <span className="tracking-[-0.018em]" style={{ fontSize: `${SMALL}em` }}>
            <Tight text={small} />
          </span>
        ) : null}
      </span>
    </span>
  );
}
