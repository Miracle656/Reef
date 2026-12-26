import { useCallback, useEffect, useState } from "react";

const KEY = "reef:wallet:hide-balance";

/**
 * The eye on the wallet home. What it hides is hidden on every page that shows
 * what is in the wallet, and this browser remembers it. Ask for it in the
 * component that waits for the page to mount, so no amount shows first.
 */
export function useHiddenAmounts(): { hidden: boolean; toggle: () => void } {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(KEY) === "1");
    } catch {
      /* private window: amounts just show */
    }
  }, []);
  const toggle = useCallback(() => {
    setHidden((h) => {
      try {
        localStorage.setItem(KEY, h ? "0" : "1");
      } catch {
        /* not remembered, still works */
      }
      return !h;
    });
  }, []);
  return { hidden, toggle };
}
