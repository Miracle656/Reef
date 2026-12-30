"use client";

import { useEffect, useState } from "react";
import { wallet as money, type invite, type passkey } from "@umbra/core";
import { CARDS } from "@/lib/cards";
import { useCollect, useInviteTally, useMyInvite, type InviteTally, type MyInvite } from "@/lib/invite";
import { usePasskeyWallet } from "@/lib/passkey-wallet";
import { Big, Job, JobEnd, JobPage, JobSkeleton, Name, Numbered, Wrong, bigCoin } from "./job";
import { Places } from "./places";
import { ShareButtons } from "./share-buttons";
import { Door } from "./signed-out";
import { Bone } from "./skeleton";
import { Button, Spinner } from "./ui";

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

/** Dollars in base units, as this page says them: half a percent of a small swap can be a part of a cent. */
const said = (v: bigint) => money.formatAmount(v, 6, v >= 1_000_000n ? 2 : v >= 100n ? 4 : 6);

/** What the page is about: what was earned once there is something, how many joined until then. */
function Tally({ tally, failed }: { tally: InviteTally | undefined; failed: boolean }) {
  const joined = tally?.joined ?? 0;
  const earned = tally?.money?.earned ?? 0n;
  const people = joined === 1 ? "person" : "people";
  const line = "max-w-[560px] text-[20px] font-bold leading-snug md:text-[24px]";
  if (earned > 0n) {
    return (
      <>
        <p className={line}>You’ve earned</p>
        <Big {...bigCoin(true, "", said(earned))} max={260} />
        <p className={`mt-1 ${line}`}>
          {joined.toLocaleString("en-US")} {people} joined through your link. This is your {money.INVITER_SAID} of what they swapped.
        </p>
      </>
    );
  }
  if (joined > 0) {
    return (
      <>
        <Big text={joined.toLocaleString("en-US")} max={260} />
        <p className={`mt-1 ${line}`}>
          {people} made a wallet through your link.{tally?.money ? ` When they swap, ${money.INVITER_SAID} of it is yours.` : ""}
        </p>
      </>
    );
  }
  const none = tally?.money ? `When someone does, ${money.INVITER_SAID} of what they swap is yours, for six months.` : "Each person who does fills a petal.";
  return (
    <>
      <p className="text-[46px] font-black leading-[0.98] tracking-[-0.03em] [text-wrap:balance] md:text-[72px]">{CARDS.invite.says.join(" ")}</p>
      <p className="mt-3 max-w-[520px] text-[17px] font-bold leading-snug md:text-[20px]">
        {tally ? `Nobody has joined through your link yet. ${none}` : failed ? "How many joined can’t be read right now. Your link works all the same." : "Looking up how many joined…"}
      </p>
    </>
  );
}

/** Having it paid out, and where that stands. Keyed by the wallet: what was paid to one isn't said of another. */
function Collect({ wallet, mine, ready, coming }: Pick<invite.InviteMoney, "ready" | "coming"> & { wallet: passkey.PasskeyWallet; mine: MyInvite | null }) {
  const { mutate, isPending: busy, error, data: paid } = useCollect(wallet, mine);
  const stands = coming > 0n ? `$${said(coming)} is on its way to your wallet.` : paid ? `$${said(paid)} is in your wallet.` : ready === 0n ? "Nothing to collect right now. Each kind of dollar can be collected from 1 cent up." : "";
  const wrong = error?.message ?? (paid === 0n && coming === 0n && ready > 0n ? "It can’t be paid out right now. It is still yours, so try again later." : "");
  return (
    <div className="mt-5 max-w-[560px] space-y-3">
      {/* While it is being sent, a new look at the figures already counts it as on its way. */}
      {ready > 0n || busy ? (
        <Button size="lg" className="w-full" disabled={busy} onClick={() => mutate()}>
          {busy ? <Spinner className="border-on-ink" /> : null}
          {busy ? "Sending it to your wallet…" : `Collect $${said(ready)}`}
        </Button>
      ) : null}
      <p role="status" className="text-[17px] font-bold leading-snug empty:hidden">
        {busy ? "" : stands}
      </p>
      {wrong ? <Wrong>{wrong}</Wrong> : null}
    </div>
  );
}

/** Your invite: the link, how many wallets were made through it, and what they earned you. */
export function WalletInvite() {
  const wallet = usePasskeyWallet();
  const mine = useMyInvite(wallet);
  const { data: tally, isError } = useInviteTally(mine);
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

  const earns = tally?.money ?? null;
  return (
    <JobPage>
      <Job
        tone="invite"
        title={TITLE}
        step="invite"
        top={
          <>
            <Crowd joined={tally?.joined ?? 0} />
            <div className="mt-6" role="status">
              <Tally tally={tally} failed={isError} />
            </div>
            {earns && earns.earned > 0n ? <Collect key={wallet.address} wallet={wallet} mine={mine} ready={earns.ready} coming={earns.coming} /> : null}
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
              ["They make a wallet", "In the browser they opened it in, within 30 days. On an iPhone or in Safari, within a week. Each one counts once, for the last invite it opened. They can also choose to leave the invite out."],
              earns
                ? ["You earn when they swap", `${money.INVITER_SAID} of what they swap is yours, for their first six months. On a $100 swap that is 50 cents. They pay it, and are told so before they join and before they swap. ReeF keeps none of it. Swaps in the phone app don’t count yet.`]
                : ["Your number goes up", "By one for each new wallet."],
            ]}
          />
        </div>
        <JobEnd>
          <p className="text-[14.5px] leading-snug text-ink-soft">
            You see how many joined, not who. Your link doesn&apos;t show your wallet&apos;s address, or what is in it.
            {earns ? " What you collect is an ordinary payment, and payments on Sui are public: from the amount, somebody who joined may be able to work out which wallet is yours." : ""}
          </p>
        </JobEnd>
      </Job>
    </JobPage>
  );
}
