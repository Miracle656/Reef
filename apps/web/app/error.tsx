"use client";

import { useEffect, useState } from "react";
import { Lost, WAY, WAY_QUIET } from "@/components/lost";
import { ReefMark } from "@/components/reef-mark";
import { isAnother, newestBuild } from "@/lib/build";

/** A part of the page that was still to come didn't arrive. */
const PART_MISSING = /ChunkLoadError|Loading (CSS )?chunk|dynamically imported module|importing a module script failed/i;
/** Safari gives up on what is still loading the moment somebody leaves. A page that loaded itself again sooner than this would pull them back. */
const WAIT_MS = 3_000;
/** How long the server has to say which build is the newest. With no connection the question fails at once. */
const ANSWER_MS = 10_000;
/** Still here this long after asking to be loaded again: somebody stopped it. */
const STOPPED_MS = 15_000;
const TRIED = "reef:reloaded";

const after = (ms: number) => new Promise<null>((done) => setTimeout(() => done(null), ms));

/** Load the page again, once a minute at most, so a file that is really missing can't do it for ever. Says whether it did. */
function loadAgain(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(TRIED) ?? 0) < 60_000) return false;
    sessionStorage.setItem(TRIED, String(Date.now()));
  } catch {
    // Storage is off: the button does the same.
    return false;
  }
  window.location.reload();
  return true;
}

/** What people see when a page stops working. One with only a part missing first tries to mend itself. */
export default function PageError({ error }: { error: Error }) {
  const missing = PART_MISSING.test(`${error.name} ${error.message}`);
  const [mending, setMending] = useState(missing);
  /** the server answered, so it isn't the connection: an old phone can't read a file that did arrive */
  const [reached, setReached] = useState(false);
  useEffect(() => {
    if (!missing) return;
    let over = false;
    const waited = after(WAIT_MS);
    const updated = newestBuild().then(
      ({ build }) => isAnother(build),
      () => null,
    );
    void Promise.race([updated, after(ANSWER_MS)]).then(async (update) => {
      // ReeF was updated while this tab was open, and the file is gone: load the new one now. The server answers, but nothing
      // is new: the file was lost on the way, so try once more, a little later. No answer: there is no connection to try with.
      if (!update) await waited;
      if (over) return;
      await (update !== null && loadAgain() ? after(STOPPED_MS) : waited);
      if (over) return;
      setReached(update !== null);
      setMending(false);
    });
    return () => {
      over = true;
    };
  }, [missing]);

  if (mending)
    return (
      <div role="status" aria-label="Loading" className="grid min-h-dvh place-items-center">
        <ReefMark size={88} className="animate-pulse" />
      </div>
    );
  return (
    <Lost
      tone="cashout"
      words={missing ? ["Didn’t", "load."] : ["That", "broke."]}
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
      {!missing ? "This page stopped working." : reached ? "A part of this page didn’t load. Load it again. If that doesn’t help, update your phone or your browser." : "A part of this page didn’t arrive. Check your connection, then load it again."} Your money is on Sui, not on this page. If you were sending some, look at your activity before you send it again.
    </Lost>
  );
}
