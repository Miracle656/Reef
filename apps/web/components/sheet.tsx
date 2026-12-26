"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLayer } from "@/lib/layers";
import { Frame } from "./job";

/** How long the pop-up takes to leave (`.reef-sheet` in globals.css). */
const LEAVE_MS = 240;

/**
 * A pop-up: it rises from the bottom of a phone, and sits in the middle of a
 * wider screen. What is in it is a job (components/job.tsx), so it opens on
 * that job's colour. Close it with the button, a tap outside, Escape, or on a
 * phone by pulling it down by its coloured top.
 */
export function Sheet({ open, onClose, label, wide = false, children }: { open: boolean; onClose: () => void; label: string; /** room for two columns on a wide screen */ wide?: boolean; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLButtonElement>(null);
  // What it last showed stays up for the moment it takes to leave.
  const last = useRef<ReactNode>(null);
  if (open) last.current = children;
  const [here, setHere] = useState(open);
  if (open && !here) setHere(true);
  useEffect(() => {
    if (open) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setHere(false), still ? 0 : LEAVE_MS);
    return () => clearTimeout(t);
  }, [open]);

  useLayer(open, panel, onClose);
  // The page behind stays where it is while the pop-up is open.
  useEffect(() => {
    if (!open) return;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = was;
    };
  }, [open]);

  const close = useRef(onClose);
  close.current = onClose;
  const isOpen = useRef(open);
  isOpen.current = open;
  // Opened again, it starts afresh.
  const at = useRef<string | null>(null);
  useEffect(() => {
    if (!open) at.current = null;
  }, [open]);
  const frame = useMemo(
    () => ({
      at,
      close: () => close.current(),
      /** Pulling it down by its top: it follows the finger, and past a point, or with a flick, it goes. */
      pull: (e: ReactPointerEvent) => {
        const box = panel.current;
        if (!box || e.pointerType === "mouse" || window.innerWidth >= 768 || (e.target as Element).closest("button,a,input")) return;
        const from = e.clientY;
        const since = e.timeStamp;
        let down = 0;
        const move = (ev: PointerEvent) => {
          down = Math.max(0, ev.clientY - from);
          box.style.transition = "none";
          box.style.transform = `translateY(${down}px)`;
          if (shade.current) shade.current.style.opacity = String(Math.max(0, 1 - down / 600));
        };
        const up = (ev: PointerEvent) => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          window.removeEventListener("pointercancel", up);
          const back = () => {
            box.style.transition = "transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)";
            box.style.transform = "";
            if (shade.current) shade.current.style.opacity = "";
          };
          if (ev.type !== "pointerup" || (down <= 130 && (down <= 30 || down / (ev.timeStamp - since) <= 0.55))) return back();
          close.current();
          // Asked to close, it may stay: something is being signed.
          setTimeout(() => isOpen.current && back(), 80);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", up);
      },
    }),
    [],
  );

  if ((!open && !here) || typeof document === "undefined") return null;
  // On the page itself, not where it is written: a card with a frosted or moving
  // ancestor would otherwise trap it, and it would open inside that card.
  return createPortal(
    <div className={`fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-4 ${open ? "" : "reef-leaving pointer-events-none"}`} {...(open ? { role: "dialog", "aria-modal": true, "aria-label": label } : { "aria-hidden": true })}>
      <button ref={shade} type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="reef-fade absolute inset-0 cursor-default bg-black/60" />
      <div
        ref={panel}
        tabIndex={-1}
        className={`reef-sheet relative flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[34px] bg-background outline-none dark:bg-[#121215] md:rounded-[38px] ${wide ? "md:max-w-[580px] lg:max-w-[1000px]" : "md:max-w-[580px]"}`}
      >
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-20 grid h-11 w-11 place-items-center rounded-full bg-[#f6f5f1] text-[#15151a] transition-transform active:scale-90 md:right-5 md:top-5">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        <div className="min-h-0 overflow-y-auto overscroll-contain md:p-2.5">
          <Frame.Provider value={frame}>{open ? children : last.current}</Frame.Provider>
        </div>
      </div>
    </div>,
    document.body,
  );
}
