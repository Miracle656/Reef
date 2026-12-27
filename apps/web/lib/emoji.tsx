"use client";

/**
 * Animated emojis — Telegram-style motion. Renders each emoji as Google's
 * **Noto Animated Emoji** (animated WebP, auto-plays + loops in every browser),
 * so emojis look consistent + alive across platforms instead of the OS's static
 * set. The same one stands still for people who asked for less movement, and
 * when it has no moving form; the device's own is drawn when neither loads.
 *
 * No Lottie/runtime dependency — just an <img> off the gstatic CDN.
 */

import { useState, type ReactNode } from "react";
import { EMOJI_RE } from "./emoji-signs";

const NOTO = "https://fonts.gstatic.com/s/e/notoemoji/latest";

/** Noto filename codepoints: hex, underscore-joined, variation-selector dropped. */
function codepointsFor(emoji: string): string {
  return [...emoji]
    .map((c) => c.codePointAt(0)!.toString(16))
    .filter((cp) => cp !== "fe0f")
    .join("_");
}

/** `size` in pixels, or in ems ("1.1em") to go with the words around it. */
export function AnimatedEmoji({ char, size = 20 }: { char: string; size?: number | string }) {
  const [tries, setTries] = useState(0);
  if (tries > 1) return <span style={{ fontSize: typeof size === "number" ? size * 0.95 : "0.95em", lineHeight: 1 }}>{char}</span>;
  const at = `${NOTO}/${codepointsFor(char)}`;
  const still = `${at}/emoji.svg`;
  return (
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcSet={still} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={tries === 0 ? `${at}/512.webp` : still}
        alt={char}
        loading="lazy"
        draggable={false}
        className="inline-block select-none align-[-0.18em]"
        style={{ width: size, height: size }}
        onError={() => setTries((n) => n + 1)}
      />
    </picture>
  );
}

/** Split a string into nodes, replacing emoji with animated Noto emoji. */
export function renderEmoji(text: string, size: number | string = 20): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(EMOJI_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    out.push(<AnimatedEmoji key={`e${key++}`} char={m[0]} size={size} />);
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** True when the message is only emoji (+ whitespace) — render them big/jumbo. */
export function isOnlyEmoji(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return t.replace(EMOJI_RE, "").trim().length === 0;
}
