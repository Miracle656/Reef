import type { ReactNode } from "react";
import type { wrapped } from "@umbra/core";
import { TONE, type Tone } from "@/lib/tones";

/**
 * Who you were on Sui this year, as a reef creature. Each has a colour of its
 * own and is drawn on it in ink, a few shapes each, so it stays sharp at any
 * size and needs no picture file.
 */
export const PERSONAS: Record<wrapped.Persona, { name: string; line: string; tone: Tone }> = {
  builder: { name: "Coral Architect", line: "You didn't just swim here. You built part of the reef.", tone: "cashout" },
  trader: { name: "Reef Shark", line: "Always moving, always circling the next trade.", tone: "home" },
  farmer: { name: "Sea Turtle", line: "Slow, steady, and always grazing on yield.", tone: "earn" },
  collector: { name: "Hermit Crab", line: "You can't pass a shiny shell without picking it up.", tone: "profile" },
  explorer: { name: "Octopus", line: "Eight arms, and always reaching for something new.", tone: "add" },
  sender: { name: "Dolphin", line: "Quick and social: you move money to people.", tone: "swap" },
  nightdiver: { name: "Anglerfish", line: "While the reef sleeps, your light is on.", tone: "shop" },
  drifter: { name: "Jellyfish", line: "You drifted through. The current will bring you back.", tone: "link" },
};

export const PERSONA_KEYS = Object.keys(PERSONAS) as wrapped.Persona[];

/** a Dolphin, an Octopus */
export const article = (name: string) => (/^[AEIOU]/.test(name) ? "an" : "a");

const INK = "#15151a";
const PAPER = "#f6f5f1";

const eye = (x: number, y: number, r = 6) => (
  <>
    <circle cx={x} cy={y} r={r} fill={PAPER} />
    <circle cx={x + r * 0.25} cy={y} r={r * 0.5} fill={INK} />
  </>
);

/** What each is made of. `on` is the colour it is drawn on, for the lines cut into it. */
const ART: Record<wrapped.Persona, (on: string) => ReactNode> = {
  trader: (on) => (
    <>
      <path d="M8 106C40 58 128 50 188 98c-44 44-132 50-180 8z" fill={INK} />
      <path d="M84 72c8-22 18-36 34-48 2 20 6 34 14 50z" fill={INK} />
      <path d="M30 110C14 96-2 84-10 64c20 6 40 18 54 36zM30 102c-14 12-30 24-40 44 22-6 42-18 54-36z" fill={INK} />
      <path d="M92 120c6 18 16 30 32 38 0-16-2-28-8-42z" fill={INK} />
      <path d="M132 80c-6 12-6 24 0 36M120 76c-6 14-6 28 0 42M108 74c-6 15-6 31 0 46" stroke={on} strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M148 116c12 0 22-4 30-12" stroke={on} strokeWidth="4" fill="none" strokeLinecap="round" />
      {eye(156, 88)}
    </>
  ),
  farmer: (on) => (
    <>
      <path d="M58 74C40 48 24 40 6 44c6 20 20 36 40 46zM58 126c-18 26-34 34-52 30 6-20 20-36 40-46zM112 66c10-24 26-34 46-32-2 22-14 38-32 46zM112 134c10 24 26 34 46 32-2-22-14-38-32-46z" fill={INK} />
      <circle cx="160" cy="100" r="24" fill={INK} />
      <ellipse cx="86" cy="100" rx="62" ry="49" fill={INK} />
      <path d="M86 68l24 15v34l-24 15-24-15V83zM86 68V56M110 83l16-9M110 117l16 9M86 132v12M62 117l-16 9M62 83l-16-9" stroke={on} strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {eye(168, 92)}
    </>
  ),
  collector: (on) => (
    <>
      <path d="M96 144c-4 14-12 22-24 28M118 148c0 14-4 24-12 32M142 144c8 10 14 16 26 20" stroke={PAPER} strokeWidth="10" fill="none" strokeLinecap="round" />
      <path d="M124 112L130 74M144 112l8-38" stroke={PAPER} strokeWidth="7" strokeLinecap="round" />
      <ellipse cx="122" cy="128" rx="42" ry="25" fill={PAPER} />
      <path d="M154 132c12-2 20-10 20-24" stroke={PAPER} strokeWidth="11" fill="none" strokeLinecap="round" />
      <path d="M156 100c-2-18 10-32 28-32l-7 17 15-6c4 18-6 32-20 33-9 1-15-4-16-12z" fill={PAPER} />
      <path d="M-4 122C-14 62 34 18 82 30c42 11 54 54 36 92-26 18-96 18-122 0z" fill={INK} />
      <path d="M20 110C12 74 38 46 66 54c22 6 26 32 8 40-14 6-26-4-22-16" stroke={on} strokeWidth="7" fill="none" strokeLinecap="round" />
      {eye(130, 70, 9)}
      {eye(153, 68, 9)}
    </>
  ),
  explorer: (on) => (
    <>
      <path d="M50 104C42 122 28 124 10 114M58 118c-8 20-22 32-42 34M72 124c-4 24-16 38-36 46M88 126c-2 22-6 40-20 52M108 126c2 22 6 40 20 52M124 124c4 24 16 38 36 46M138 118c8 20 22 32 42 34M146 104c8 18 22 20 40 10" stroke={INK} strokeWidth="13" fill="none" strokeLinecap="round" />
      <path d="M44 92c0-50 26-78 54-78s54 28 54 78c0 28-22 42-54 42S44 120 44 92z" fill={INK} />
      <circle cx="58" cy="54" r="5" fill={on} />
      <circle cx="74" cy="38" r="6.5" fill={on} />
      <circle cx="134" cy="50" r="5" fill={on} />
      <path d="M88 110q10 9 20 0" stroke={on} strokeWidth="5" fill="none" strokeLinecap="round" />
      {eye(80, 86, 11)}
      {eye(117, 86, 11)}
    </>
  ),
  sender: (on) => (
    <>
      <path d="M10 134C28 78 82 48 136 62c14 4 22 12 26 22l28 10c2 6-2 10-8 10h-22c-20 34-86 46-150 30z" fill={INK} />
      <path d="M76 66c4-24 16-38 38-44-6 18-4 30 4 42z" fill={INK} />
      <path d="M18 132C2 128-8 116-10 98c16 0 28 8 36 22zM20 130c-6 16-2 30 12 42 10-14 10-28 2-42z" fill={INK} />
      <path d="M96 116c0 18 8 30 24 38 4-14 2-26-6-40z" fill={INK} />
      <path d="M40 128c44 6 84 0 116-26" stroke={on} strokeWidth="6" fill="none" strokeLinecap="round" />
      {eye(142, 80)}
    </>
  ),
  nightdiver: () => (
    <>
      <path d="M92 58C92 18 136 4 156 30" stroke={INK} strokeWidth="6" fill="none" strokeLinecap="round" />
      <circle cx="160" cy="40" r="26" fill={PAPER} opacity=".5" />
      <circle cx="160" cy="40" r="14" fill={PAPER} />
      <path d="M26 112c0-40 36-62 74-62 34 0 62 18 80 46-6 46-44 74-84 74-42 0-70-24-70-58z" fill={INK} />
      <path d="M34 112L-6 78c-2 14 2 24 10 34-8 10-12 22-10 36z" fill={INK} />
      <path d="M180 98l-14 22-8-18-12 26-10-24-10 26-12-24-6 22" stroke={PAPER} strokeWidth="6" fill="none" strokeLinejoin="round" strokeLinecap="round" />
      {eye(118, 82, 12)}
    </>
  ),
  builder: (on) => (
    <>
      <path d="M92 178V96M92 140C66 132 50 112 52 78M92 126c28-8 42-30 38-66M54 100C36 94 26 78 28 56M129 88c18-6 28-22 28-44M92 104c-4-28 2-46-2-76" stroke={INK} strokeWidth="19" fill="none" strokeLinecap="round" />
      <path d="M36 184c14-14 96-14 110 0z" fill={INK} />
      {[
        [52, 78],
        [130, 60],
        [28, 56],
        [157, 44],
        [90, 28],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="5.5" fill={on} />
      ))}
      <circle cx="92" cy="120" r="5" fill={on} />
      <circle cx="92" cy="152" r="5" fill={on} />
    </>
  ),
  drifter: (on) => (
    <>
      <path d="M52 100c-12 22 8 36-4 62M78 106c-8 24 10 40 0 72M104 106c10 24-8 42 4 70M130 100c12 20-8 36 6 60" stroke={INK} strokeWidth="11" fill="none" strokeLinecap="round" />
      <path d="M28 98C28 48 56 16 92 16s64 32 64 82c-12 14-24 2-32 8s-22 8-32 0-22-6-32 0-20 6-32-8z" fill={INK} />
      <path d="M50 66c4-14 12-24 24-30" stroke={on} strokeWidth="6" fill="none" strokeLinecap="round" />
      <path d="M84 90q8 7 16 0" stroke={on} strokeWidth="5" fill="none" strokeLinecap="round" />
      {eye(75, 74, 8)}
      {eye(109, 74, 8)}
    </>
  ),
};

/** The creature in ink, to stand on its own colour. */
export function Creature({ persona, className = "block h-auto w-full" }: { persona: wrapped.Persona; className?: string }) {
  return (
    <svg viewBox="-14 -2 212 196" role="img" aria-label={PERSONAS[persona].name} className={className}>
      {ART[persona](TONE[PERSONAS[persona].tone])}
    </svg>
  );
}
