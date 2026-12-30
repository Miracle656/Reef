"use client";

import { useEffect } from "react";
import { passkeyRpId } from "@/lib/passkey";
import { usePasskeySignIn, type SignInStep } from "@/lib/passkey-sign-in";
import { InviteTerms } from "./invite-terms";
import { OpenOutside } from "./open-outside";
import { toast } from "./toaster";
import { Button, Spinner, type ButtonProps } from "./ui";

/**
 * Sign-in for the wallet-only app: make a wallet, or open the one a passkey on
 * this device already belongs to. The steps are `usePasskeySignIn`; each
 * passkey prompt gets its own tap.
 */
export function PasskeySignIn({
  size = "md",
  look = "card",
  invited = false,
  onStep,
  onMade,
}: {
  size?: ButtonProps["size"];
  /** "open": straight on a colour, larger, for a page that says the step's name itself (the landing page) */
  look?: "card" | "open";
  /** an invite opened this page, which hasn't asked the browser yet */
  invited?: boolean;
  /** told which step it is on: choosing, a new passkey "made", an old one "picked" */
  onStep?: (step: SignInStep["name"]) => void;
  /** a new wallet is ready, and the page says so itself */
  onMade?: () => void;
}) {
  const { blocker, step, doing, error, create, check, find, open, startOver } = usePasskeySignIn(onMade ?? (() => toast("Your wallet is ready ✓")));
  useEffect(() => onStep?.(step.name), [onStep, step.name]);
  const onColour = look === "open";
  const title = onColour ? "sr-only" : "text-[19px] font-black tracking-[-0.025em]";
  const words = onColour ? "text-[16px] font-medium leading-[1.45] text-ink md:text-[17px]" : "text-[15px] leading-relaxed text-ink-soft";

  if (blocker === "in-app") return <OpenOutside why="Your wallet opens with your fingerprint or face, and" />;
  if (blocker === "unsupported") {
    return (
      <p className="text-sm leading-relaxed text-ink-soft">
        This browser can&apos;t use passkeys. Open this page in an up-to-date Chrome, Safari or Edge, on a phone or computer that has a screen lock.
      </p>
    );
  }
  if (blocker === "no-site") {
    return (
      <Button variant="outline" size={size} disabled title="Set NEXT_PUBLIC_PASSKEY_RP_ID to the web address wallets belong to">
        Wallets open soon
      </Button>
    );
  }
  if (blocker === "wrong-site") {
    const site = passkeyRpId();
    return (
      <p className="text-sm leading-relaxed text-ink-soft">
        Wallets live at{" "}
        <a href={`https://${site}`} className="font-semibold text-accent hover:underline">
          {site}
        </a>
        . Open ReeF there to create or open yours.
      </p>
    );
  }

  // Until the page's code runs, nobody knows whether a passkey works here. The buttons are drawn all the same, and wait.
  const busy = doing !== null || blocker === "unknown";
  const spinner = <Spinner className="border-on-ink" />;

  if (step.name === "made") {
    return (
      <div className="space-y-3">
        <h3 className={title}>Passkey saved</h3>
        <p className={words}>
          One more tap checks that it works, before any money goes in. Keep this passkey: if it is ever deleted, nobody can open the wallet again,
          not even ReeF.
        </p>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button size={size} className="max-sm:w-full" disabled={busy} onClick={check}>
            {doing === "check" ? spinner : null}
            {doing === "check" ? "Checking…" : step.signed ? "Try the check again" : "Check my passkey"}
          </Button>
          <button type="button" disabled={busy} onClick={startOver} className="h-11 px-2 text-[15px] font-bold text-ink-soft hover:text-ink disabled:opacity-50 max-sm:w-full">
            Start over
          </button>
        </div>
      </div>
    );
  }

  if (step.name === "picked") {
    return (
      <div className="space-y-3">
        <h3 className={title}>Passkey found</h3>
        <p className={words}>
          Confirm with the same passkey once more to open your wallet. It takes two taps because one doesn&apos;t say for certain which wallet is yours:
          the second pins it down.
        </p>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button size={size} className="max-sm:w-full" disabled={busy} onClick={open}>
            {doing === "open" ? spinner : null}
            {doing === "open" ? "Opening…" : "Open my wallet"}
          </Button>
          <button type="button" disabled={busy} onClick={startOver} className="h-11 px-2 text-[15px] font-bold text-ink-soft hover:text-ink disabled:opacity-50 max-sm:w-full">
            Start over
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="@container">
        <div className="grid gap-2.5 @md:grid-cols-2">
          <Button size={size} disabled={busy} onClick={create}>
            {doing === "create" ? spinner : null}
            Create my wallet
          </Button>
          <Button size={size} variant="tint" disabled={busy} onClick={find}>
            {doing === "find" ? <Spinner /> : null}
            I already have a wallet
          </Button>
        </div>
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <InviteTerms opening={invited} className="text-[14.5px] leading-snug" />
      <p className="text-[13px] leading-relaxed text-ink-soft">
        Your wallet opens with a passkey: your fingerprint, face or screen lock. No password, and no seed phrase to write down.
      </p>
      <p className="text-[13px] leading-relaxed text-ink-soft">
        <span className="font-semibold text-ink">Made a wallet on another phone or computer?</span> Choose &ldquo;I already have a wallet&rdquo; and use
        that device&apos;s passkey. Creating one here makes a second, empty wallet.
      </p>
    </div>
  );
}
