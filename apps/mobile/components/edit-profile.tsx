import { useRef, useState, type Ref } from "react";
import { Keyboard, View, type TextInput } from "react-native";
import { buildUpdateProfileTx, type Profile } from "@umbra/core";
import { MOST, bytes } from "@umbra/ui/post-text";
import { toneOf } from "@umbra/ui/tones";
import { umbraConfig } from "@/lib/config";
import { MaybeDone, Said, useGasless } from "@/lib/gasless";
import { useLeft } from "@/lib/here";
import { plainly, useSaved } from "@/lib/people";
import { storePicture, type Picture } from "@/lib/picture";
import { touch } from "@/lib/touch";
import { BigField } from "./big-field";
import { PREVIEW } from "./feed-ready";
import { Field, Main, Name, Quiet, Sheet, T, Wrong, useShort } from "./kit";
import { PickFace } from "./pick-face";
import { toast } from "./toaster";

/** Change your own name, picture and bio, in a pop-up on your own colour. */
export function EditProfile({ profile, quiet = false }: { profile: Profile; /** beside another button that matters more */ quiet?: boolean }) {
  const [open, setOpen] = useState(false);
  // Every time it is opened it starts from what the profile is then.
  const [times, setTimes] = useState(0);
  const Button = quiet ? Quiet : Main;
  return (
    <>
      <Button
        label="Edit profile"
        onPress={() => {
          setTimes((n) => n + 1);
          setOpen(true);
        }}
      />
      {times > 0 ? <Edit key={times} profile={profile} open={open} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** A line or two about somebody, with what is left once it matters. */
export function AboutField({ value, onValue, disabled, ref }: { value: string; onValue: (value: string) => void; disabled?: boolean; ref?: Ref<TextInput> }) {
  const left = MOST.bio - bytes(value.trim());
  return (
    <View>
      <Name aside={left < 0 ? <TooLong by={-left} /> : left < 80 ? `${left} left` : undefined}>About you</Name>
      <Field ref={ref} multiline accessibilityLabel="About you" placeholder="A line or two" value={value} onChangeText={onValue} editable={!disabled} style={{ minHeight: 118 }} />
    </View>
  );
}

export const TooLong = ({ by }: { by: number }) => (
  <T w="bold" size={14} color="danger">
    {`${by} too long`}
  </T>
);

const STAGE = { picture: "Storing your picture…", ready: "Getting it ready…", passkey: "Waiting for your passkey…", out: "Saving…" };

function Edit({ profile, open, onClose }: { profile: Profile; open: boolean; onClose: () => void }) {
  const [name, setName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [picture, setPicture] = useState<Picture | null>(null);
  const [opening, setOpening] = useState(false);
  const [stage, setStage] = useState<keyof typeof STAGE | null>(null);
  /** closed while it was still getting ready: the passkey isn't asked any more */
  const shut = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const run = useGasless();
  const left = useLeft();
  const saved = useSaved();
  const short = useShort();
  const busy = stage !== null;

  const nameLeft = MOST.name - bytes(name.trim());
  const bioLeft = MOST.bio - bytes(bio.trim());
  const changed = picture !== null || name.trim() !== profile.displayName || bio.trim() !== (profile.bio ?? "");

  async function save() {
    Keyboard.dismiss();
    setStage(picture ? "picture" : "ready");
    setError(null);
    shut.current = false;
    try {
      const avatarBlobId = picture ? await storePicture(picture) : (profile.avatarBlobId ?? null);
      setStage("ready");
      const is = { displayName: name.trim() || profile.handle, bio: bio.trim(), avatarBlobId };
      await run(buildUpdateProfileTx(umbraConfig, { profileId: profile.id, ...is }), (at) => {
        if (at === "passkey" && shut.current) throw new Said("Not saved: you closed it before your passkey could be asked.");
        setStage(at === "passkey" ? "passkey" : "out");
      });
      touch.done();
      saved(profile, is);
      toast("Profile updated ✓");
      onClose();
    } catch (e) {
      const why = plainly(e, "Your profile wasn't changed. Try again.");
      // They have gone on to another screen: it finds them there.
      if (left() || shut.current) toast(why);
      else {
        touch.wrong();
        setError(why);
      }
      if (e instanceof MaybeDone) saved(profile);
    } finally {
      setStage(null);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        shut.current = busy;
        onClose();
      }}
      held={stage === "passkey" || stage === "out"}
      tone={toneOf(profile.owner)}
      title="Edit profile"
      top={
        <>
          <T w="bold" size={13.5} lh={1.2} style={{ marginTop: -10, marginBottom: 16 }}>
            {PREVIEW}
          </T>
          <PickFace address={profile.owner} blob={profile.avatarBlobId} picture={picture} onPicture={setPicture} onOpening={setOpening} onError={setError} disabled={busy} size={short ? 96 : 128} />
          <BigField label="Your name" empty={profile.handle} value={name} onValue={setName} editable={!busy} max={short ? 72 : 92} />
          <T w="bold" size={14} color="danger" accessibilityLiveRegion="polite" style={{ marginTop: 6, minHeight: 18 }}>
            {nameLeft < 0 ? `${-nameLeft} too long` : ""}
          </T>
        </>
      }
      foot={
        <>
          {error ? <Wrong>{error}</Wrong> : null}
          <Main label={stage ? STAGE[stage] : opening ? "Opening your picture…" : "Save"} busy={busy} disabled={opening || !changed || nameLeft < 0 || bioLeft < 0} onPress={() => void save()} />
        </>
      }
    >
      <AboutField value={bio} onValue={setBio} disabled={busy} />
    </Sheet>
  );
}
