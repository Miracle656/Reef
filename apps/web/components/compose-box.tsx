"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { buildCreatePostTx, type Post, type Profile } from "@umbra/core";
import { useSocialAccount } from "@/lib/account";
import { above } from "@/lib/big-type";
import { SOCIAL_EXTRAS, umbraConfig } from "@/lib/config";
import { draftFor, sendDraft, TAKEN_BACK, TakenBack, useDraft, type Draft, type Taken } from "@/lib/drafts";
import { MaybeDone, useGasless } from "@/lib/gasless";
import { nameOf, plainly, useProfile } from "@/lib/people";
import { readyPicture, storePicture } from "@/lib/picture";
import { bytes, hasLink, MOST, MOST_QUOTE } from "@/lib/post-text";
import { setting } from "@/lib/poster";
import { toneOf } from "@/lib/tones";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ComposeExtras } from "./compose-extras";
import { GLYPH, Glyph } from "./glyph";
import { Face } from "./people";
import { OVER_A_QUOTE, QuoteCard } from "./quote-card";
import { toast } from "./toaster";
import { Button, Spinner } from "./ui";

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

/**
 * Where a post is written. The words are set the way they will stand once they
 * are posted: a few of them fill the place like a poster, and they give way as
 * there are more. Behind the field the same words are laid out unseen, and
 * they make it as tall as it has to be.
 */
export function Composer({
  replyTo,
  quote,
  empty = "Say something",
  label = "Your post",
  lean = false,
  autoFocus = false,
  onPosted,
  stop,
}: {
  /** answering this post */
  replyTo?: string;
  /** putting this one under one's own words */
  quote?: Post;
  /** what stands there until something is written */
  empty?: string;
  label?: string;
  /** on a phone, only the words until somebody starts */
  lean?: boolean;
  autoFocus?: boolean;
  onPosted?: () => void;
  /** what this is in is about to close: takes back what was just sent from here, if that can still be done */
  stop?: { current: () => Taken };
}) {
  const me = useSocialAccount()?.address ?? "";
  const run = useGasless();
  const qc = useQueryClient();
  const about = draftFor(me, { replyTo, quote: quote?.id });
  const [draft, change] = useDraft(about);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const adder = useRef<HTMLButtonElement>(null);
  const caret = useRef<number | null>(null);

  // Only what was sent from this box is taken back when it goes, and not what another one with the same draft sent.
  const sent = useRef<ReturnType<typeof sendDraft> | null>(null);
  const own = useRef<() => Taken>(() => "nothing");
  const back = stop ?? own;
  back.current = () => sent.current?.back() ?? "nothing";
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      if (back.current() === "taken") toast(TAKEN_BACK);
    };
  }, [back]);
  /** Somewhere else by now: what went wrong finds them there, and the draft waits here. */
  const tell = (why: string) => (here.current ? setError(why) : toast(why));

  const { text, opening = 0 } = draft;
  const said = text.trim();
  const left = (quote ? MOST_QUOTE : MOST.post) - bytes(said);
  const stage = draft.sending?.at;
  const busy = stage !== undefined;
  const many = draft.pictures.length + opening;
  const ready = (said !== "" || draft.pictures.length > 0 || Boolean(quote)) && left >= 0 && !busy && opening === 0;
  const set = setting(text || empty, { company: many > 0 || hasLink(text), ...(quote ? OVER_A_QUOTE : {}) });
  const open = !lean || touched || text !== "" || many > 0;

  // ---- "@" and a few letters: who is meant ----
  const [mention, setMention] = useState<{ start: number; q: string; /** the one the arrow keys are on */ on?: string } | null>(null);
  const list = useId();
  const found = useQuery({
    queryKey: ["mention-search", mention?.q],
    queryFn: () => trpc.searchProfiles.query({ q: mention!.q, limit: 6 }),
    enabled: Boolean(mention),
    placeholderData: keepPreviousData,
  });
  const people = mention && !busy ? meant(found.data ?? [], mention.q) : [];
  const at = Math.max(0, people.findIndex((p) => p.handle === mention?.on));

  const look = (el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart ?? el.value.length);
    const m = before.match(/(^|[^\w@])@([a-z0-9_]{1,20})$/i);
    const next = m ? { start: before.length - m[2]!.length - 1, q: m[2]!.toLowerCase() } : null;
    setMention((was) => (next && was?.start === next.start && was.q === next.q ? was : next));
  };
  const pick = (handle: string) => {
    if (!mention) return;
    const name = `@${handle} `;
    const to = text.slice(0, mention.start) + name + text.slice(mention.start + 1 + mention.q.length).replace(/^ /, "");
    const end = mention.start + name.length;
    setMention(null);
    field.current?.focus();
    // They go on from the end of the name: now, or once it stands there.
    if (to === text) return field.current?.setSelectionRange(end, end);
    caret.current = end;
    change((d) => ({ ...d, text: to }));
  };
  useLayoutEffect(() => {
    if (caret.current === null) return;
    field.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [text]);
  // The one the arrow keys are on is always in sight.
  const chosen = people.length > 0 ? `${list}-${at}` : undefined;
  useEffect(() => {
    if (chosen) document.getElementById(chosen)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [chosen]);

  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      return void send();
    }
    if (people.length === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setMention((was) => was && { ...was, on: people[(at + (e.key === "ArrowDown" ? 1 : people.length - 1)) % people.length]!.handle });
    } else if (e.key === "Enter" || e.key === "Tab") {
      const { handle } = people[at]!;
      // The list can still be the one for fewer letters: then only somebody written out in full, or chosen with the arrows, is surely meant.
      if (found.isPlaceholderData && handle !== mention?.q && !mention?.on) return;
      e.preventDefault();
      pick(handle);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      setMention(null);
    }
  };

  // ---- pictures ----
  const add = async (chosen: Iterable<File> | null) => {
    const all = [...(chosen ?? [])];
    if (all.length === 0 || busy) return;
    const room = MOST_PICTURES - many;
    setError(all.length > room ? `A post can carry ${MOST_PICTURES} pictures.` : null);
    const taken = all.slice(0, Math.max(0, room));
    change((d) => ({ ...d, opening: (d.opening ?? 0) + taken.length }));
    for (const file of taken) {
      let one: Draft["pictures"] = [];
      try {
        const blob = await readyPicture(file, 2048);
        one = [{ id: ++pictures, blob, url: URL.createObjectURL(blob) }];
      } catch (e) {
        tell((e as Error).message);
      }
      change((d) => ({ ...d, pictures: [...d.pictures, ...one], opening: (d.opening ?? 1) - 1 }));
    }
  };
  const remove = (id: number) => {
    change((d) => ({ ...d, pictures: d.pictures.filter((p) => p.id !== id) }));
    // The button that was pressed goes with it, so the keyboard moves on to the one that adds.
    setTimeout(() => adder.current?.focus({ preventScroll: true }));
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
    out.begin(draft.pictures.length > 0 ? "pictures" : "ready");
    try {
      const media: string[] = [];
      for (const p of draft.pictures) media.push(await storePicture(p.blob));
      out.at("ready");
      // A quote carries the post it is about after its own words; the feed draws that as a card.
      const tx = buildCreatePostTx(umbraConfig, { text: quote ? `${said} /p/${quote.id}`.trim() : said, media, replyTo: replyTo ?? null });
      await run(tx, (at) => out.at(at === "passkey" ? "passkey" : "out"));
      out.done();
      toast(replyTo ? "Reply posted ✓ — appearing shortly" : "Posted ✓ — appearing shortly");
      refresh();
      if (!here.current) return;
      setTouched(false);
      field.current?.blur();
      onPosted?.();
    } catch (e) {
      if (e instanceof TakenBack || !out.over()) return;
      tell(plainly(e, replyTo ? "Your reply didn't go out. Try again." : "Your post didn't go out. Try again."));
      if (e instanceof MaybeDone) refresh();
    } finally {
      if (sent.current === out) sent.current = null;
    }
  }

  const near = NEARLY.find((n) => left < n);
  const room = left < 0 ? `${-left} too long` : near ? `${left} left` : "";
  const aloud = stage ? STAGE[stage] : opening > 0 ? "Opening your picture…" : left < 0 ? "Too long to post" : near ? `Fewer than ${near} left` : "";

  const type = cn("col-start-1 row-start-1 block w-full min-w-0 p-0 transition-[font-size] duration-150 motion-reduce:transition-none", set.className, set.kind === "poster" && "pb-[0.16em]");
  // An accent on a capital stands above its line, and the box cuts off what is outside it.
  const high = set.kind === "poster" ? { paddingTop: `${Math.max(0.13, above(text || empty, Number(set.style?.lineHeight))).toFixed(3)}em` } : null;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div className="grid @container">
        <div aria-hidden dir="auto" className={cn(type, "invisible")} style={{ ...set.style, ...high }}>
          {`${text || empty}\u200b`}
        </div>
        <textarea
          ref={field}
          data-first=""
          autoFocus={autoFocus}
          rows={1}
          dir="auto"
          value={text}
          readOnly={busy}
          aria-label={label}
          aria-autocomplete="list"
          aria-controls={people.length > 0 ? list : undefined}
          aria-activedescendant={chosen}
          aria-invalid={left < 0}
          placeholder={empty}
          onFocus={() => setTouched(true)}
          onBlur={() => setMention(null)}
          onChange={(e) => {
            const to = e.target.value;
            change((d) => ({ ...d, text: to }));
            look(e.target);
          }}
          onSelect={(e) => look(e.currentTarget)}
          onKeyDown={keys}
          onPaste={(e) => {
            const pasted = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
            if (pasted.length === 0) return;
            e.preventDefault();
            void add(pasted);
          }}
          className={cn(type, "h-full resize-none overflow-hidden bg-transparent caret-current outline-none placeholder:text-current placeholder:opacity-60")}
          style={{ ...set.style, ...high }}
        />
      </div>

      {people.length > 0 ? (
        <ul id={list} role="listbox" aria-label="People" className="job-in -mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {people.map((p, i) => (
            <li
              key={p.id}
              id={`${list}-${i}`}
              role="option"
              aria-selected={`${list}-${i}` === chosen}
              // the field keeps the focus, and with it a phone keeps its keyboard up
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p.handle)}
              className={cn("flex h-12 shrink-0 cursor-pointer items-center gap-2 rounded-full py-1 pl-1 pr-4 text-[15px] font-bold leading-tight", `${list}-${i}` === chosen ? "bg-ink text-on-ink" : "bg-ink/10")}
            >
              <Face address={p.owner} blob={p.avatarBlobId} className="h-10 w-10" />
              <span>
                {p.displayName && p.displayName !== p.handle ? <bdi className="block max-w-[190px] truncate">{nameOf(p, p.owner)}</bdi> : null}
                <span className={p.displayName && p.displayName !== p.handle ? "text-[13px] font-medium" : ""}>@{p.handle}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {many > 0 ? (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {draft.pictures.map((p, i) => (
            <div key={p.id} className={cn("relative overflow-hidden rounded-[22px] bg-ink/10", many === 1 && "col-span-2")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Picture ${i + 1} of your post`} className={many === 1 ? "max-h-[420px] w-full object-cover" : "aspect-square w-full object-cover"} />
              <button type="button" disabled={busy} aria-label={`Remove picture ${i + 1}`} onClick={() => remove(p.id)} className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full bg-[#15151a] text-[#f6f5f1] transition-transform active:scale-90 disabled:opacity-40">
                <Glyph d={GLYPH.close} width={2.8} />
              </button>
            </div>
          ))}
          {Array.from({ length: opening }, (_, i) => (
            <div key={`o${i}`} className={cn("grid place-items-center rounded-[22px] bg-ink/10", many === 1 ? "col-span-2 aspect-[2/1]" : "aspect-square")}>
              <Spinner />
            </div>
          ))}
        </div>
      ) : null}

      {quote ? <QuoteCard id={quote.id} on={toneOf(me)} still /> : null}
      {SOCIAL_EXTRAS && open && !busy ? <ComposeExtras add={(ref) => change((d) => (d.text.includes(ref) ? d : { ...d, text: `${d.text.trimEnd()} ${ref}`.trimStart() }))} /> : null}

      <p role="alert" className={error ? "mt-3 text-[15px] font-bold leading-snug text-danger" : "sr-only"}>
        {error}
      </p>

      <div className={cn("mt-4 items-center gap-2", open ? "flex" : "hidden md:flex")}>
        <button ref={adder} type="button" onClick={() => files.current?.click()} disabled={busy || many >= MOST_PICTURES} aria-label="Add a picture" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink/10 transition-transform active:scale-90 disabled:opacity-40">
          <Glyph d={GLYPH.picture} className="h-[22px] w-[22px]" width={2.2} />
        </button>
        <input
          ref={files}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void add([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <p className={cn("min-w-0 flex-1 text-[14px] font-bold leading-tight", left < 0 ? "text-danger" : "text-ink-soft")}>{stage ? STAGE[stage] : room}</p>
        <p role="status" className="sr-only">
          {aloud}
        </p>
        <Button type="submit" disabled={!ready} className="min-w-[92px] text-[16px]">
          {busy ? <Spinner /> : null}
          {replyTo ? "Reply" : "Post"}
        </Button>
      </div>
    </form>
  );
}

/** The composer in the page, on the writer's own colour, with their face beside the first word. */
export function ComposerBlock({ replyTo, empty, label, lean }: { replyTo?: string; empty?: string; label?: string; lean?: boolean }) {
  const me = useSocialAccount()?.address;
  const mine = useProfile(me);
  if (!me) return null;
  return (
    <Own address={me}>
      <div className="flex gap-3">
        <Face address={me} blob={mine.data?.avatarBlobId} />
        <div className="min-w-0 flex-1 pt-0.5">
          <Composer replyTo={replyTo} empty={empty} label={label} lean={lean} />
        </div>
      </div>
    </Own>
  );
}

const Own = ({ address, children }: { address: string; children: ReactNode }) => (
  <section className="on-tint overflow-clip rounded-[28px] p-4 md:p-5" style={{ background: toneOf(address) }}>
    {children}
  </section>
);
