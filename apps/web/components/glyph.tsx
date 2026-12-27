import { GLYPH } from "@umbra/ui/glyphs";

/** ReeF's signs, each one stroke drawn on a 24 by 24 square. In a file of their own so that a page made on the server can draw them too. */
export const Glyph = ({ d, className = "h-5 w-5", width = 2.4 }: { d: string; className?: string; width?: number }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
export { GLYPH };
