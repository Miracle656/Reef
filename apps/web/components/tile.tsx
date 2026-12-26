import Link from "next/link";
import type { ReactNode } from "react";
import { TONE, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { GLYPH, Glyph } from "./job";

/** What a tap does: it goes somewhere, or something happens here. */
export type Go = { href: string; /** another site, in its own tab */ out?: boolean } | { onClick: () => void; disabled?: boolean };

/** A coloured tile: a large name, a line about it, and room for a picture of the real thing. */
export function Tile({ tone, name, aside, line, go, className = "", children }: { tone: Tone; name: string; aside?: ReactNode; line?: ReactNode; go: Go; className?: string; children?: ReactNode }) {
  const look = cn("on-tint group relative flex w-full flex-col overflow-hidden rounded-[28px] p-4 text-left transition-transform duration-200 active:scale-[0.98] disabled:opacity-60 @3xl:p-5", className);
  const inner = (
    <>
      <span className="relative z-10 flex items-start justify-between gap-2">
        <span className="text-[24px] font-black leading-none tracking-[-0.04em] @3xl:text-[28px]">{name}</span>
        {aside ?? <Glyph d={"href" in go && go.out ? GLYPH.out : GLYPH.go} className="h-6 w-6 shrink-0 transition-transform duration-300 group-hover:translate-x-1" width={2.6} />}
      </span>
      {line ? <span className="relative z-10 mt-2 block text-[14.5px] font-medium leading-[1.25] @3xl:text-[15.5px]">{line}</span> : null}
      {children}
    </>
  );
  return "href" in go ? (
    <Link href={go.href} {...(go.out ? { target: "_blank", rel: "noreferrer noopener" } : {})} className={look} style={{ background: TONE[tone] }}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={go.onClick} disabled={go.disabled} className={look} style={{ background: TONE[tone] }}>
      {inner}
    </button>
  );
}
