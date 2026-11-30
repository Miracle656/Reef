"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSocialAccount } from "@/lib/account";
import { buildOnboardTx, walrus } from "@umbra/core";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { FeedPreviewNote, useFeedReady } from "@/components/feed-home";
import { toast } from "@/components/toaster";
import { Avatar, Button, Card, Input, Spinner, Textarea } from "@/components/ui";
import { SUINS_MINT_URL, umbraConfig } from "@/lib/config";
import { useGasless } from "@/lib/gasless";
import { trpc } from "@/lib/trpc";

export default function OnboardingPage() {
  const account = useSocialAccount();
  const router = useRouter();
  const run = useGasless();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  // Making a profile is a transaction, and someone has to pay its gas.
  const ready = useFeedReady();
  const closed = ready.data ? !ready.data.canPost : false;

  const [handle, setHandle] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handleOk = /^[a-z0-9_]{3,20}$/.test(handle);

  async function submit() {
    if (!account) return;
    setBusy(true);
    setError(null);
    try {
      // 1. avatar -> Walrus, if one was chosen
      let avatarBlobId: string | null = null;
      if (avatar) avatarBlobId = (await walrus.upload(umbraConfig, new Uint8Array(await avatar.arrayBuffer()))).blobId;
      // 2. ask backend to mint the SuiNS leaf subname (best-effort)
      let suinsName: string | null = null;
      try {
        const res = await fetch(SUINS_MINT_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ handle, address: account.address }),
        });
        if (res.ok) suinsName = (await res.json()).subname ?? null;
      } catch {
        /* subname optional in Phase 1 */
      }
      // 3. create profile + follow set in one gasless tx (one passkey prompt)
      await run(buildOnboardTx(umbraConfig, { handle, displayName: displayName || handle, bio, avatarBlobId, suinsName }));
      toast(`Profile created ✓ — welcome to the reef, @${handle}`);
      // Wait until the indexer has ingested the profile before going home —
      // otherwise the homepage still says "One step left" and bounces the
      // user right back to an empty form.
      for (let i = 0; i < 12; i++) {
        try {
          if (await trpc.profileByAddress.query({ address: account.address })) break;
        } catch {
          /* indexer hiccup — keep waiting */
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      qc.invalidateQueries({ queryKey: ["profile-by-addr"] });
      // #10: offer a recovery passkey right after sign-up (skippable).
      router.push("/feed");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Onboarding failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Your profile" back="/feed">
      <FeedPreviewNote />
      <h1 className="mt-4 text-2xl font-bold">Create your profile</h1>
        {!account ? (
          <p className="mt-4 text-sm text-ink-soft">
            <Link href="/wallet" className="font-semibold text-accent">
              Open your wallet
            </Link>{" "}
            first to claim a handle.
          </p>
        ) : (
          <Card className="mt-5 space-y-4 p-5">
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => fileRef.current?.click()} className="relative shrink-0" aria-label="Upload profile picture">
                <Avatar name={handle || "u"} src={avatarPreview} size={64} />
                {/* plus badge — makes it obvious the circle is tappable */}
                <span className="absolute -bottom-0.5 -right-0.5 grid h-6 w-6 place-items-center rounded-full bg-accent text-white ring-2 ring-[color:var(--surface)]">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
              </button>
              <div className="text-sm text-ink-soft">
                <button type="button" onClick={() => fileRef.current?.click()} className="font-medium text-accent">
                  Upload avatar
                </button>
                <p className="text-xs">JPG or PNG</p>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setAvatar(f);
                  setAvatarPreview(f ? URL.createObjectURL(f) : null);
                }}
              />
            </div>

            <label className="block">
              <span className="text-sm font-medium">Handle</span>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-ink-faint">@</span>
                <Input
                  value={handle}
                  onChange={(e) => setHandle(e.target.value.toLowerCase())}
                  placeholder="lagoskid"
                  maxLength={20}
                />
              </div>
              {handle && !handleOk ? (
                <span className="mt-1 block text-xs text-danger">3–20 chars, a–z 0–9 _ only</span>
              ) : handle ? (
                <span className="mt-1 block text-xs text-ink-faint">@{handle} is free to claim if nobody has it</span>
              ) : null}
            </label>

            <label className="block">
              <span className="text-sm font-medium">Display name</span>
              <Input className="mt-1" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={50} />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Bio</span>
              <Textarea className="mt-1" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} />
            </label>

            {error ? <p className="text-sm text-danger">{error}</p> : null}
            {closed ? <p className="text-sm text-ink-soft">New profiles are switched on once the feed is fully set up. Check back soon.</p> : null}

            <Button className="w-full" disabled={!handleOk || busy || closed} onClick={submit}>
              {busy ? <Spinner className="border-on-ink" /> : null}
              {busy ? "Setting up your profile…" : `Claim @${handle || "handle"}`}
            </Button>
          </Card>
        )}
    </AppShell>
  );
}
