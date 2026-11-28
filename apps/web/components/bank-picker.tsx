"use client";

import { useState } from "react";
import { cashout } from "@umbra/core";

/** The banks most people here are paid into: one tap, no searching. */
const POPULAR = ["100004", "100033", "090405", "090267", "058", "044"];

/** A colour per bank for its badge. These are plain coloured initials, not the banks' own logos. */
const TINT: Record<string, string> = {
  "044": "#f58220",
  "214": "#5c2d91",
  "070": "#0c2d83",
  "011": "#0b3d91",
  "058": "#dd4f05",
  "090267": "#40196d",
  "090405": "#0357ee",
  "100004": "#1dcf9f",
  "100033": "#6c2bd9",
  "076": "#8b1a8b",
  "039": "#0033a1",
  "232": "#d1202f",
  "033": "#d81e05",
  "035": "#990d81",
  "057": "#e3000f",
};

function BankBadge({ bank, size = 36 }: { bank: cashout.Bank; size?: number }) {
  const initials = bank.name
    .replace(/[^A-Za-z ]/g, "")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full font-black text-white"
      style={{ width: size, height: size, fontSize: size * 0.36, background: TINT[bank.code] ?? "#3a3a42" }}
    >
      {initials}
    </span>
  );
}

/** The matching letters of a bank's name in bold, the rest quiet. */
function Marked({ name, query }: { name: string; query: string }) {
  const at = query ? name.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return <>{name}</>;
  return (
    <>
      {name.slice(0, at)}
      <b className="font-black text-ink">{name.slice(at, at + query.length)}</b>
      {name.slice(at + query.length)}
    </>
  );
}

const icon = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/**
 * "Which bank": type to search, or tap one of the popular ones. Replaces the
 * phone's own list, which showed fifteen plain rows and nothing else.
 */
export function BankPicker({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [query, setQuery] = useState("");
  const chosen = cashout.BANKS.find((b) => b.code === value) ?? null;

  if (chosen) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-[color:var(--glass-border)] bg-surface-glass px-3 py-2.5">
        <BankBadge bank={chosen} />
        <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{chosen.name}</span>
        <button
          type="button"
          onClick={() => {
            setQuery("");
            onChange("");
          }}
          className="rounded-full px-3 py-1.5 text-sm font-semibold text-accent hover:bg-surface-muted"
        >
          Change
        </button>
      </div>
    );
  }

  const q = query.trim();
  const matches = q ? cashout.BANKS.filter((b) => b.name.toLowerCase().includes(q.toLowerCase())) : [];
  const popular = POPULAR.map((code) => cashout.BANKS.find((b) => b.code === code)).filter((b): b is cashout.Bank => Boolean(b));

  return (
    <div>
      <div className="flex items-center gap-2.5 rounded-2xl border border-[color:var(--glass-border)] bg-surface-glass px-4 focus-within:ring-2 focus-within:ring-[color:color-mix(in_srgb,var(--accent)_45%,transparent)]">
        <svg className="h-[18px] w-[18px] shrink-0 text-ink-faint" viewBox="0 0 24 24" {...icon} aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          aria-label="Search banks"
          placeholder="Search banks"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-ink-faint focus:outline-none"
        />
        {query ? (
          <button type="button" aria-label="Clear" onClick={() => setQuery("")} className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface-muted text-ink-soft">
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" {...icon} aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        ) : null}
      </div>

      {q ? (
        <div className="mt-2 overflow-hidden rounded-2xl border border-[color:var(--glass-border)] bg-surface p-1.5 shadow-[var(--glass-shadow)]">
          {matches.length === 0 ? (
            <p className="px-3 py-3 text-sm text-ink-soft">No bank by that name here yet.</p>
          ) : (
            matches.map((b) => (
              <button
                key={b.code}
                type="button"
                onClick={() => onChange(b.code)}
                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left text-[15px] text-ink-soft hover:bg-surface-muted"
              >
                <BankBadge bank={b} />
                <span className="min-w-0 flex-1 truncate">
                  <Marked name={b.name} query={q} />
                </span>
              </button>
            ))
          )}
        </div>
      ) : (
        <>
          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Popular</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {popular.map((b) => (
              <button
                key={b.code}
                type="button"
                onClick={() => onChange(b.code)}
                className="flex items-center gap-2 rounded-full border border-[color:var(--glass-border)] bg-surface py-1.5 pl-1.5 pr-3 text-left text-sm font-semibold hover:bg-surface-muted"
              >
                <BankBadge bank={b} size={28} />
                <span className="truncate">{b.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
