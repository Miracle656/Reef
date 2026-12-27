import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, ActivityIndicator, Keyboard, Pressable, ScrollView, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { buildCreatePostTx, type Profile } from "@umbra/core";
import { above } from "@umbra/ui/big-type";
import { MOST, MOST_QUOTE, bytes, hasLink } from "@umbra/ui/post-text";
import { toneOf } from "@umbra/ui/tones";
import { SOCIAL_EXTRAS, umbraConfig } from "@/lib/config";
import { TAKEN_BACK, TakenBack, draftFor, sendDraft, useDraft, type DraftPicture } from "@/lib/drafts";
import { MaybeDone, useGasless } from "@/lib/gasless";
import { nameOf, plainly, useProfile } from "@/lib/people";
import { choosePictures, readyPicture, storePicture } from "@/lib/picture";
import { OVER_A_QUOTE, setting } from "@/lib/poster";
import { touch } from "@/lib/touch";
import { trpc } from "@/lib/trpc";
import { UNWRITTEN } from "./big-field";
import { ComposeExtras } from "./compose-extras";
import { Face } from "./face";
import { PREVIEW } from "./feed-ready";
import { Clock, FAMILY, Glyph, Main, OnTone, Rings, Round, SIDE, StepIn, T, Tap, WIDEST, Wrong, useBack, useGround, useKeyboardRoom, useRoom } from "./kit";
import { QuoteCard } from "./quote-card";
import { toast } from "./toaster";

const MOST_PICTURES = 2;
/** From here on it says how much room is left. Read aloud, only as each of these is passed: a number on every key would talk over the writing. */
const NEARLY = [20, 50, 120] as const;

/** What it says on its way out. */
const STAGE = { pictures: "Storing your pictures…", ready: "Getting it ready…", passkey: "Waiting for your passkey…", out: "Posting…" } as const;

let pictures = 0;

/** Who the letters after the "@" can mean, whoever they name in full first. The list can still be the one for fewer letters. */
function meant(all: readonly Profile[], q: string): Profile[] {
  const far = (p: Profile) => (p.handle === q ? 0 : p.handle.startsWith(q) ? 1 : 2);
  return all.filter((p) => p.handle.includes(q) || p.displayName.toLowerCase().includes(q)).sort((a, b) => far(a) - far(b));
}

export interface ComposerProps {
  /** whose it is */
  me: string;
  title: string;
  /** answering this post */
  replyTo?: string;
  /** putting this one under one's own words */
  quote?: string;
  /** what stands there until something is written */
  empty: string;
  label: string;
  onDone: () => void;
}

/** A screen to write on, all of it in the writer's own colour. The words are read and written on it, and what sends them stays over the keyboard. */
export function Composer(props: ComposerProps) {
  return (
    <OnTone tone={toneOf(props.me)}>
      <Writing {...props} />
    </OnTone>
  );
}

/**
 * Where a post is written. The words are set the way they will stand once they
 * are posted: a few of them fill the place like a poster, and they give way as
 * there are more. The phone's version of the web's components/compose-box.tsx.
 */
function Writing({ me, title, replyTo, quote, empty, label, onDone }: ComposerProps) {
  const g = useGround();
  const insets = useSafeAreaInsets();
  const page = useRoom();
  const keyboard = useKeyboardRoom();
  const mine = useProfile(me);
  const run = useGasless();
  const qc = useQueryClient();
  const about = draftFor(me, { replyTo, quote });
  const [draft, change] = useDraft(about);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<TextInput>(null);

  // Only what was sent from this screen is taken back when it goes, and not what another one with the same draft sent.
  const sent = useRef<ReturnType<typeof sendDraft> | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      if (sent.current?.back() === "taken") toast(TAKEN_BACK);
    };
  }, []);
  /** Somewhere else by now: what went wrong finds them there, and the draft waits here. */
  const tell = (why: string) => (here.current ? setError(why) : toast(why));
  /** Only while the passkey is asked is there no way out. */
  const close = () => {
    const how = sent.current?.back();
    if (how === "asking") return;
    if (how === "taken") toast(TAKEN_BACK);
    onDone();
  };
  useBack(close);

  const { text, opening = 0 } = draft;
  const said = text.trim();
  const left = (quote ? MOST_QUOTE : MOST.post) - bytes(said);
  const stage = draft.sending?.at;
  const busy = stage !== undefined;
  const many = draft.pictures.length + opening;
  const ready = (said !== "" || draft.pictures.length > 0 || Boolean(quote)) && left >= 0 && !busy && opening === 0;
  const set = setting(text || empty, page, { company: many > 0 || hasLink(text), ...(quote ? OVER_A_QUOTE : {}) });
  const { w, size, lh, track } = set.type;
  // An accent on a capital stands above its line: there is room for it, or the field would cut it off.
  const over = Math.ceil(set.kind === "poster" ? size * Math.max(0.13, above(text || empty, lh)) : 10);

  // ---- "@" and a few letters: who is meant ----
  const words = useRef(text);
  const caret = useRef(text.length);
  /** Where the caret goes once a name is put in: said once, and then it is the phone's own again. */
  const [put, setPut] = useState<{ start: number; end: number }>();
  const [mention, setMention] = useState<{ start: number; q: string } | null>(null);
  const found = useQuery({
    queryKey: ["mention-search", mention?.q],
    queryFn: () => trpc.searchProfiles.query({ q: mention!.q, limit: 6 }),
    enabled: Boolean(mention),
    placeholderData: keepPreviousData,
  });
  const people = mention && !busy ? meant(found.data ?? [], mention.q) : [];
  const look = () => {
    const before = words.current.slice(0, caret.current);
    const m = before.match(/(^|[^\w@])@([a-z0-9_]{1,20})$/i);
    const next = m ? { start: before.length - m[2]!.length - 1, q: m[2]!.toLowerCase() } : null;
    setMention((was) => (next && was?.start === next.start && was.q === next.q ? was : next));
  };
  const write = (to: string, at: number) => {
    words.current = to;
    caret.current = at;
    change((d) => ({ ...d, text: to }));
  };
  const pick = (handle: string) => {
    if (!mention) return;
    const name = `@${handle} `;
    const end = mention.start + name.length;
    write(text.slice(0, mention.start) + name + text.slice(mention.start + 1 + mention.q.length).replace(/^ /, ""), end);
    setPut({ start: end, end });
    setMention(null);
  };

  // ---- pictures ----
  const choosing = useRef(false);
  const add = async () => {
    if (choosing.current) return;
    choosing.current = true;
    const chosen = await choosePictures(MOST_PICTURES - many).catch(() => []);
    choosing.current = false;
    if (chosen.length === 0) return;
    setError(null);
    change((d) => ({ ...d, opening: (d.opening ?? 0) + chosen.length }));
    for (const one of chosen) {
      let ready: DraftPicture[] = [];
      try {
        ready = [{ id: ++pictures, picture: await readyPicture(one, 2048) }];
      } catch (e) {
        tell((e as Error).message);
      }
      change((d) => ({ ...d, pictures: [...d.pictures, ...ready], opening: (d.opening ?? 1) - 1 }));
    }
  };

  // ---- sending ----
  /** Now, and again once the feed's server has read it from the chain. */
  const refresh = () => {
    const keys = [["feed"], ["posts-by-author"], ...(replyTo ? [["replies", replyTo], ["post-actions", replyTo]] : [])];
    for (const ms of [0, 4500, 9000]) setTimeout(() => keys.forEach((queryKey) => qc.invalidateQueries({ queryKey })), ms);
  };
  async function send() {
    if (!ready) return;
    const out = sendDraft(about);
    sent.current = out;
    setError(null);
    setMention(null);
    Keyboard.dismiss();
    out.begin(draft.pictures.length > 0 ? "pictures" : "ready");
    try {
      const media: string[] = [];
      for (const p of draft.pictures) media.push(await storePicture(p.picture));
      out.at("ready");
      // A quote carries the post it is about after its own words; the feed draws that as a card.
      const tx = buildCreatePostTx(umbraConfig, { text: quote ? `${said} /p/${quote}`.trim() : said, media, replyTo: replyTo ?? null });
      await run(tx, (at) => out.at(at === "passkey" ? "passkey" : "out"));
      out.done();
      touch.done();
      toast(replyTo ? "Reply posted ✓ — appearing shortly" : "Posted ✓ — appearing shortly");
      refresh();
      if (here.current) onDone();
    } catch (e) {
      if (e instanceof TakenBack || !out.over()) return;
      if (here.current) touch.wrong();
      tell(plainly(e, replyTo ? "Your reply didn't go out. Try again." : "Your post didn't go out. Try again."));
      if (e instanceof MaybeDone) refresh();
    } finally {
      if (sent.current === out) sent.current = null;
    }
  }

  const near = NEARLY.find((n) => left < n);
  const room = left < 0 ? `${-left} too long` : near ? `${left} left` : "";
  const aloud = stage ? STAGE[stage] : opening > 0 ? "Opening your picture…" : left < 0 ? "Too long to post" : near ? `Fewer than ${near} left` : "";
  useEffect(() => {
    if (aloud) AccessibilityInfo.announceForAccessibility(aloud);
  }, [aloud]);

  return (
    <View style={{ flex: 1, backgroundColor: g.paint }}>
      <Clock />
      <Rings />
      <View style={{ flex: 1, paddingTop: insets.top + 8, paddingBottom: keyboard }}>
        <Inside style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Round icon="close" label="Close" disabled={stage === "passkey"} onPress={close} />
          <View style={{ flex: 1 }}>
            <T w="black" size={24} track={-0.035} numberOfLines={1} accessibilityRole="header">
              {title}
            </T>
            <T w="bold" size={13.5} numberOfLines={1} lh={1.2}>
              {PREVIEW}
            </T>
          </View>
          <Face address={me} blob={mine.data?.avatarBlobId} />
        </Inside>

        <ScrollView keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false} overScrollMode="never" style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
          {/* The free place under the words belongs to them too. With the keyboard put away the field still has the focus, so it is let go of first. */}
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            style={{ flexGrow: 1 }}
            onPress={() => {
              if (busy || keyboard > 0) return;
              field.current?.blur();
              field.current?.focus();
            }}
          >
            <Inside style={{ paddingTop: 12, paddingBottom: 12 }}>
              <View>
                {/* The words once more, unseen under the field: they make it as tall as it has to be, in the same moment as their size changes. Until something is written they are what stands there. */}
                <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ paddingTop: over, paddingBottom: Math.ceil(size * 0.24) }}>
                  <T {...set.type} color={text ? "transparent" : UNWRITTEN} allowFontScaling={false} textBreakStrategy="simple">
                    {`${text || empty}\u200b`}
                  </T>
                </View>
                <TextInput
                  ref={field}
                  multiline
                  autoFocus
                  scrollEnabled={false}
                  allowFontScaling={false}
                  editable={!busy}
                  value={text}
                  selection={put}
                  accessibilityLabel={label}
                  cursorColor={g.ink}
                  selectionColor="rgba(21,21,26,0.25)"
                  onChangeText={(to) => {
                    setPut(undefined);
                    write(to, Math.min(to.length, Math.max(0, caret.current + to.length - words.current.length)));
                    look();
                  }}
                  onSelectionChange={({ nativeEvent: { selection } }) => {
                    setPut(undefined);
                    caret.current = selection.end;
                    look();
                  }}
                  onBlur={() => setMention(null)}
                  // Its foot is free room and no padding: Android draws the tail of a "g" into the one, and cuts it off at the other.
                  style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, padding: 0, paddingTop: over, fontFamily: FAMILY[w], fontSize: size, lineHeight: Math.round(size * lh), letterSpacing: track * size, color: g.ink, includeFontPadding: false, textAlignVertical: "top" }}
                />
              </View>

              {many > 0 ? (
                <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                  {draft.pictures.map((p, i) => (
                    <Added key={p.id} uri={p.picture.uri} name={`Picture ${i + 1} of your post`} remove={`Remove picture ${i + 1}`} alone={many === 1} disabled={busy} onRemove={() => change((d) => ({ ...d, pictures: d.pictures.filter((q) => q.id !== p.id) }))} />
                  ))}
                  {Array.from({ length: opening }, (_, i) => (
                    <View key={`o${i}`} style={{ flex: 1, aspectRatio: many === 1 ? 2 : 1, borderRadius: 22, backgroundColor: g.muted, alignItems: "center", justifyContent: "center" }}>
                      <ActivityIndicator color={g.ink} />
                    </View>
                  ))}
                </View>
              ) : null}

              {quote ? <QuoteCard id={quote} on={g.paint} still room={page - 32} /> : null}
              {replyTo ? (
                <View style={{ marginTop: 14 }}>
                  <T w="bold" size={15}>
                    What you&apos;re answering
                  </T>
                  <QuoteCard id={replyTo} on={g.paint} still room={page - 32} />
                </View>
              ) : null}
              {SOCIAL_EXTRAS && !busy ? <ComposeExtras add={(ref) => (text.includes(ref) ? undefined : write(`${text.trimEnd()} ${ref}`.trimStart(), text.length + ref.length + 1))} /> : null}
            </Inside>
          </Pressable>
        </ScrollView>

        <Inside style={{ paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10) + 8, gap: 10 }}>
          {people.length > 0 ? (
            <StepIn id="people" always>
              <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} accessibilityLabel="People" style={{ marginHorizontal: -SIDE }} contentContainerStyle={{ paddingHorizontal: SIDE, gap: 8 }}>
                {people.map((p) => (
                  <Person key={p.id} person={p} onPress={() => pick(p.handle)} />
                ))}
              </ScrollView>
            </StepIn>
          ) : null}
          {error ? <Wrong>{error}</Wrong> : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            {/* Kept as a view of its own: Android folds one away while it is fully seen, and moving what is in it as the draft goes brings the app down. */}
            <View collapsable={false} style={{ opacity: busy || many >= MOST_PICTURES ? 0.4 : 1 }}>
              <Round icon="picture" size={56} label={many >= MOST_PICTURES ? `A post can carry ${MOST_PICTURES} pictures` : "Add a picture"} disabled={busy || many >= MOST_PICTURES} onPress={() => void add()} />
            </View>
            <T w="bold" size={15} lh={1.2} color={left < 0 ? "danger" : "ink"} numberOfLines={2} style={{ flex: 1 }}>
              {stage ? STAGE[stage] : room}
            </T>
            <Main label={replyTo ? "Reply" : "Post"} busy={busy} disabled={!ready} onPress={() => void send()} style={{ minWidth: 124 }} />
          </View>
        </Inside>
      </View>
    </View>
  );
}

/** A tablet gets the same page, no wider than reads well. */
const Inside = ({ style, children }: { style?: object; children: ReactNode }) => <View style={[{ width: "100%", maxWidth: WIDEST, alignSelf: "center", paddingHorizontal: SIDE }, style]}>{children}</View>;

/** A picture that goes with the post: by itself in its own shape, or beside the other one. */
function Added({ uri, name, remove, alone, disabled, onRemove }: { uri: string; name: string; remove: string; alone: boolean; disabled: boolean; onRemove: () => void }) {
  const g = useGround();
  const [shape, setShape] = useState(1.5);
  return (
    <View style={{ flex: 1, borderRadius: 22, overflow: "hidden", backgroundColor: g.muted }}>
      <Image source={{ uri }} accessibilityLabel={name} contentFit="cover" transition={150} onLoad={({ source }) => setShape(source.width / source.height)} style={{ width: "100%", aspectRatio: alone ? Math.min(2.4, Math.max(0.9, shape)) : 1 }} />
      <Tap accessibilityLabel={remove} scale={0.88} disabled={disabled} onPress={onRemove} style={{ position: "absolute", right: 8, top: 8, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: g.ink, opacity: disabled ? 0.4 : 1 }}>
        <Glyph name="close" width={2.8} color={g.onInk} />
      </Tap>
    </View>
  );
}

/** Somebody the letters after an "@" can mean. */
function Person({ person: p, onPress }: { person: Profile; onPress: () => void }) {
  const g = useGround();
  const named = p.displayName !== "" && p.displayName !== p.handle;
  return (
    <Tap feel="choose" scale={0.95} accessibilityLabel={`${nameOf(p, p.owner)}, @${p.handle}`} onPress={onPress} style={{ height: 52, borderRadius: 26, paddingLeft: 5, paddingRight: 18, flexDirection: "row", alignItems: "center", gap: 9, backgroundColor: g.muted }}>
      <Face address={p.owner} blob={p.avatarBlobId} size={42} />
      <View>
        {named ? (
          <T w="bold" size={15} lh={1.2} numberOfLines={1} style={{ maxWidth: 190 }}>
            {nameOf(p, p.owner)}
          </T>
        ) : null}
        <T w={named ? "medium" : "bold"} size={named ? 13.5 : 15} lh={1.2} numberOfLines={1}>
          @{p.handle}
        </T>
      </View>
    </Tap>
  );
}
