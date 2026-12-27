"use client";

import Link from "next/link";
import type { MouseEvent } from "react";
import { renderEmoji } from "@/lib/emoji";
import { pieces } from "@/lib/post-text";

/** A tap on a link inside a post is for the link, not for the post around it. */
const stop = (e: MouseEvent) => e.stopPropagation();
const LINE = "underline decoration-[0.07em] underline-offset-[0.14em]";

/**
 * Somebody's words, with what is in them made real: links open in a tab of
 * their own, @people lead to their page, and emoji move. Everything is in the
 * colour and the size of the words around it, so it reads the same on any of
 * ReeF's colours. Whatever holds them sets `dir="auto"`, and a link keeps its
 * own direction. `still` is for words inside something that is itself a link.
 */
export function RichText({ text, still = false }: { text: string; still?: boolean }) {
  return pieces(text).map((p, i) =>
    p.kind === "words" ? (
      <span key={i}>{renderEmoji(p.text, "1.1em")}</span>
    ) : still ? (
      <bdi key={i} className={p.kind === "link" ? LINE : undefined}>
        {p.text}
      </bdi>
    ) : p.kind === "link" ? (
      <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow ugc" onClick={stop} className={LINE}>
        <bdi>{p.text}</bdi>
      </a>
    ) : (
      <Link key={i} href={`/u/${p.handle}`} onClick={stop} className={`${LINE} decoration-transparent transition-colors hover:decoration-current`}>
        {p.text}
      </Link>
    ),
  );
}
