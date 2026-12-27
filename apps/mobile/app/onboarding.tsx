import { useEffect, useRef, useState } from "react";
import { Keyboard, View, type TextInput } from "react-native";
import { useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { buildOnboardTx, type Profile } from "@umbra/core";
import { MOST, bytes } from "@umbra/ui/post-text";
import { toneOf } from "@umbra/ui/tones";
import { useAuth } from "@/lib/auth";
import { SUINS_MINT_URL, umbraConfig } from "@/lib/config";
import { MaybeDone, useFeedReady, useGasless } from "@/lib/gasless";
import { useLeft } from "@/lib/here";
import { REFRESH_AT_MS, plainly, useProfile } from "@/lib/people";
import { storePicture, type Picture } from "@/lib/picture";
import { touch } from "@/lib/touch";
import { trpc } from "@/lib/trpc";
import { BigField } from "@/components/big-field";
import { AboutField, EditProfile, TooLong } from "@/components/edit-profile";
import { Face } from "@/components/face";
import { FeedPreviewNote, PREVIEW } from "@/components/feed-ready";
import { BigTick, Bone, Field, Job, JobStuck, Main, Name, Notice, Quiet, StepIn, T, Words, Wrong, useRoom, useShort } from "@/components/kit";
import { PickFace } from "@/components/pick-face";
import { Sign } from "@/components/shopfront";
import { SignedOut } from "@/components/signed-out";
import { toast } from "@/components/toaster";

const TITLE = "Your profile";

/** Pick a name on the feed. It takes one passkey prompt, and costs nothing. */
export default function Onboarding() {
  const { address } = useAuth();
  if (!address)
    return (
      <SignedOut tone="profile" title={TITLE} words="Pick a name" note="The feed is a preview on Sui's test network: profiles may be reset. It never touches your money.">
        Open your wallet first. Your wallet is your account on the feed too.
      </SignedOut>
    );
  return <Start key={address} address={address} />;
}

function Start({ address }: { address: string }) {
  const mine = useProfile(address);
  const [made, setMade] = useState<{ handle: string; picture: Picture | null } | null>(null);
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
  return (
    <Job
      tone="profile"
      title={TITLE}
      note={PREVIEW}
      step="loading"
      top={
        <View accessibilityLabel="Loading">
          <Bone width={112} height={112} radius={56} />
          <Bone width="74%" height={64} radius={24} style={{ marginTop: 22 }} />
          <Bone width={210} height={16} radius={8} style={{ marginTop: 18, marginBottom: 6 }} />
        </View>
      }
    >
      <Bone width={64} height={18} radius={9} />
      <Bone width="100%" height={58} radius={20} style={{ marginTop: 12 }} />
      <Bone width={92} height={18} radius={9} style={{ marginTop: 26 }} />
      <Bone width="100%" height={118} radius={20} style={{ marginTop: 12 }} />
    </Job>
  );
}

/** They have one already. */
function Yours({ p }: { p: Profile }) {
  const router = useRouter();
  return (
    <Job
      tone={toneOf(p.owner)}
      title={TITLE}
      note={PREVIEW}
      step="yours"
      top={
        <View style={{ flexGrow: 1, justifyContent: "flex-end", paddingBottom: 14 }}>
          <Face address={p.owner} blob={p.avatarBlobId} size={128} />
          <T w="bold" size={19} style={{ marginTop: 22, marginBottom: 6 }}>
            You already have a profile:
          </T>
          <Sign text={`@${p.handle}`} tall={50} max={150} />
        </View>
      }
      foot={
        <>
          <Main label="See your page" onPress={() => router.replace(`/u/${p.handle}` as never)} />
          <EditProfile profile={p} quiet />
        </>
      }
    />
  );
}

const HANDLE = /^[a-z0-9_]{3,20}$/;

/** What the button says on its way. */
const STAGE = { picture: "Storing your picture…", ready: "Getting it ready…", passkey: "Waiting for your passkey…", out: "Making your profile…" } as const;

function PickName({ address, onMade }: { address: string; onMade: (handle: string, picture: Picture | null) => void }) {
  const run = useGasless();
  const qc = useQueryClient();
  const left = useLeft();
  const short = useShort();
  const page = useRoom();
  // Making a profile is a transaction, and somebody has to pay its gas. Only the server's own word closes this.
  const feed = useFeedReady().data;
  const closed = Boolean(feed?.up && !feed.canPost);
  const [handle, setHandle] = useState("");
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [picture, setPicture] = useState<Picture | null>(null);
  const [opening, setOpening] = useState(false);
  const [stage, setStage] = useState<keyof typeof STAGE | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nameField = useRef<TextInput>(null);
  const bioField = useRef<TextInput>(null);
  const busy = stage !== null;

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
  const ready = fits && !taken && nameLeft >= 0 && bioLeft >= 0 && !opening && !closed;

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
    if (!ready || busy) return;
    Keyboard.dismiss();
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
      touch.done();
      if (!left()) return onMade(handle, picture);
      // They have gone on to another screen: it finds them there, and that one still has to find out.
      toast(`Your profile is made, @${handle} ✓`);
      lookAgain(REFRESH_AT_MS);
    } catch (e) {
      const why = plainly(e, "Your profile wasn't made. Try again.");
      if (left()) toast(why);
      else {
        touch.wrong();
        setError(why);
      }
      // Somebody may have been quicker, or it went through after all: the screen then says so.
      lookAgain(e instanceof MaybeDone ? REFRESH_AT_MS : [0]);
      setStage(null);
    }
  }

  const face = short ? 96 : 116;
  return (
    <Job
      tone="profile"
      title={TITLE}
      note={PREVIEW}
      step="pick"
      held={stage === "passkey" || stage === "out"}
      top={
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 20 }}>
            <PickFace address={address} picture={picture} onPicture={setPicture} onOpening={setOpening} onError={setError} disabled={busy} size={face} />
            {/* half the size of the name itself, which is what this is about */}
            <Words room={(page - face) * 0.6}>Pick a name</Words>
          </View>
          <BigField
            label="Your handle"
            prefix="@"
            empty="handle"
            value={handle}
            onValue={(v) => setHandle(v.toLowerCase().replace(/^@+/, "").trim().slice(0, 20))}
            editable={!busy}
            autoCapitalize="none"
            max={short ? 84 : 104}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => nameField.current?.focus()}
          />
          <T w="bold" size={16} color={taken ? "danger" : "ink"} accessibilityLiveRegion="polite" style={{ marginTop: 10, minHeight: 21 }}>
            {says}
          </T>
        </>
      }
      foot={
        <>
          {error ? <Wrong>{error}</Wrong> : null}
          <Main label={stage ? STAGE[stage] : opening ? "Opening your picture…" : `Claim @${handle || "handle"}`} busy={busy} disabled={!ready} onPress={() => void claim()} />
        </>
      }
    >
      <View style={{ gap: 24 }}>
        {closed ? <Notice tone="shop">New profiles are switched on once the feed is fully set up. Check back soon.</Notice> : null}
        <View>
          <Name aside={nameLeft < 0 ? <TooLong by={-nameLeft} /> : "Optional"}>Name</Name>
          <Field ref={nameField} next={bioField} accessibilityLabel="Name" value={name} onChangeText={setName} editable={!busy} placeholder={handle || "What people call you"} autoComplete="off" />
        </View>
        <AboutField ref={bioField} value={bio} onValue={setBio} disabled={busy} />
        <FeedPreviewNote color="soft" />
      </View>
    </Job>
  );
}

/** Their name in Sui's own name service, if the server hands them out. Without an answer they do without. */
async function subname(handle: string, address: string): Promise<string | null> {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), 4000);
  try {
    const res = await fetch(SUINS_MINT_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ handle, address }), signal: late.signal });
    return res.ok ? (((await res.json()) as { subname?: string }).subname ?? null) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The feed's server reads the chain a few seconds behind; after this long, they go in without it. */
const LONG_ENOUGH_MS = 18_000;

/** It is made. The feed is a tap away as soon as it knows who they are: before that it would ask them to pick a name again. */
function Welcome({ address, handle, picture }: { address: string; handle: string; picture: Picture | null }) {
  const router = useRouter();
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
          <View style={{ flexGrow: 1, justifyContent: "flex-end", paddingTop: 40, paddingBottom: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 }}>
              <Face address={address} uri={picture?.uri} size={52} />
              <T w="black" size={24} track={-0.03} style={{ flex: 1 }}>
                Welcome to the reef
              </T>
            </View>
            <Sign text={`@${handle}`} tall={50} max={170} />
            <StepIn id={there ? "there" : waited ? "late" : "soon"}>
              <T size={18} lh={1.35} accessibilityLiveRegion="polite" style={{ marginTop: 16 }}>
                {there ? "Your page is up." : waited ? "Your page is still on its way. It will be there in a moment." : "Putting up your page. This takes a few seconds."}
              </T>
            </StepIn>
          </View>
        </>
      }
      foot={
        <>
          <Main label="See the feed" busy={!there && !waited} onPress={() => router.dismissTo("/feed" as never)} />
          {there ? <Quiet label="Your page" onPress={() => router.replace(`/u/${handle}` as never)} /> : null}
        </>
      }
    />
  );
}
