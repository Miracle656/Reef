"use client";

/**
 * Making a wallet, or opening the one a passkey on this device already belongs
 * to: the steps, without a look. `components/passkey-sign-in.tsx` draws them on
 * the wallet's own pages, and a claim link's page draws them its own way.
 *
 * Each passkey prompt gets its own tap. Browsers only allow a prompt straight
 * after one (Safari is strict about it), so the second prompt of a flow is
 * never fired automatically after the first.
 */
import { useEffect, useRef, useState } from "react";
import { passkey } from "@umbra/core";
import { passkeyBlocker, type PasskeyBlocker } from "./passkey";
import { passkeyWallet, walletPasskeyProvider } from "./passkey-wallet";
import { walletClient } from "./wallet";

export type SignInStep =
  | { name: "choose" }
  /** The passkey exists on the device. It still has to prove it can sign.
   *  `signature` is kept when only the network check has to be repeated. */
  | { name: "made"; wallet: passkey.PasskeyWallet; signature?: string }
  /** The first of the two prompts that find an existing wallet is done. */
  | { name: "picked" };

export type SignInDoing = "create" | "check" | "find" | "open";

export interface PasskeySignInFlow {
  /** why passkeys can't work here; null when they can; "unknown" until the browser has been asked */
  blocker: PasskeyBlocker | null | "unknown";
  step: SignInStep;
  /** which prompt is up right now */
  doing: SignInDoing | null;
  error: string | null;
  /** first tap of a new wallet: make the passkey */
  create: () => Promise<void>;
  /** second tap: prove it can sign. Only then is the wallet remembered */
  check: () => Promise<void>;
  /** first tap of an existing wallet: pick its passkey */
  find: () => Promise<void>;
  /** second tap: confirm with the same one, which pins down the wallet */
  open: () => Promise<void>;
  startOver: () => void;
}

export function usePasskeySignIn(onMade?: () => void): PasskeySignInFlow {
  // Whether passkeys can work here depends on the browser and the page's address.
  const [blocker, setBlocker] = useState<PasskeyBlocker | null | "unknown">("unknown");
  useEffect(() => setBlocker(passkeyBlocker()), []);

  const [step, setStep] = useState<SignInStep>({ name: "choose" });
  const [doing, setDoing] = useState<SignInDoing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const search = useRef<passkey.PasskeySearch | null>(null);

  async function run(what: SignInDoing, wording: passkey.PasskeyStep, work: () => Promise<void>) {
    setError(null);
    setDoing(what);
    try {
      await work();
    } catch (e) {
      setError(passkey.describePasskeyError(e, wording).message);
    } finally {
      setDoing(null);
    }
  }

  return {
    blocker,
    step,
    doing,
    error,
    create: () =>
      run("create", "create", async () => {
        setStep({ name: "made", wallet: await passkey.createPasskey(walletPasskeyProvider()) });
      }),
    check: () =>
      run("check", "check", async () => {
        if (step.name !== "made") throw new passkey.PasskeyError("failed", "Start again.");
        if (!walletClient) throw new passkey.PasskeyError("failed", "The wallet isn't switched on.");
        const { wallet: made } = step;
        // A signature we already hold can be checked again without another prompt.
        const signature = step.signature ?? (await passkey.signPasskeyCheck(made, walletPasskeyProvider()));
        try {
          await passkey.confirmPasskey(walletClient, made, signature);
        } catch (e) {
          const networkOnly = e instanceof passkey.PasskeyError && e.code === "network";
          setStep({ name: "made", wallet: made, signature: networkOnly ? signature : undefined });
          throw e;
        }
        // Only now is the address safe to receive money at.
        passkeyWallet.remember(made);
        onMade?.();
      }),
    find: () =>
      run("find", "find", async () => {
        const started = passkey.findPasskey(walletPasskeyProvider());
        await started.first();
        search.current = started;
        setStep({ name: "picked" });
      }),
    open: () =>
      run("open", "find", async () => {
        if (!search.current) throw new passkey.PasskeyError("failed", "Start again.");
        passkeyWallet.remember(await search.current.second());
      }),
    startOver() {
      search.current = null;
      setError(null);
      setStep({ name: "choose" });
    },
  };
}
