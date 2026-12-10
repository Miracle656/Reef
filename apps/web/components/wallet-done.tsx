"use client";

import { createContext, useContext } from "react";
import { useRouter } from "next/navigation";
import { Button, Card } from "./ui";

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
 * The end of a money action: a tick that draws itself, what happened in one
 * line, and the way back. "Done" returns to the wallet home, where the balance
 * is seen moving to its new value with `justNow` beside it.
 */
export function WalletDone({
  title,
  detail,
  justNow,
  receiptUrl,
  again,
  onAgain,
}: {
  title: string;
  detail?: React.ReactNode;
  /** the line the home shows under the balance */
  justNow: string;
  receiptUrl: string;
  /** label for starting the same action over, e.g. "Send again"; left out where doing it twice would be a mistake (paying a request) */
  again?: string;
  onAgain?: () => void;
}) {
  const router = useRouter();
  const inSheet = useContext(WalletDoneContext);
  return (
    <Card className="p-6 text-center">
      <span className="reef-tick mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#16c784] text-white">
        <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M20 6 9 17l-5-5" pathLength={1} />
        </svg>
      </span>
      <h2 className="reef-rise mt-4 text-[22px] font-black leading-tight tracking-tight" style={{ animationDelay: "180ms" }}>
        {title}
      </h2>
      {detail ? (
        <p className="reef-rise mt-1 text-sm text-ink-soft" style={{ animationDelay: "240ms" }}>
          {detail}
        </p>
      ) : null}
      <div className="reef-rise mt-6 space-y-2" style={{ animationDelay: "320ms" }}>
        <Button
          size="lg"
          className="w-full"
          onClick={() => {
            if (inSheet) return inSheet(justNow);
            noteJustNow(justNow);
            router.push(`/wallet${window.location.search}`);
          }}
        >
          Done
        </Button>
        <div className="flex items-center justify-center gap-5 pt-1 text-sm font-semibold">
          {again && onAgain ? (
            <button type="button" className="underline-offset-4 hover:underline" onClick={onAgain}>
              {again}
            </button>
          ) : null}
          <a href={receiptUrl} target="_blank" rel="noreferrer" className="text-accent underline-offset-4 hover:underline">
            View receipt
          </a>
        </div>
      </div>
    </Card>
  );
}
