"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Tone } from "@/lib/tones";
import { Big, BigTick, Job } from "./job";
import { Button } from "./ui";

const JUST_KEY = "reef:wallet:just-now";

/** Leave a line for the wallet home to show once: what just happened, in a few words. */
export function noteJustNow(text: string) {
  try {
    sessionStorage.setItem(JUST_KEY, JSON.stringify({ text, at: Date.now() }));
  } catch {
    /* no storage: the home simply says nothing */
  }
}

/** Take the line left by the last action, if it is fresh. It is handed over once. */
export function takeJustNow(): string | null {
  try {
    const raw = sessionStorage.getItem(JUST_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(JUST_KEY);
    const v = JSON.parse(raw) as { text?: unknown; at?: unknown };
    return typeof v.text === "string" && typeof v.at === "number" && Date.now() - v.at < 60_000 ? v.text : null;
  } catch {
    return null;
  }
}

/**
 * Set by whatever holds the action when it isn't a page of its own (the sheet
 * on the wallet home): called with the "just now" line when Done is tapped.
 */
export const WalletDoneContext = createContext<((justNow: string) => void) | null>(null);

/**
 * The end of a money action: the job's colour fills the place, a tick draws
 * itself, and the amount is as large as it goes. "Done" returns to the wallet
 * home, where the balance is seen moving to its new value with `justNow`
 * beside it.
 */
export function WalletDone({
  tone,
  word,
  amount,
  title,
  detail,
  justNow,
  receiptUrl,
  again,
  onAgain,
}: {
  tone: Tone;
  /** what happened, in a word: "Sent" */
  word: string;
  /** the amount it happened to, for `Big` */
  amount: { text: string; small?: string };
  /** both in one line, for a screen reader: "Sent 20 USDC" */
  title: string;
  detail?: ReactNode;
  /** the line the home shows under the balance */
  justNow: string;
  receiptUrl: string;
  /** label for starting the same action over, e.g. "Send again"; left out where doing it twice would be a mistake (paying a request) */
  again?: string;
  onAgain?: () => void;
}) {
  const router = useRouter();
  const inSheet = useContext(WalletDoneContext);
  const done = () => {
    if (inSheet) return inSheet(justNow);
    noteJustNow(justNow);
    router.push(`/wallet${window.location.search}`);
  };
  return (
    <Job
      tone={tone}
      title={title}
      quiet
      step="done"
      top={
        <>
          <div className="my-auto py-6">
            <BigTick />
            <p aria-hidden className="mt-6 text-[34px] font-black leading-none tracking-[-0.04em] md:text-[48px]">
              {word}
            </p>
            <Big {...amount} max={210} className="mt-1" />
            {detail ? <p className="mt-4 text-[17px] font-medium leading-snug">{detail}</p> : null}
          </div>
          <div className="space-y-3 md:max-w-[460px]">
            <Button size="lg" className="w-full" onClick={done}>
              Done
            </Button>
            <div className="flex gap-3">
              {again && onAgain ? (
                <Button size="lg" variant="outline" className="flex-1 px-3" onClick={onAgain}>
                  {again}
                </Button>
              ) : null}
              <a href={receiptUrl} target="_blank" rel="noreferrer" className="inline-flex h-14 flex-1 items-center justify-center rounded-full bg-black/10 px-3 text-base font-bold transition-transform active:scale-[0.97]">
                View receipt
              </a>
            </div>
          </div>
        </>
      }
    />
  );
}
