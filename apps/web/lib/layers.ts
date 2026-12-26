import { useEffect, useRef, type RefObject } from "react";

/** The pop-ups that are open, the one on top last. Only that one answers Escape and keeps the keyboard. */
const open: object[] = [];

const CAN_FOCUS = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

/**
 * What every pop-up owes the keyboard: Escape closes the top one, Tab stays
 * inside it, and whatever was pressed to open it has the focus again after.
 */
export function useLayer(on: boolean, box: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!on) return;
    const me = {};
    open.push(me);
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // With a mouse and keyboard, straight to the first thing to fill in; on a phone that would throw the keypad up.
    const first = window.matchMedia("(hover: hover) and (pointer: fine)").matches ? box.current?.querySelector<HTMLElement>("[data-first]") : null;
    if (!box.current?.contains(document.activeElement)) (first ?? box.current)?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (open[open.length - 1] !== me) return;
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab" || !box.current) return;
      const stops = [...box.current.querySelectorAll<HTMLElement>(CAN_FOCUS)].filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
      if (stops.length === 0) return e.preventDefault();
      const at = stops.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (at <= 0 ? stops.length - 1 : null) : at === -1 || at === stops.length - 1 ? 0 : null;
      if (next === null) return;
      e.preventDefault();
      stops[next]!.focus();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      open.splice(open.indexOf(me), 1);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [on, box]);
}
