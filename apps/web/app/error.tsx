"use client";

import { useEffect } from "react";
import { Lost, WAY, WAY_QUIET } from "@/components/lost";

/** A tab left open while ReeF was updated asks for files that are gone. Loading the page again is the cure. */
const OUT_OF_DATE = /ChunkLoadError|Loading (CSS )?chunk|dynamically imported module|importing a module script failed/i;
const TRIED = "reef:reloaded";

/** What people see when a page stops working. */
export default function PageError({ error }: { error: Error }) {
  useEffect(() => {
    if (!OUT_OF_DATE.test(`${error.name} ${error.message}`)) return;
    try {
      // Once a minute at most, so a file that is really missing can't reload the page for ever.
      if (Date.now() - Number(sessionStorage.getItem(TRIED) ?? 0) < 60_000) return;
      sessionStorage.setItem(TRIED, String(Date.now()));
      window.location.reload();
    } catch {
      // Storage is off: the button does the same.
    }
  }, [error]);
  return (
    <Lost
      tone="cashout"
      words={["That", "broke."]}
      actions={
        <>
          <button type="button" onClick={() => window.location.reload()} className={WAY}>
            Load it again
          </button>
          <a href="/wallet/activity" className={WAY_QUIET}>
            See my activity
          </a>
        </>
      }
    >
      This page stopped working. Your money is on Sui, not on this page. If you were sending some, look at your activity before you send it again.
    </Lost>
  );
}
