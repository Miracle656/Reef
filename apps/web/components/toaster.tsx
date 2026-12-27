"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { GLYPH, Glyph } from "./glyph";

type Toast = { id: number; msg: string };
let listeners: ((msg: string) => void)[] = [];

/** Fire a transient toast from anywhere. One with a "✓" in it says something worked. */
export function toast(msg: string) {
  listeners.forEach((l) => l(msg));
}

/** Long enough to read it, and longer when it says what went wrong. */
const showFor = (msg: string) => Math.min(9000, (msg.includes("✓") ? 3000 : 4500) + Math.max(0, msg.length - 36) * 45);

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const l = (msg: string) => {
      const id = Date.now() + Math.random();
      // The same words again take the place of the first ones: several presses can fail for one reason.
      setItems((i) => [...i.filter((x) => x.msg !== msg), { id, msg }]);
      setTimeout(() => setItems((i) => i.filter((x) => x.id !== id)), showFor(msg));
    };
    listeners.push(l);
    return () => {
      listeners = listeners.filter((x) => x !== l);
    };
  }, []);

  if (!mounted) return null;
  // The box is always there, so that a screen reader is already listening to it when words arrive.
  return createPortal(
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-24 z-[200] flex flex-col items-center gap-2 md:bottom-8">
      {items.map((i) => {
        const ok = i.msg.includes("✓");
        return (
          <div key={i.id} className="reef-toast flex max-w-[460px] items-center gap-3 rounded-[28px] bg-ink py-2 pl-2 pr-5 text-[16px] font-bold leading-tight tracking-[-0.01em] text-on-ink shadow-[0_18px_40px_-14px_rgba(0,0,0,0.6)]">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#15151a]" style={{ background: ok ? "#74e6c3" : "#ffd166" }}>
              <Glyph d={ok ? GLYPH.check : "M12 6v7M12 17.5v.01"} width={3.2} />
            </span>
            {/* the tick is the sign beside them, not one of the words */}
            <span>{i.msg.replace(/\s*✓\s*$/, "").replace(/\s*✓\s*[—–-]\s*/, ", ")}</span>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
