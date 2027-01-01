"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { wallet as walletLib } from "@umbra/core";
import { CoinIcon } from "@/components/coin-icon";
import { CopyWide } from "@/components/copy-button";
import { Fingerprint } from "@/components/fingerprint";
import { Big, Job, JobEnd, JobPage, JobSkeleton, Notice, Numbered, Switch, ToneLink } from "@/components/job";
import { Sheet } from "@/components/sheet";
import { Sign } from "@/components/shopfront";
import { SignedOut } from "@/components/signed-out";
import { Tile } from "@/components/tile";
import { Button } from "@/components/ui";
import { WalletMark } from "@/components/wallet-mark";
import { forgetCashoutSessions } from "@/lib/cashout";
import { forgetLinks, openKeptLinks } from "@/lib/claim-link";
import { dropTrip } from "@/lib/google-trip";
import { forgetOnrampSessions } from "@/lib/onramp";
import { FEED, walletConfig } from "@/lib/config";
import { forgetReactionSessions } from "@/lib/gasless";
import { forgetJoins } from "@/lib/invite";
import { passkeyWallet, usePasskeyWallet } from "@/lib/passkey-wallet";
import { useProfile } from "@/lib/people";
import { useTheme } from "@/lib/theme";
import { useWebUpdate } from "@/lib/web-update";

const WalletReceive = dynamic(() => import("@/components/wallet-receive").then((m) => m.WalletReceive), { ssr: false, loading: () => <JobSkeleton tone="receive" title="Receive" /> });

/** What the passkey is and how to keep it: the one thing here that can lose somebody their money. */
function PasskeySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="Your passkey" wide>
      <Job
        tone="safe"
        title="Your passkey"
        step="passkey"
        top={
          <>
            <Fingerprint className="block w-[104px] @3xl:w-[170px]" />
            <p className="mt-6 text-[42px] font-black leading-none tracking-[-0.03em] [text-wrap:balance] @3xl:text-[60px]">Keep it, and only you can open this wallet.</p>
          </>
        }
      >
        <Numbered
          tone="safe"
          items={[
            ["Where it is", "In the password manager on your phone or computer: Google Password Manager, iCloud Keychain and the like."],
            ["ReeF has no copy", "We can't open your wallet, and we can't reset the passkey."],
            ["Leave its backup on", "Your password manager's sync or backup brings the passkey to your next phone."],
          ]}
        />
        <div className="mt-6">
          <Notice tone="cashout">If the passkey is deleted, nobody can reach the money in this wallet.</Notice>
        </div>
        <JobEnd>
          <Button size="lg" className="w-full" onClick={onClose}>
            Got it
          </Button>
        </JobEnd>
      </Job>
    </Sheet>
  );
}

/** The profile of the wallet-only app: the account is a passkey, so this is its address and how to keep it. */
function WalletSettings({ mounted }: { mounted: boolean }) {
  const wallet = usePasskeyWallet();
  const [leaving, setLeaving] = useState(false);
  const router = useRouter();
  const [open, setOpen] = useState<"passkey" | "code" | null>(null);
  const theme = useTheme();
  // The feed's profile (a handle, a name), if this wallet has made one.
  const social = useProfile(FEED ? wallet?.address : undefined);
  const { update } = useWebUpdate();

  if (!mounted) {
    return (
      <JobPage href="">
        <JobSkeleton tone="profile" title="Profile" />
      </JobPage>
    );
  }
  if (!wallet) {
    return (
      <SignedOut tone="profile" title="Your profile" words={["Your", "profile"]}>
        Open your wallet to see its profile.
      </SignedOut>
    );
  }

  const address = wallet.address;
  const test = walletConfig?.network === "testnet";
  const signOut = () => {
    // A link this browser made can only be sent again from here: say so before it is forgotten.
    if (openKeptLinks(address).length > 0 && !leaving) return setLeaving(true);
    passkeyWallet.forget();
    forgetCashoutSessions();
    forgetOnrampSessions();
    dropTrip();
    forgetLinks();
    forgetReactionSessions();
    walletLib.forgetLost();
    forgetJoins();
    router.replace("/");
  };

  return (
    <JobPage href="">
      <Job
        tone="profile"
        title="Profile"
        right={
          <span className="flex items-center gap-2.5">
            {test ? <span className="rounded-full bg-black/10 px-3 py-1.5 text-[13px] font-bold">Test money</span> : null}
            <WalletMark address={address} className="h-11 w-11 @3xl:hidden" />
          </span>
        }
        top={
          <>
            <WalletMark address={address} className="mb-6 hidden h-auto w-[34%] max-w-[230px] drop-shadow-[0_18px_30px_rgba(0,0,0,0.22)] @3xl:block" />
            <div role="img" aria-label={`Your wallet, ${address.slice(0, 6)} to ${address.slice(-4)}`}>
              <Sign text={`${address.slice(0, 6)} …${address.slice(-4)}`} tall={62} max={210} />
            </div>
            <p className="mt-3 max-w-[560px] text-[17px] font-bold leading-snug md:text-[20px]">Opens with your passkey. No password, no seed phrase.</p>
            <div className="mt-5 flex gap-2.5">
              <CopyWide value={address}>Copy address</CopyWide>
              <Button size="lg" variant="outline" className="flex-1 whitespace-nowrap" onClick={() => setOpen("code")}>
                Show my code
              </Button>
            </div>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-2.5 @3xl:gap-3">
          <Tile tone="safe" name="Your passkey" go={{ onClick: () => setOpen("passkey") }} className="col-span-2 min-h-[178px] @3xl:min-h-[200px]" aside={<span />}>
            <span className="relative z-10 mt-2 block max-w-[52%] text-[14.5px] font-medium leading-[1.25] @3xl:text-[15.5px]">How this wallet opens, and how to keep it.</span>
            <Fingerprint className="absolute -bottom-14 right-5 w-[148px] transition-transform duration-500 group-hover:-translate-y-2 @3xl:right-8 @3xl:w-[172px]" />
          </Tile>
          <Tile tone="quantum" name="Quantum-safe signing" go={{ href: "/settings/quantum" }} className="min-h-[204px]" aside={<span />} line="A second key, made by your passkey. A preview.">
            <span aria-hidden className="mt-auto block pt-5">
              <Big text="2 keys" max={96} />
            </span>
          </Tile>
          <Tile tone="shop" name="Shop" go={{ href: "/wallet/shop" }} className="min-h-[204px]" line="Your prices, your sales and refunds.">
            <span aria-hidden className="awning awning-dark absolute inset-x-0 bottom-0 h-[62px]" />
          </Tile>
          <Tile tone="cashout" name="Cash out" go={{ href: "/wallet/cashout" }} className="min-h-[204px]" line="Naira, to your bank account.">
            <span aria-hidden className="absolute -bottom-[0.24em] right-3 text-[150px] font-black leading-none tracking-[-0.018em]">
              ₦
            </span>
          </Tile>
          {walletConfig ? (
            <Tile tone="home" name="On Sui" go={{ href: walletLib.explorerAddressUrl(walletConfig.network, address), out: true }} className="min-h-[204px]" line="Every payment in and out, on the public explorer.">
              <span aria-hidden className="absolute -bottom-6 -right-5">
                <CoinIcon symbol="SUI" size={118} />
              </span>
            </Tile>
          ) : null}
        </div>

        <div className="mt-2.5 space-y-2.5 @3xl:mt-3 @3xl:space-y-3">
          <Switch on={theme.dark} onChange={theme.toggle} title="Dark mode">
            How the wallet looks on this device
          </Switch>
          {FEED ? (
            <ToneLink tone="feed" icon="feed" href={social.data ? `/u/${social.data.handle}` : "/onboarding"} line={social.data ? "Your profile on the feed. A preview, on Sui testnet." : "Pick a name to post and follow. A preview, on Sui testnet."}>
              {social.data ? `@${social.data.handle}` : "Join the feed"}
            </ToneLink>
          ) : null}
          <ToneLink tone="invite" icon="follow" href="/wallet/invite" line="Your own link, how many it brought and what it earned">
            Invite people
          </ToneLink>
          <ToneLink tone="plain" icon="about" href="/settings/about" news={update} line={update ? "A new version is ready to install" : "This version, updates, and the Android app"}>
            About ReeF
          </ToneLink>
        </div>

        <JobEnd>
          {leaving ? (
            <Notice tone="link">
              Links are still waiting to be opened.{" "}
              <span className="font-medium">
                Signing out makes this browser forget them, so you couldn&apos;t send them again from here. They still work, and you can take the money back after signing in again.
              </span>
            </Notice>
          ) : null}
          <Button size="lg" variant="outline" className="w-full" onClick={signOut}>
            {leaving ? "Sign out anyway" : "Sign out"}
          </Button>
          <p className="text-[14.5px] leading-snug text-ink-soft">
            This browser forgets the wallet. Your passkey and money stay: &ldquo;I already have a wallet&rdquo; opens it again.
          </p>
        </JobEnd>
      </Job>

      <PasskeySheet open={open === "passkey"} onClose={() => setOpen(null)} />
      <Sheet open={open === "code"} onClose={() => setOpen(null)} label="Receive" wide>
        {walletConfig ? <WalletReceive address={address} config={walletConfig} /> : null}
      </Sheet>
    </JobPage>
  );
}

export default function SettingsPage() {
  // Render account-dependent UI only after mount (it lives in the browser).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return <WalletSettings mounted={mounted} />;
}
