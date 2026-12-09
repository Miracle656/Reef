"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { wallet as walletLib } from "@umbra/core";
import { QRCodeSVG } from "qrcode.react";
import { AppShell } from "@/components/app-shell";
import { PasskeySignIn } from "@/components/passkey-sign-in";
import { Button, Card } from "@/components/ui";
import { forgetCashoutSessions } from "@/lib/cashout";
import { FEED, walletConfig } from "@/lib/config";
import { forgetReactionSessions } from "@/lib/gasless";
import { trpc } from "@/lib/trpc";
import { passkeyWallet, usePasskeyWallet } from "@/lib/passkey-wallet";
import { useTheme } from "@/lib/theme";
import { useWebUpdate } from "@/lib/web-update";

/** One line of the profile list: what it is, a word about it, and where it goes. */
function Row({ title, hint, children, ...props }: { title: string; hint: string; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="lift flex w-full items-center justify-between gap-4 rounded-[22px] wtile border border-[color:var(--glass-border)] bg-surface px-5 py-4 text-left" {...props}>
      <span className="min-w-0">
        <span className="block text-[16px] font-bold leading-tight">{title}</span>
        <span className="mt-0.5 block text-[13px] text-ink-soft">{hint}</span>
      </span>
      <span className="shrink-0 text-ink">{children}</span>
    </button>
  );
}

const icon = { className: "h-5 w-5", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.1, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** The profile of the wallet-only app: the account is a passkey, so this is its address and how to keep it. */
function WalletSettings({ mounted }: { mounted: boolean }) {
  const wallet = usePasskeyWallet();
  const router = useRouter();
  const [passkeyOpen, setPasskeyOpen] = useState(false);
  const theme = useTheme();
  // The feed's profile (a handle, a name), if this wallet has made one.
  const social = useQuery({
    queryKey: ["profile-by-addr", wallet?.address],
    queryFn: () => trpc.profileByAddress.query({ address: wallet!.address }),
    enabled: Boolean(wallet) && FEED,
  });
  const { update } = useWebUpdate();

  if (!mounted) return <AppShell title="Profile">{null}</AppShell>;
  if (!wallet) {
    return (
      <AppShell title="Profile">
        <Card className="mx-auto max-w-xl p-6">
          <h2 className="text-lg font-bold">Your wallet</h2>
          <p className="mb-4 mt-1 text-sm text-ink-soft">Open your wallet to see its profile.</p>
          <PasskeySignIn />
        </Card>
      </AppShell>
    );
  }

  const network = walletConfig?.network ?? "mainnet";
  const facts: [string, string][] = [
    [network === "mainnet" ? "Sui" : "Testnet", "Network"],
    ["Passkey", "Sign-in"],
    ["$0", "Fee on dollars"],
  ];

  return (
    <AppShell title="Profile" bare>
      <div className="mx-auto max-w-xl space-y-3 pb-4">
        <div className="relative overflow-hidden rounded-[26px] wtile border border-[color:var(--glass-border)] wglow-blue bg-ink p-5 text-on-ink dark:bg-surface dark:text-ink">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[22px] font-black leading-tight tracking-tight">Your wallet</p>
              <p className="mt-0.5 text-[13px] opacity-70">Opens with your passkey</p>
              <p className="mt-4 text-xs font-semibold opacity-70">Your wallet address</p>
              <p className="mt-0.5 font-mono text-[17px] font-bold">
                {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}
              </p>
              <CopyAddress value={wallet.address} />
            </div>
            {/* Always dark-on-white, so every scanner reads it. */}
            <div className="shrink-0 rounded-2xl bg-white p-2.5">
              <QRCodeSVG value={wallet.address} size={104} bgColor="#ffffff" fgColor="#0b0b0f" level="M" aria-label="Your wallet address as a QR code" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          {facts.map(([big, small]) => (
            <div key={small} className="rounded-[22px] wtile border border-[color:var(--glass-border)] bg-surface px-2 py-3 text-center">
              <p className="text-[17px] font-black leading-tight">{big}</p>
              <p className="mt-0.5 text-xs text-ink-soft">{small}</p>
            </div>
          ))}
        </div>

        <Row title="Your passkey" hint="How this wallet opens, and how to keep it" aria-expanded={passkeyOpen} onClick={() => setPasskeyOpen((v) => !v)}>
          <svg {...icon}>
            <rect x="4" y="11" width="16" height="10" rx="2.5" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
        </Row>
        {passkeyOpen ? (
          <Card className="p-5">
            <p className="text-sm leading-relaxed text-ink-soft">
              This wallet opens with a passkey kept by the password manager on your phone or computer (Google Password Manager, iCloud Keychain and
              the like). ReeF holds no copy and can&apos;t reset it.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              If the passkey is deleted, nobody can reach the money in this wallet. Keep it, and keep your password manager&apos;s sync or backup on.
            </p>
          </Card>
        ) : null}

        <Row title="Quantum-safe signing" hint="A second key, made by your passkey. A preview." onClick={() => router.push("/settings/quantum")}>
          <svg {...icon}>
            <path d="M12 3l7 3v5.5c0 4.2-2.9 7.9-7 9.5-4.1-1.6-7-5.3-7-9.5V6l7-3z" />
            <path d="M9 12l2.2 2.2L15 10.4" />
          </svg>
        </Row>

        <Row title={theme.dark ? "Light mode" : "Dark mode"} hint="How the wallet looks on this device" onClick={theme.toggle}>
          <svg {...icon}>
            <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />
          </svg>
        </Row>

        {FEED ? (
          <Row
            title={social.data ? `@${social.data.handle}` : "Join the feed"}
            hint={social.data ? "Your profile on the feed (a preview, on Sui testnet)" : "Pick a name to post, follow and like. A preview, on Sui testnet."}
            onClick={() => router.push(social.data ? `/u/${social.data.handle}` : "/onboarding")}
          >
            <svg {...icon}>
              <rect x="3.5" y="4" width="17" height="16" rx="3.5" />
              <path d="M7.5 9h9M7.5 12.5h9M7.5 16h5" />
            </svg>
          </Row>
        ) : null}

        <Row title="Cash out" hint="Naira, to your bank account" onClick={() => router.push("/wallet/cashout")}>
          <svg {...icon}>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </Row>

        {walletConfig ? (
          <Row title="See it on Sui" hint="Every payment in and out, on the public explorer" onClick={() => window.open(walletLib.explorerAddressUrl(walletConfig!.network, wallet.address), "_blank", "noopener")}>
            <svg {...icon}>
              <path d="M14 4h6v6M20 4 10 14" />
              <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
            </svg>
          </Row>
        ) : null}

        <Row title="About" hint={update ? "A new version is ready to install" : "This version, updates, and the Android app"} onClick={() => router.push("/settings/about")}>
          <span className="flex items-center gap-2.5">
            {update ? <span className="h-2.5 w-2.5 rounded-full bg-[#16c784]" /> : null}
            <svg {...icon}>
              <circle cx="12" cy="12" r="8.5" />
              <path d="M12 11v5M12 7.6v.2" />
            </svg>
          </span>
        </Row>

        <Row
          title="Sign out"
          hint="This browser forgets the wallet. Your passkey and money stay."
          onClick={() => {
            passkeyWallet.forget();
            forgetCashoutSessions();
            forgetReactionSessions();
            router.replace("/");
          }}
        >
          <svg {...icon}>
            <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
            <path d="M10 8l-4 4 4 4M6 12h10" />
          </svg>
        </Row>
        <p className="px-1 text-xs leading-relaxed text-ink-faint">&ldquo;I already have a wallet&rdquo; opens it again after signing out.</p>
      </div>
    </AppShell>
  );
}

/** "Copy" as a pill, the way the address card wants it. */
function CopyAddress({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked */
        }
      }}
      className="mt-3 inline-flex h-9 items-center gap-2 rounded-full bg-white/15 px-4 text-sm font-bold"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

export default function SettingsPage() {
  // Render account-dependent UI only after mount (it lives in the browser).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return <WalletSettings mounted={mounted} />;
}
