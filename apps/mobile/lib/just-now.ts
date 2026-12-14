import { useEffect, useRef, useState } from "react";

/**
 * The line the wallet home shows once after a money action ("Sent $5.00 just
 * now"), and the balance moving to its new value in front of the person. The
 * phone's version of the web wallet's finishing moment.
 */

let note: { text: string; at: number } | null = null;

/** Leave a line for the wallet home to show once: what just happened, in a few words. */
export function noteJustNow(text: string) {
  note = { text, at: Date.now() };
}

/** Take the line left by the last action, if it is fresh. It is handed over once. */
export function takeJustNow(): string | null {
  const v = note;
  note = null;
  return v && Date.now() - v.at < 60_000 ? v.text : null;
}

/**
 * A number that moves to each new value instead of jumping: the first value
 * shows as it is, a later one is counted to over `ms`. Null while unknown.
 */
export function useRolling(target: bigint | null, ms = 900): bigint | null {
  const [shown, setShown] = useState<bigint | null>(target);
  const from = useRef<bigint | null>(target);
  useEffect(() => {
    const start = from.current;
    if (target === null || start === null || start === target) {
      from.current = target;
      setShown(target);
      return;
    }
    const began = Date.now();
    const gap = Number(target - start);
    let frame = 0;
    const tick = () => {
      const p = Math.min(1, (Date.now() - began) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      const now = p >= 1 ? target : start + BigInt(Math.round(gap * eased));
      from.current = now;
      setShown(now);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return shown;
}
