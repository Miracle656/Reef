"use client";

import { useState } from "react";
import { wallet } from "@umbra/core";
import { forgetInvite, useInvited } from "@/lib/invite";

/**
 * What an invite costs whoever makes a wallet through it (CLAUDE.md D-33), and
 * the way to go on without it. An invite that was opened counts for 30 days, on
 * every page a wallet can be made on, so each of them says this. `opening`: an
 * invite opened this very page, and the browser hasn't been asked yet.
 */
export function InviteTerms({ opening = false, className = "" }: { opening?: boolean; className?: string }) {
  const invited = useInvited() || opening;
  const [left, setLeft] = useState(false);
  if (wallet.INVITERS_WALLET === null || (!invited && !left)) return null;
  return (
    <p className={className} aria-live="polite">
      {invited ? (
        <>
          <b className="font-black">You opened an invite.</b> If you make a wallet, you pay {wallet.INVITER_SAID} whenever you swap between SUI and dollars, for your first
          six months. It goes to whoever sent the invite, and none of it to ReeF. Without an invite you don&apos;t pay it.{" "}
          <button
            type="button"
            onClick={() => {
              setLeft(true);
              forgetInvite();
            }}
            className="font-bold underline underline-offset-4"
          >
            Leave the invite out
          </button>
        </>
      ) : (
        <>
          <b className="font-black">The invite is left out.</b> A wallet you make now pays nobody when you swap, and doesn&apos;t count for whoever sent it.
        </>
      )}
    </p>
  );
}
