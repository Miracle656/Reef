"use client";

import { useRef, useState } from "react";
import { buildUpdateProfileTx, type Profile } from "@umbra/core";
import { umbraConfig } from "@/lib/config";
import { MaybeDone, useGasless } from "@/lib/gasless";
import { useHere } from "@/lib/here";
import { plainly, useSaved } from "@/lib/people";
import { storePicture } from "@/lib/picture";
import { bytes, MOST } from "@/lib/post-text";
import { toneOf } from "@/lib/tones";
import { BigField } from "./big-field";
import { PREVIEW } from "./feed-ready";
import { Job, JobEnd, Name, Wrong } from "./job";
import { PickFace } from "./pick-face";
import { Sheet } from "./sheet";
import { toast } from "./toaster";
import { Button, Spinner, Textarea } from "./ui";

/** Change your own name, picture and bio, in a pop-up on your own colour. */
export function EditProfile({ profile }: { profile: Profile }) {
  const [open, setOpen] = useState(false);
  const [times, setTimes] = useState(0);
  const saving = useRef(false);
  return (
    <>
      <Button
        size="lg"
        className="w-full md:w-auto md:min-w-[220px]"
        onClick={() => {
          setTimes((n) => n + 1);
          setOpen(true);
        }}
      >
        Edit profile
      </Button>
      <Sheet open={open} onClose={() => !saving.current && setOpen(false)} label="Edit profile">
        <Edit key={times} profile={profile} saving={saving} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

/** A line or two about somebody, with what is left once it matters. */
export function AboutField({ value, onValue, readOnly }: { value: string; onValue: (value: string) => void; readOnly?: boolean }) {
  const left = MOST.bio - bytes(value.trim());
  return (
    <label className="block">
      <Name aside={left < 0 ? <span className="font-bold text-danger">{-left} too long</span> : left < 80 ? `${left} left` : undefined}>About you</Name>
      <Textarea rows={4} dir="auto" value={value} readOnly={readOnly} onChange={(e) => onValue(e.target.value)} placeholder="A line or two" />
    </label>
  );
}

function Edit({ profile, saving, onDone }: { profile: Profile; saving: { current: boolean }; onDone: () => void }) {
  const [name, setName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [picture, setPicture] = useState<Blob | null>(null);
  const [opening, setOpening] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useGasless();
  const here = useHere();
  const saved = useSaved();
  const busy = stage !== null;

  const nameLeft = MOST.name - bytes(name.trim());
  const bioLeft = MOST.bio - bytes(bio.trim());
  const changed = picture !== null || name.trim() !== profile.displayName || bio.trim() !== (profile.bio ?? "");

  async function save() {
    setStage(picture ? "Storing your picture…" : "Getting it ready…");
    saving.current = true;
    setError(null);
    try {
      const avatarBlobId = picture ? await storePicture(picture) : (profile.avatarBlobId ?? null);
      setStage("Getting it ready…");
      const is = { displayName: name.trim() || profile.handle, bio: bio.trim(), avatarBlobId };
      await run(buildUpdateProfileTx(umbraConfig, { profileId: profile.id, ...is }), (at) => setStage(at === "passkey" ? "Waiting for your passkey…" : "Saving…"));
      saved(profile, is);
      toast("Profile updated ✓");
      onDone();
    } catch (e) {
      const why = plainly(e, "Your profile wasn't changed. Try again.");
      // They have gone on to another page: it finds them there.
      if (here.current) setError(why);
      else toast(why);
      if (e instanceof MaybeDone) saved(profile);
    } finally {
      saving.current = false;
      setStage(null);
    }
  }

  return (
    <Job
      tone={toneOf(profile.owner)}
      title="Edit profile"
      note={PREVIEW}
      top={
        <>
          <PickFace address={profile.owner} blob={profile.avatarBlobId} picture={picture} onPicture={setPicture} onOpening={setOpening} onError={setError} disabled={busy} />
          <div className="mt-5">
            <BigField label="Your name" empty={profile.handle} value={name} onValue={setName} readOnly={busy} max={96} />
            <p role="status" className="mt-1.5 min-h-5 text-[14px] font-bold">
              {nameLeft < 0 ? `${-nameLeft} too long` : ""}
            </p>
          </div>
        </>
      }
    >
      <AboutField value={bio} onValue={setBio} readOnly={busy} />
      <JobEnd>
        {error ? <Wrong>{error}</Wrong> : null}
        <Button size="lg" className="w-full" disabled={busy || opening || !changed || nameLeft < 0 || bioLeft < 0} onClick={save}>
          {busy ? <Spinner /> : null}
          {stage ?? (opening ? "Opening your picture…" : "Save")}
        </Button>
      </JobEnd>
    </Job>
  );
}
