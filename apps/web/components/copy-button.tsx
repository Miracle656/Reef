"use client";

import { useState, type ReactNode } from "react";
import { GLYPH, Glyph } from "./job";
import { Button } from "./ui";

/** Tap to copy a value to the clipboard; shows a checkmark briefly. */
export function CopyButton({ value, className = "" }: { value: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copy"
      title="Copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked */
        }
      }}
      className={`text-ink-faint transition-colors hover:text-ink ${className}`}
    >
      {copied ? (
        <svg className="h-4 w-4 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      ) : (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )}
    </button>
  );
}

/** The same, where copying is the thing to do: large, with a word on it. */
export function CopyPill({ value, label }: { value: string; /** what it copies, for a screen reader */ label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={copied ? "Copied" : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          /* clipboard blocked: the text itself can be held and copied */
        }
      }}
      className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-ink px-4 text-[15px] font-bold text-on-ink transition-transform active:scale-95"
    >
      <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={copied ? 3 : 2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {copied ? <path d="M20 6 9 17l-5-5" /> : <path d="M11 9h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />}
      </svg>
      <span aria-hidden>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

/** A large button that copies a text, and says so for a moment. */
export function CopyWide({ value, children, variant }: { value: string; children: ReactNode; variant?: "outline" }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="lg"
      variant={variant}
      className="flex-1 whitespace-nowrap"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked */
        }
      }}
    >
      {copied ? <Glyph d={GLYPH.check} width={3} /> : null}
      {copied ? "Copied" : children}
    </Button>
  );
}
