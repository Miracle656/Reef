"use client";

import { useEffect, useState } from "react";
import { CARDS } from "@/lib/cards";
import { useJoined, useMyInvite } from "@/lib/invite";
import { usePasskeyWallet } from "@/lib/passkey-wallet";
import { Big, Job, JobEnd, JobPage, JobSkeleton, Name, Numbered } from "./job";
import { Places } from "./places";
import { ShareButtons } from "./share-buttons";
import { Door } from "./signed-out";
import { Bone } from "./skeleton";

const TITLE = CARDS.invite.name;

/** A drop for everyone who joined, four to a mark, and an outline for whoever is next. Past six marks the number says the rest. */
const MOST = 6;
function Crowd({ joined }: { joined: number }) {
  const marks = Math.min(MOST, Math.floor(joined / 4) + 1);
  return (
    <span aria-hidden className="flex flex-wrap gap-[3.5%]">
      {Array.from({ length: marks }, (_, i) => (
        <Places key={i} taken={Math.max(0, Math.min(4, joined - i * 4))} open={i === marks - 1} className={marks === 1 ? "h-auto w-[52%] max-w-[250px]" : marks === 2 ? "h-auto w-[42%] max-w-[210px]" : "mb-[3.5%] h-auto w-[30%] max-w-[170px]"} />
      ))}
    </span>
  );
}

/** Your invite: the link, and how many wallets were made through it. */
export function WalletInvite() {
  const wallet = usePasskeyWallet();
  const mine = useMyInvite(wallet);
  const { data: joined, isError } = useJoined(mine);
  // The wallet lives in the browser: what depends on it is drawn after the page is there.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return (
      <JobPage>
        <JobSkeleton tone="invite" title={TITLE} />
      </JobPage>
    );
  }
  if (!wallet) return <Door to="invite" />;

  return (
    <JobPage>
      <Job
        tone="invite"
        title={TITLE}
        step="invite"
        top={
          <>
            <Crowd joined={joined ?? 0} />
            <div className="mt-6" role="status">
              {joined ? (
                <>
                  <Big text={joined.toLocaleString("en-US")} max={260} />
                  <p className="mt-1 text-[20px] font-bold leading-snug md:text-[24px]">{joined === 1 ? "person made a wallet" : "people made a wallet"} through your link.</p>
                </>
              ) : (
                <>
                  <p className="text-[46px] font-black leading-[0.98] tracking-[-0.03em] [text-wrap:balance] md:text-[72px]">{CARDS.invite.says.join(" ")}</p>
                  <p className="mt-3 max-w-[520px] text-[17px] font-bold leading-snug md:text-[20px]">
                    {joined === 0 ? "Nobody has joined through your link yet. Each person who does fills a petal." : isError ? "How many joined can’t be read right now. Your link works all the same." : "Looking up how many joined…"}
                  </p>
                </>
              )}
            </div>
          </>
        }
      >
        <Name>Your link</Name>
        {mine ? <p className="select-all break-all rounded-[22px] bg-[color:var(--field)] p-4 text-[20px] font-black leading-snug tracking-[-0.02em] md:text-[23px]">{mine.url.replace(/^https?:\/\//, "")}</p> : <Bone className="h-[60px] w-full rounded-[22px]" />}
        {mine ? <ShareButtons url={mine.url} send="Send my link" className="mt-3" /> : <Bone className="mt-3 h-14 w-full rounded-full" />}
        <div className="mt-6">
          <Numbered
            tone="invite"
            items={[
              ["Send it to anyone", "In a chat, in a post, in your bio. It is always the same link, so it can go everywhere."],
              ["They make a wallet", "In the browser they opened it in, within 30 days. On an iPhone or in Safari, within a week."],
              ["Your number goes up", "Each new wallet counts once, for the last invite it opened."],
            ]}
          />
        </div>
        <JobEnd>
          <p className="text-[14.5px] leading-snug text-ink-soft">You see how many joined, not who. Your link doesn&apos;t show your wallet&apos;s address, or what is in it.</p>
        </JobEnd>
      </Job>
    </JobPage>
  );
}
