"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * What somebody is writing, kept while the app is open: closing the pop-up by
 * mistake, or looking at another page first, doesn't lose it. The box on the
 * feed and the one in the pop-up are the same draft. It is never stored.
 */
export interface DraftPicture {
  id: number;
  blob: Blob;
  /** to show it with */
  url: string;
}
export interface Draft {
  text: string;
  pictures: readonly DraftPicture[];
  /** how many more are still being opened */
  opening?: number;
  /** where it is on its way out, and which press sent it. Every box it stands in is held then, so it can't go out twice or be written over. */
  sending?: { at: Stage; by: object };
}
/** Its pictures are being stored, it is being made ready, the passkey is asked, it is on its way. */
type Stage = "pictures" | "ready" | "passkey" | "out";

const EMPTY: Draft = { text: "", pictures: [] };
const drafts = new Map<string, Draft>();
const watching = new Set<() => void>();
const subscribe = (told: () => void) => {
  watching.add(told);
  return () => void watching.delete(told);
};

/** What a draft is for: a new post, an answer to one, words over one. */
export const draftFor = (me: string, to: { replyTo?: string; quote?: string }) => `${me} ${to.replyTo ? `reply ${to.replyTo}` : to.quote ? `quote ${to.quote}` : "new"}`;

function change(about: string, to: ((was: Draft) => Draft) | null) {
  const was = drafts.get(about) ?? EMPTY;
  const next = to ? to(was) : EMPTY;
  if (next === was) return;
  for (const p of was.pictures) if (!next.pictures.includes(p)) URL.revokeObjectURL(p.url);
  if (next.text || next.pictures.length || next.opening || next.sending) drafts.set(about, next);
  else drafts.delete(about);
  watching.forEach((told) => told());
}

/** The draft, and how to change it. `null` clears it. */
export function useDraft(about: string): [Draft, (to: ((was: Draft) => Draft) | null) => void] {
  const draft = useSyncExternalStore(
    subscribe,
    () => drafts.get(about) ?? EMPTY,
    () => EMPTY,
  );
  return [draft, useCallback((to) => change(about, to), [about])];
}

/** It was taken back before anything was signed. Whoever took it back has said so. */
export class TakenBack extends Error {}
export type Taken = "nothing" | "taken" | "asking";
export const TAKEN_BACK = "Not posted. What you wrote is still there.";

/** One press of "Post": it says where the draft is on its way out, and finds out there if it was taken back. */
export function sendDraft(about: string) {
  const by = {};
  const mine = () => drafts.get(about)?.sending?.by === by;
  return {
    begin: (at: Stage) => change(about, (d) => ({ ...d, sending: { at, by } })),
    at: (at: Stage) => {
      if (!mine()) throw new TakenBack();
      change(about, (d) => ({ ...d, sending: { at, by } }));
    },
    done: () => mine() && change(about, null),
    /** It didn't go out: the words are theirs again. False if it had been taken back by then: it has nothing more to say. */
    over: () => {
      const own = mine();
      if (own) change(about, (d) => ({ ...d, sending: undefined }));
      return own;
    },
    /**
     * The box it was pressed in is closing, or its page is being left. Until
     * the passkey is asked it is taken back, or the prompt would open over
     * something else. While it is asked there is only waiting for it, and once
     * it has answered the post goes out by itself. A later press, from another
     * box with the same draft, is not touched.
     */
    back: (): Taken => {
      const at = mine() ? drafts.get(about)?.sending?.at : undefined;
      if (at === "passkey") return "asking";
      if (!at || at === "out") return "nothing";
      change(about, (d) => ({ ...d, sending: undefined }));
      return "taken";
    },
  };
}
