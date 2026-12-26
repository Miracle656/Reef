"use client";

import { useState } from "react";
import { cashout } from "@umbra/core";
import { Pill } from "./job";

/** The banks most people here are paid into: one tap, no searching. */
const POPULAR = ["100004", "100033", "090405", "090267", "058", "044"];

/**
 * A bank's logo, from /public/banks/<code>.png (the files are from
 * nigerianbanks.xyz, saved here so the page asks no other site for them).
 * A bank added to the list without a logo file shows its initials instead.
 */
export function BankBadge({ bank, size = 36 }: { bank: cashout.Bank; size?: number }) {
  const [missing, setMissing] = useState(false);
  const box = { width: size, height: size };
  if (missing) {
    const initials = bank.name
      .replace(/[^A-Za-z ]/g, "")
      .split(" ")
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
    return (
      <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-surface-muted font-black text-ink" style={{ ...box, fontSize: size * 0.36 }}>
        {initials}
      </span>
    );
  }
  return (
    <span aria-hidden className="block shrink-0 overflow-hidden rounded-full bg-white shadow-[0_0_0_1px_rgba(21,21,26,0.1)]" style={box}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/banks/${bank.code}.png`} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setMissing(true)} />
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

const icon = { fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/**
 * "Which bank": type to search, or tap one of the popular ones. Replaces the
 * phone's own list, which showed fifteen plain rows and nothing else.
 */
export function BankPicker({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [query, setQuery] = useState("");
  const chosen = cashout.BANKS.find((b) => b.code === value) ?? null;

  if (chosen) {
    return (
      <div className="flex items-center gap-3.5 rounded-[22px] bg-[color:var(--field)] py-3 pl-3 pr-3">
        <BankBadge bank={chosen} size={48} />
        <span className="min-w-0 flex-1 truncate text-[20px] font-black tracking-[-0.025em]">{chosen.name}</span>
        <Pill
          onClick={() => {
            setQuery("");
            onChange("");
          }}
          className="px-4"
        >
          Change
        </Pill>
      </div>
    );
  }

  const q = query.trim();
  const matches = q ? cashout.BANKS.filter((b) => b.name.toLowerCase().includes(q.toLowerCase())) : [];
  const popular = POPULAR.map((code) => cashout.BANKS.find((b) => b.code === code)).filter((b): b is cashout.Bank => Boolean(b));

  return (
    <div>
      <div className="flex h-14 items-center gap-3 rounded-[20px] border-2 border-transparent bg-[color:var(--field)] pl-4 pr-2 transition-[border-color] focus-within:border-ink">
        <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" {...icon} aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          aria-label="Search banks"
          placeholder="Search banks"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-full min-w-0 flex-1 bg-transparent text-[17px] font-medium placeholder:text-ink-soft placeholder:opacity-75 focus:outline-none"
        />
        {query ? (
          <button type="button" aria-label="Clear" onClick={() => setQuery("")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-muted">
            <svg className="h-4 w-4" viewBox="0 0 24 24" {...icon} aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        ) : null}
      </div>

      {q ? (
        <div className="mt-2 overflow-hidden rounded-[22px] bg-[color:var(--field)] p-1.5">
          {matches.length === 0 ? (
            <p className="px-3 py-3.5 text-[16px] text-ink-soft">No bank by that name here yet.</p>
          ) : (
            matches.map((b) => (
              <button
                key={b.code}
                type="button"
                onClick={() => onChange(b.code)}
                className="flex w-full items-center gap-3 rounded-[16px] px-2.5 py-2.5 text-left text-[17px] text-ink-soft hover:bg-surface-muted"
              >
                <BankBadge bank={b} size={40} />
                <span className="min-w-0 flex-1 truncate">
                  <Marked name={b.name} query={q} />
                </span>
              </button>
            ))
          )}
        </div>
      ) : (
        <div role="group" aria-label="Popular" className="mt-2 grid grid-cols-3 gap-2">
          {popular.map((b) => (
            <button
              key={b.code}
              type="button"
              onClick={() => onChange(b.code)}
              className="flex min-w-0 flex-col items-center gap-2.5 rounded-[22px] bg-[color:var(--field)] px-2 pb-3 pt-3.5 text-[15px] font-bold transition-transform active:scale-95"
            >
              <BankBadge bank={b} size={52} />
              <span className="w-full truncate text-center">{b.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
