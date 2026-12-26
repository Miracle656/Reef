"use client";

import { useEffect, useState } from "react";
import { glyph } from "@/lib/big-type";

const CELLS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "•"];
/** Every place is as wide as the digit on it, so the number is set as evenly as plain type. */
const wide = (ch: string) => ({ width: `${glyph(ch).toFixed(3)}em` });

/**
 * A number whose digits roll to their new value, like a counter, instead of
 * swapping. Each place keeps its own column, counted from the right, so "1,250"
 * becoming "1,300" turns two wheels and leaves the rest still. A "•" is a cell
 * on the same wheel, so hiding an amount rolls its digits away.
 *
 * `from` is what to show first (what the screen showed last time), so a number
 * that changed while the user was elsewhere is seen changing when they return.
 * Screen readers get the plain text.
 */
export function RollingText({ text, from, className }: { text: string; from?: string; className?: string }) {
  const [shown, setShown] = useState(from ?? text);
  useEffect(() => {
    // Two frames, so the starting value is painted before the wheels are asked to turn.
    let b = 0;
    const a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => setShown(text));
    });
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
    };
  }, [text]);

  const chars = [...shown];
  return (
    <span className={`reef-roll ${className ?? ""}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="inline-flex">
        {chars.map((ch, i) => {
          const key = chars.length - i;
          const cell = CELLS.indexOf(ch);
          if (cell < 0) {
            return (
              <span key={`s${key}`} className="reef-roll-cell" style={wide(ch)}>
                {ch === " " ? "\u00a0" : ch}
              </span>
            );
          }
          return (
            <span key={`d${key}`} className="reef-roll-cell" style={wide(ch)}>
              <span className="reef-roll-wheel" style={{ transform: `translateY(${(-cell * 100) / CELLS.length}%)` }}>
                {CELLS.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

/** The same shape with every digit at zero: where a number that was never shown before starts rolling from. */
export const zeroed = (text: string) => text.replace(/\d/g, "0");

/** Every digit turned to a dot, for an amount that is hidden. */
export const dotted = (text: string) => text.replace(/[\d,]/g, "•");
