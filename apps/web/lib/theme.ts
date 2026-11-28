"use client";

import { useCallback, useEffect, useState } from "react";

/** Where the choice is remembered. Read before paint by the script in app/layout.tsx. */
export const THEME_KEY = "reef:theme";
const EVENT = "reef:theme-change";

/**
 * Light or dark, for the wallet. The class on <html> is the truth (the palette
 * in @umbra/ui hangs off `.dark`); this reads it and flips it. With nothing
 * remembered, the layout's script follows the device's own setting.
 */
export function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => setDark(document.documentElement.classList.contains("dark"));
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, []);
  const toggle = useCallback(() => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      /* not remembered, still switches */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { dark, toggle };
}
