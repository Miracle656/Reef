"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { buildOnboardTx, type Profile } from "@umbra/core";
import { useSocialAccount } from "@/lib/account";
import { SUINS_MINT_URL, umbraConfig } from "@/lib/config";
import { MaybeDone, useGasless } from "@/lib/gasless";
import { useHere } from "@/lib/here";
import { plainly, REFRESH_AT_MS, useProfile } from "@/lib/people";
import { storePicture } from "@/lib/picture";
import { bytes, MOST } from "@/lib/post-text";
import { toneOf } from "@/lib/tones";
import { trpc } from "@/lib/trpc";
import { BigField } from "@/components/big-field";
import { AboutField } from "@/components/edit-profile";
import { FeedPreviewNote, PREVIEW, useFeedReady } from "@/components/feed-ready";
import { BigTick, GoLink, Job, JobEnd, JobPage, JobSkeleton, JobStuck, Name, Notice, Wrong } from "@/components/job";
import { Face } from "@/components/people";
import { PickFace } from "@/components/pick-face";
import { Sign } from "@/components/shopfront";
import { SignedOut } from "@/components/signed-out";
import { toast } from "@/components/toaster";
import { Button, Input, Spinner } from "@/components/ui";

const TITLE = "Your profile";

/** Pick a name on the feed. It takes one passkey prompt, and costs nothing. */
export default function OnboardingPage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const address = useSocialAccount()?.address;
  if (mounted && !address)
    return (
      <SignedOut tone="profile" words={["Pick", "a name"]} title={TITLE} note="The feed is a preview on Sui's test network: profiles may be reset. It never touches your money.">
        Open your wallet first. Your wallet is your account on the feed too.
      </SignedOut>
    );
  return <JobPage href="/feed">{mounted && address ? <Start key={address} address={address} /> : <JobSkeleton tone="profile" title={TITLE} note={PREVIEW} />}</JobPage>;
}

function Start({ address }: { address: string }) {
  const mine = useProfile(address);
  const [made, setMade] = useState<{ handle: string; picture: Blob | null } | null>(null);
  if (made) return <Welcome address={address} {...made} />;
  if (mine.data) return <Yours p={mine.data} />;
  // What is known stays: asked again and not answered, the form would go with everything in it.
  if (mine.data === null) return <PickName address={address} onMade={(handle, picture) => setMade({ handle, picture })} />;
  if (mine.isError)
    return (
      <JobStuck tone="profile" title={TITLE} note={PREVIEW} onRetry={() => void mine.refetch()}>
        The feed can&apos;t be reached right now.
      </JobStuck>
    );
  return <JobSkeleton tone="profile" title={TITLE} note={PREVIEW} />;
}

/** They have one already. */
const Yours = ({ p }: { p: Profile }) => (
  <Job
    tone={toneOf(p.owner)}
    title={TITLE}
    note={PREVIEW}
    step="yours"
    top={
      <div className="mt-auto">
        <Face address={p.owner} blob={p.avatarBlobId} className="h-28 w-28" />
        <p className="mt-5 text-[19px] font-bold">You already have a profile:</p>
        <div className="mt-1">
          <Sign text={`@${p.handle}`} tall={50} max={150} />
        </div>
        <GoLink href={`/u/${p.handle}`} className="mt-7">
          See your page
        </GoLink>
      </div>
    }
  />
);

const HANDLE = /^[a-z0-9_]{3,20}$/;

/** What the button says on its way. */
const STAGE = { picture: "Storing your picture…", ready: "Getting it ready…", passkey: "Waiting for your passkey…", out: "Making your profile…" } as const;

function PickName({ address, onMade }: { address: string; onMade: (handle: string, picture: Blob | null) => void }) {
  const run = useGasless();
  const qc = useQueryClient();
  // Making a profile is a transaction, and somebody has to pay its gas.
  const closed = useFeedReady().data?.canPost === false;
  const [handle, setHandle] = useState("");
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [picture, setPicture] = useState<Blob | null>(null);
  const [opening, setOpening] = useState(false);
  const [stage, setStage] = useState<keyof typeof STAGE | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = stage !== null;
  const here = useHere();

  // Whether somebody has it, asked once the typing stops.
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setAsked(handle), 300);
    return () => clearTimeout(t);
  }, [handle]);
  const fits = HANDLE.test(handle);
  // Kept apart from the page of whoever is called that: "nobody" is true only until this is done.
  const free = useQuery({ queryKey: ["handle-free", asked], queryFn: async () => (await trpc.profileByHandle.query({ handle: asked })) === null, enabled: HANDLE.test(asked) });
  const known = fits && asked === handle && free.data !== undefined;
  const taken = known && !free.data;

  const nameLeft = MOST.name - bytes(name.trim());
  const bioLeft = MOST.bio - bytes(bio.trim());
  const ready = fits && !taken && nameLeft >= 0 && bioLeft >= 0 && !busy && !opening && !closed;

  const says = !handle
    ? "3 to 20 letters, numbers or _"
    : /[^a-z0-9_]/.test(handle)
      ? "Only letters from a to z, numbers and _"
      : handle.length < 3
        ? "At least 3 letters or numbers"
        : taken
          ? `Somebody has @${handle} already`
          : known
            ? `@${handle} is free`
            : free.isError
              ? ""
              : "Checking…";

  /** Who they are, asked again now and while the feed's server reads it from the chain. */
  const lookAgain = (times: readonly number[]) => {
    for (const ms of times)
      setTimeout(() => {
        qc.invalidateQueries({ queryKey: ["handle-free", handle] });
        qc.invalidateQueries({ queryKey: ["profile-by-addr", address] });
      }, ms);
  };
  async function claim() {
    if (!ready) return;
    setError(null);
    try {
      let avatarBlobId: string | null = null;
      if (picture) {
        setStage("picture");
        avatarBlobId = await storePicture(picture);
      }
      setStage("ready");
      // Profile and follow list in one step: one passkey prompt.
      const tx = buildOnboardTx(umbraConfig, { handle, displayName: name.trim() || handle, bio: bio.trim(), avatarBlobId, suinsName: await subname(handle, address) });
      await run(tx, (at) => setStage(at === "passkey" ? "passkey" : "out"));
      if (here.current) return onMade(handle, picture);
      // They have gone on to another page: it finds them there, and that page still has to find out.
      toast(`Your profile is made, @${handle} ✓`);
      lookAgain(REFRESH_AT_MS);
    } catch (e) {
      const why = plainly(e, "Your profile wasn't made. Try again.");
      if (here.current) setError(why);
      else toast(why);
      // Somebody may have been quicker, or it went through after all: the page then says so.
      lookAgain(e instanceof MaybeDone ? REFRESH_AT_MS : [0]);
      setStage(null);
    }
  }

  return (
    <Job
      tone="profile"
      title={TITLE}
      note={PREVIEW}
      step="pick"
      top={
        <>
          <PickFace address={address} picture={picture} onPicture={setPicture} onOpening={setOpening} onError={setError} disabled={busy} />
          <h2 className="mt-6 text-[clamp(40px,11vw,60px)] font-black leading-[0.92] tracking-[-0.03em] @3xl:text-[60px]">Pick a name</h2>
          <div className="mt-4">
            <BigField label="Your handle" prefix="@" empty="handle" value={handle} onValue={(v) => setHandle(v.toLowerCase().replace(/^@+/, "").trim().slice(0, 20))} readOnly={busy} autoCapitalize="none" max={110} aria-invalid={taken || undefined} aria-describedby="handle-says" />
          </div>
          <p id="handle-says" role="status" className={`mt-2 min-h-[22px] text-[16px] font-bold ${taken ? "text-danger" : ""}`}>
            {says}
          </p>
        </>
      }
    >
      <div className="space-y-6">
        <label className="block">
          <Name aside={nameLeft < 0 ? <span className="font-bold text-danger">{-nameLeft} too long</span> : "Optional"}>Name</Name>
          <Input dir="auto" value={name} readOnly={busy} onChange={(e) => setName(e.target.value)} placeholder={handle || "What people call you"} autoComplete="off" />
        </label>
        <AboutField value={bio} onValue={setBio} readOnly={busy} />
      </div>
      <JobEnd>
        <FeedPreviewNote className="text-ink-soft" />
        {closed ? <Notice tone="shop">New profiles are switched on once the feed is fully set up. Check back soon.</Notice> : null}
        {error ? <Wrong>{error}</Wrong> : null}
        <Button size="lg" className="w-full" disabled={!ready} onClick={claim}>
          {busy ? <Spinner /> : null}
          <span className="truncate">{stage ? STAGE[stage] : opening ? "Opening your picture…" : `Claim @${handle || "handle"}`}</span>
        </Button>
      </JobEnd>
    </Job>
  );
}

/** Their name in Sui's own name service, if the server hands them out. Without an answer they do without. */
async function subname(handle: string, address: string): Promise<string | null> {
  try {
    const res = await fetch(SUINS_MINT_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ handle, address }), signal: AbortSignal.timeout(4000) });
    return res.ok ? ((await res.json()).subname ?? null) : null;
  } catch {
    return null;
  }
}

/** The feed's server reads the chain a few seconds behind; after this long, they go in without it. */
const LONG_ENOUGH_MS = 18_000;

/** It is made. The feed is a tap away as soon as it knows who they are: before that it would ask them to pick a name again. */
function Welcome({ address, handle, picture }: { address: string; handle: string; picture: Blob | null }) {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), LONG_ENOUGH_MS);
    return () => clearTimeout(t);
  }, []);
  // The same answer the feed asks for, so it is there when they arrive. Their page finds it too.
  const mine = useProfile(address, true);
  const qc = useQueryClient();
  useEffect(() => {
    if (mine.data) qc.setQueryData(["profile-by-handle", mine.data.handle], mine.data);
  }, [mine.data, qc]);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!picture) return;
    const url = URL.createObjectURL(picture);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [picture]);
  const there = Boolean(mine.data);
  return (
    <Job
      tone={toneOf(address)}
      title="Welcome"
      note={PREVIEW}
      step="made"
      top={
        <>
          <BigTick />
          <div className="mt-auto pt-10">
            <p className="flex items-center gap-3 text-[22px] font-black tracking-[-0.025em]">
              <Face address={address} src={src} className="h-12 w-12" /> Welcome to the reef
            </p>
            <div className="mt-2">
              <Sign text={`@${handle}`} tall={50} max={170} />
            </div>
            <p role="status" className="mt-4 text-[17px] font-medium">
              {there ? "Your page is up." : waited ? "Your page is still on its way. It will be there in a moment." : "Putting up your page. This takes a few seconds."}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {there || waited ? (
                <GoLink href="/feed">See the feed</GoLink>
              ) : (
                <Button size="lg" disabled>
                  <Spinner /> See the feed
                </Button>
              )}
              {there ? (
                <GoLink href={`/u/${handle}`} quiet>
                  Your page
                </GoLink>
              ) : null}
            </div>
          </div>
        </>
      }
    />
  );
}
