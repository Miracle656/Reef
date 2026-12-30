"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { wallet as money } from "@umbra/core";
import { CARDS } from "@/lib/cards";
import { rememberInvite, useMyInvite } from "@/lib/invite";
import { usePasskeyWallet } from "@/lib/passkey-wallet";
import { GoLink, Job, JobPage } from "./job";
import { PasskeySignIn } from "./passkey-sign-in";
import { Places } from "./places";
import { ReefMark } from "./reef-mark";
import { DoorWords } from "./signed-out";

/**
 * Where an invite opens: three drops of ReeF's mark are filled, and the fourth
 * is the visitor's. Making a wallet fills it. `code` is null when the link got
 * damaged: they can still make a wallet, it just isn't counted for anybody.
 */
export function Invited({ code }: { code: string | null }) {
  const wallet = usePasskeyWallet();
  const mine = useMyInvite(wallet);
  // The wallet lives in the browser: until it has been looked for, the page is the one most people get.
  const [looked, setLooked] = useState(false);
  const [made, setMade] = useState(false);
  useEffect(() => setLooked(true), []);
  // Only somebody without a wallet can be brought here. (What this browser holds is read as the page opens, so that signing out on it brings nobody.)
  const asked = useRef(false);
  useEffect(() => {
    if (!looked || asked.current) return;
    asked.current = true;
    if (code && !wallet) rememberInvite(code);
  }, [looked, code, wallet]);

  if (looked && wallet && made) {
    return (
      <Page
        step="made"
        title="You’re in"
        words={["You’re", "in."]}
        art={<Places taken={4} className="h-full w-full" />}
      >
        <p className={LEAD}>Your wallet is ready. Only your passkey opens it, so keep that passkey.</p>
        <Next>
          <GoLink href="/wallet">Open my wallet</GoLink>
          <GoLink href="/wallet/invite" quiet>
            Invite your own people
          </GoLink>
        </Next>
      </Page>
    );
  }
  if (looked && wallet) {
    const own = code !== null && mine?.code === code;
    return (
      <Page
        step="has"
        title={own ? "This is your own link" : "You’re already in"}
        words={own ? ["Your own", "link."] : ["You’re", "already in."]}
        art={<Places taken={own ? 3 : 4} className="h-full w-full" />}
      >
        <p className={LEAD}>{own ? "It works. Send it to somebody who isn’t on ReeF yet." : "This browser has your ReeF wallet open. An invite is for somebody who hasn’t got one."}</p>
        <Next>
          <GoLink href={own ? "/wallet/invite" : "/wallet"}>{own ? "See how many joined" : "Open my wallet"}</GoLink>
          <GoLink href={own ? "/wallet" : "/wallet/invite"} quiet>
            {own ? "Open my wallet" : "Invite your own people"}
          </GoLink>
        </Next>
      </Page>
    );
  }
  return (
    <Page step="new" title={CARDS.invited.name} words={CARDS.invited.says} art={<Places taken={3} you className="h-full w-full" />}>
      <p className={LEAD}>ReeF is a wallet for dollars. Send them for $0, get paid in them, or cash them out to naira.</p>
      <div className="mt-5 max-w-[560px]">
        <PasskeySignIn size="lg" look="open" onMade={() => setMade(true)} />
      </div>
      <p className="mt-3 max-w-[560px] text-[13px] leading-relaxed text-ink-soft">
        {!code
          ? "Part of this link is missing, so it won’t count for whoever sent it. Everything else works."
          : money.FEE_WALLETS
            ? `If you make a wallet, whoever sent you this link gets a quarter of ReeF’s ${money.SWAP_FEE_SAID} fee when you swap, for six months. You pay the same fee as everybody. They see how many people joined and what that earned them. Swaps on Sui are public, so from that they may be able to work out which wallet is yours.`
            : "If you make a wallet, it counts once for whoever sent you this link. They see a number, and nothing about you."}
      </p>
    </Page>
  );
}

const LEAD = "mt-5 max-w-[560px] text-[19px] font-bold leading-snug";
const Next = ({ children }: { children: ReactNode }) => <div className="mt-6 flex max-w-[560px] flex-wrap gap-2.5 [&>a]:flex-auto">{children}</div>;

/** The words at the foot of the colour, and the drawing over them on a phone, beside them where there is room. */
function Page({ step, title, words, art, children }: { step: string; title: string; words: readonly string[]; art: ReactNode; children: ReactNode }) {
  return (
    <JobPage href="">
      <Job
        tone="invite"
        title={title}
        step={step}
        quiet
        full={step === "new"}
        top={
          <>
            <p className="flex items-center gap-2.5 text-[24px] font-black tracking-[-0.03em]">
              <ReefMark size={34} tone="current" /> ReeF
            </p>
            <div className="flex flex-1 flex-col justify-end gap-x-12 min-[1100px]:grid min-[1100px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] min-[1100px]:items-end">
              <div className="-mr-2 ml-auto mt-2 flex min-h-[132px] flex-1 items-center min-[1100px]:order-2 min-[1100px]:m-0 min-[1100px]:min-h-0 min-[1100px]:self-center">
                <div className="aspect-square h-[clamp(132px,24dvh,300px)] min-[1100px]:h-auto min-[1100px]:w-full">{art}</div>
              </div>
              <div className="@container">
                <DoorWords words={words} />
                {children}
              </div>
            </div>
          </>
        }
      />
    </JobPage>
  );
}
