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
import { forgetLinks, openKeptLinks } from "@/lib/claim-link";
import { forgetOnrampSessions } from "@/lib/onramp";
import { FEED, walletConfig } from "@/lib/config";
import { forgetReactionSessions } from "@/lib/gasless";
import { trpc } from "@/lib/trpc";
import { passkeyWallet, usePasskeyWallet } from "@/lib/passkey-wallet";
import { useTheme } from "@/lib/theme";
import { useWebUpdate } from "@/lib/web-update";

/** A titled group of rows in one card, the way a phone's settings are grouped. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="px-1.5 pb-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-ink-faint">{title}</h2>
      <div className="wtile divide-y divide-[color:var(--glass-border)] overflow-hidden rounded-[24px] border border-[color:var(--glass-border)] bg-surface">{children}</div>
    </section>
  );
}

/** One line of a group: a coloured mark for what it is, its name, a word about it, and what a tap does. */
function Row({
  title,
  hint,
  tone,
  end = "go",
  children,
  ...props
}: {
  title: string;
  hint: string;
  /** the colour behind the icon */
  tone: string;
  /** what sits at the far end: an arrow (it goes somewhere), a switch, a mark for "opens outside", or nothing */
  end?: "go" | "out" | "none" | { on: boolean } | { open: boolean };
  children: React.ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="group flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-surface-muted" {...props}>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-[13px] ${tone}`}>{children}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-tight">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-ink-soft">{hint}</span>
      </span>
      {typeof end === "object" && "on" in end ? (
        <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300 ${end.on ? "bg-[#16c784]" : "bg-surface-muted ring-1 ring-inset ring-[color:var(--glass-border)]"}`}>
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-[left] duration-300 ${end.on ? "left-[22px]" : "left-0.5"}`} />
        </span>
      ) : end === "none" ? null : (
        <svg
          className={`h-4 w-4 shrink-0 text-ink-faint transition-transform duration-300 ${typeof end === "object" ? (end.open ? "rotate-90" : "") : "group-hover:translate-x-0.5"}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          {end === "out" ? <path d="M8 16 16 8M9 8h7v7" /> : <path d="M9 6l6 6-6 6" />}
        </svg>
      )}
    </button>
  );
}

const icon = { className: "h-5 w-5", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.1, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** The profile of the wallet-only app: the account is a passkey, so this is its address and how to keep it. */
function WalletSettings({ mounted }: { mounted: boolean }) {
  const wallet = usePasskeyWallet();
  const [leaving, setLeaving] = useState(false);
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
      {/* A phone gets one column. A wide screen gets the wallet on the left and its settings beside it, like the wallet home. */}
      <div className="mx-auto max-w-xl pb-4 lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start lg:gap-5">
        <div className="space-y-3 lg:sticky lg:top-0">
          <div className="reef-rise wtile wglow-blue relative overflow-hidden rounded-[28px] border border-[color:var(--glass-border)] bg-ink p-6 text-on-ink dark:bg-surface dark:text-ink">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] opacity-60">{social.data ? `@${social.data.handle}` : "Your wallet"}</p>
                <p className="mt-2 text-[30px] font-black leading-none tracking-tight">
                  {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}
                </p>
                <p className="mt-2 text-[13px] opacity-70">Opens with your passkey. No password, no seed phrase.</p>
              </div>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/12">
                <svg {...icon}>
                  <rect x="4" y="11" width="16" height="10" rx="2.5" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
              </span>
            </div>

            <div className="mt-6 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold opacity-60">Full address</p>
                <p className="mt-1 break-all font-mono text-[11.5px] leading-relaxed opacity-80">{wallet.address}</p>
                <CopyAddress value={wallet.address} />
              </div>
              {/* Always dark-on-white, so every scanner reads it. */}
              <div className="shrink-0 rounded-2xl bg-white p-2.5">
                <QRCodeSVG value={wallet.address} size={112} bgColor="#ffffff" fgColor="#0b0b0f" level="M" aria-label="Your wallet address as a QR code" />
              </div>
            </div>
          </div>

          <div className="reef-rise wtile grid grid-cols-3 divide-x divide-[color:var(--glass-border)] rounded-[24px] border border-[color:var(--glass-border)] bg-surface py-3.5" style={{ animationDelay: "60ms" }}>
            {facts.map(([big, small]) => (
              <div key={small} className="px-2 text-center">
                <p className="text-[17px] font-black leading-tight">{big}</p>
                <p className="mt-0.5 text-xs text-ink-soft">{small}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 space-y-5 lg:mt-0">
          <div className="reef-rise" style={{ animationDelay: "90ms" }}>
            <Group title="Keeping it safe">
              <Row title="Your passkey" hint="How this wallet opens, and how to keep it" tone="bg-accent text-on-accent" end={{ open: passkeyOpen }} aria-expanded={passkeyOpen} onClick={() => setPasskeyOpen((v) => !v)}>
                <svg {...icon}>
                  <rect x="4" y="11" width="16" height="10" rx="2.5" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
              </Row>
              {passkeyOpen ? (
                <div className="bg-surface-muted px-5 py-4">
                  <p className="text-sm leading-relaxed text-ink-soft">
                    This wallet opens with a passkey kept by the password manager on your phone or computer (Google Password Manager, iCloud Keychain and
                    the like). ReeF holds no copy and can&apos;t reset it.
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                    If the passkey is deleted, nobody can reach the money in this wallet. Keep it, and keep your password manager&apos;s sync or backup on.
                  </p>
                </div>
              ) : null}
              <Row title="Quantum-safe signing" hint="A second key, made by your passkey. A preview." tone="bg-aqua text-[#15151a]" onClick={() => router.push("/settings/quantum")}>
                <svg {...icon}>
                  <path d="M12 3l7 3v5.5c0 4.2-2.9 7.9-7 9.5-4.1-1.6-7-5.3-7-9.5V6l7-3z" />
                  <path d="M9 12l2.2 2.2L15 10.4" />
                </svg>
              </Row>
            </Group>
          </div>

          <div className="reef-rise" style={{ animationDelay: "130ms" }}>
            <Group title="Money">
              <Row title="Shop" hint="Your prices, your sales and refunds" tone="bg-sun text-[#15151a]" onClick={() => router.push("/wallet/shop")}>
                <svg {...icon}>
                  <path d="M4 9.5 5.5 4h13L20 9.5M4 9.5V20h16V9.5M4 9.5h16M9.5 20v-5.5h5V20" />
                </svg>
              </Row>
              <Row title="Cash out" hint="Naira, to your bank account" tone="bg-[#16c784] text-[#04240f]" onClick={() => router.push("/wallet/cashout")}>
                <svg {...icon}>
                  <path d="M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />
                </svg>
              </Row>
              {walletConfig ? (
                <Row
                  title="See it on Sui"
                  hint="Every payment in and out, on the public explorer"
                  tone="bg-surface-muted text-ink"
                  end="out"
                  onClick={() => window.open(walletLib.explorerAddressUrl(walletConfig!.network, wallet.address), "_blank", "noopener")}
                >
                  <svg {...icon}>
                    <circle cx="12" cy="12" r="8.5" />
                    <path d="M3.5 12h17M12 3.5c2.5 2.4 3.7 5.2 3.7 8.5s-1.2 6.100-3.700 8.500c-2.500-2.400-3.700-5.200-3.700-8.500s1.200-6.100 3.700-8.500z" />
                  </svg>
                </Row>
              ) : null}
            </Group>
          </div>

          <div className="reef-rise" style={{ animationDelay: "170ms" }}>
            <Group title="This device">
              <Row title="Dark mode" hint="How the wallet looks on this device" tone="bg-ink text-on-ink" end={{ on: theme.dark }} role="switch" aria-checked={theme.dark} onClick={theme.toggle}>
                <svg {...icon}>
                  <path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z" />
                </svg>
              </Row>
              {FEED ? (
                <Row
                  title={social.data ? `@${social.data.handle}` : "Join the feed"}
                  hint={social.data ? "Your profile on the feed (a preview, on Sui testnet)" : "Pick a name to post, follow and like. A preview, on Sui testnet."}
                  tone="bg-coral text-[#15151a]"
                  onClick={() => router.push(social.data ? `/u/${social.data.handle}` : "/onboarding")}
                >
                  <svg {...icon}>
                    <rect x="3.5" y="4" width="17" height="16" rx="3.5" />
                    <path d="M7.5 9h9M7.5 12.500h9M7.500 16h5" />
                  </svg>
                </Row>
              ) : null}
              <Row title="About" hint={update ? "A new version is ready to install" : "This version, updates, and the Android app"} tone="bg-surface-muted text-ink" onClick={() => router.push("/settings/about")}>
                <span className="relative">
                  {update ? <span className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full bg-[#16c784] ring-2 ring-surface" /> : null}
                  <svg {...icon}>
                    <circle cx="12" cy="12" r="8.5" />
                    <path d="M12 11v5M12 7.600v.200" />
                  </svg>
                </span>
              </Row>
            </Group>
          </div>

          <div className="reef-rise" style={{ animationDelay: "210ms" }}>
            <div className="wtile overflow-hidden rounded-[24px] border border-[color:var(--glass-border)] bg-surface">
              <Row
                title="Sign out"
                hint="This browser forgets the wallet. Your passkey and money stay."
                tone="bg-[color:color-mix(in_srgb,var(--danger,#e5484d)_14%,transparent)] text-danger"
                end="none"
                onClick={() => {
                  // A link this browser made can only be sent again from here: say so before it is forgotten.
                  const open = wallet ? openKeptLinks(wallet.address).length : 0;
                  if (open > 0 && !leaving) return setLeaving(true);
                  passkeyWallet.forget();
                  forgetCashoutSessions();
                  forgetOnrampSessions();
                  forgetLinks();
                  forgetReactionSessions();
                  router.replace("/");
                }}
              >
                <svg {...icon}>
                  <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
                  <path d="M10 8l-4 4 4 4M6 12h10" />
                </svg>
              </Row>
            </div>
            {leaving ? (
              <p role="status" className="mt-2 rounded-2xl bg-surface-muted p-3.5 text-[13.5px] leading-relaxed text-ink">
                <b>Links are still waiting to be opened.</b> Signing out makes this browser forget them, so you couldn&apos;t send them again from here. They still work, and you can take
                the money back after signing in again. Tap Sign out once more to go on.
              </p>
            ) : null}
            <p className="px-1.5 pt-2 text-xs leading-relaxed text-ink-faint">&ldquo;I already have a wallet&rdquo; opens it again after signing out.</p>
          </div>
        </div>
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
      className="mt-3 inline-flex h-9 items-center gap-2 rounded-full bg-white/15 px-4 text-sm font-bold transition-transform active:scale-95 dark:bg-surface-muted"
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
