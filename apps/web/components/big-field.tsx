"use client";

import type { InputHTMLAttributes } from "react";
import { ems, fill } from "@/lib/big-type";

/**
 * Words being written on one line, on a colour, as large as its space allows:
 * they give way as there are more of them. Never so far that they can't be
 * read: past that the field runs on sideways, as any other does.
 */
export function BigField({
  value,
  onValue,
  label,
  empty,
  prefix = "",
  max = 120,
  least = 30,
  first = true,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "prefix"> & {
  value: string;
  onValue: (value: string) => void;
  label: string;
  /** what stands there until something is written */
  empty: string;
  /** always in front, and not theirs to change */
  prefix?: string;
  max?: number;
  least?: number;
  /** the first thing to fill in, which a pop-up starts on when there is a keyboard */
  first?: boolean;
}) {
  // A field sets every character alike, so it gets a little more room than its letters take.
  const width = ems(prefix) + ems(value || empty) + (value || empty).length * 0.004 + 0.1;
  return (
    <label className="block w-full cursor-text border-b-[3px] border-black/15 pb-1 transition-colors @container focus-within:border-[#15151a]">
      <span className="flex items-baseline whitespace-nowrap font-black leading-none tracking-[-0.018em] transition-[font-size] duration-150 motion-reduce:transition-none" style={{ fontSize: `max(${least}px, ${fill(width, max)})` }}>
        {prefix ? (
          <span aria-hidden className={value ? "" : "opacity-60"}>
            {prefix}
          </span>
        ) : null}
        <input
          autoComplete="off"
          autoCorrect="off"
          dir="auto"
          spellCheck={false}
          placeholder={empty}
          aria-label={label}
          value={value}
          onChange={(e) => onValue(e.target.value)}
          data-first={first ? "" : undefined}
          className="h-[1.18em] min-w-0 flex-1 bg-transparent p-0 tracking-[-0.018em] caret-current outline-none placeholder:text-current placeholder:opacity-60"
          {...rest}
        />
      </span>
    </label>
  );
}
