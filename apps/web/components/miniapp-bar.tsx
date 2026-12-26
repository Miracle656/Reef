"use client";

import { useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from "react";
import Link from "next/link";
import type { MiniApp } from "@/lib/miniapp";
import { cn } from "@/lib/utils";
import { Glyph } from "./job";
import { MiniAppIcon } from "./miniapp-grid";

const DISC = "grid h-11 w-11 shrink-0 place-items-center rounded-full transition-transform active:scale-90";
const ROUND = `${DISC} bg-surface-muted`;
const CHOICE = "inline-flex h-11 items-center justify-center rounded-full bg-surface-muted px-4 text-[15px] font-bold transition-transform active:scale-95";

/** A round button on the bar. */
export const BarButton = ({ label, d, ...props }: { label: string; d: string } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" aria-label={label} className={ROUND} {...props}>
    <Glyph d={d} />
  </button>
);
/** The way back, on a page. */
export const BarBack = ({ href, label }: { href: string; label: string }) => (
  <Link href={href} aria-label={label} className={ROUND}>
    <Glyph d="M19 12H5M11 18l-6-6 6-6" />
  </Link>
);
/** What the three dots open. */
export const BarChoice = (props: ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className={CHOICE} {...props} />;
export const BarLink = ({ href, ...props }: { href: string } & AnchorHTMLAttributes<HTMLAnchorElement>) => (props.target ? <a href={href} className={CHOICE} {...props} /> : <Link href={href} className={CHOICE} {...props} />);

/**
 * ReeF's own edge along the top of somebody else's app. It is ReeF's black, in
 * light and in dark, so what is ReeF's and what is the app's can't be mixed up.
 */
export function AppBar({
  app,
  host,
  connected = false,
  waiting = false,
  note,
  lead,
  onName,
  menu,
  children,
}: {
  app: Pick<MiniApp, "name" | "iconUrl"> | null;
  host: string;
  /** the app has been told whose wallet this is */
  connected?: boolean;
  /** it has asked something and is tucked away */
  waiting?: boolean;
  /** something to know about the app, always in sight */
  note?: ReactNode;
  /** before the icon */
  lead?: ReactNode;
  /** what a tap on the name does */
  onName?: { label: string; run: () => void };
  /** behind the three dots */
  menu?: ReactNode;
  /** the buttons at the end */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const name = app?.name ?? "Opening…";
  const who = (
    <>
      {app ? <MiniAppIcon app={app} size={44} /> : <span className="h-11 w-11 shrink-0 animate-pulse rounded-xl bg-surface-muted" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[18px] font-black leading-tight tracking-[-0.02em]">{name}</span>
        {waiting ? (
          <span role="status" className="flex items-center gap-1.5 text-[14px] font-bold leading-tight text-[#ffd166]">
            <span aria-hidden className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-current" />
            Waiting for your answer
          </span>
        ) : (
          // Too long to fit, it loses its start and never its end: the end is what says whose address it is.
          <span className="block truncate text-left text-[14px] leading-tight text-ink-soft [direction:rtl]">
            <bdi>
              {connected ? "Connected · " : ""}
              {host}
            </bdi>
          </span>
        )}
      </span>
    </>
  );
  return (
    <div className="on-black shrink-0 border-b border-[color:var(--glass-border)] bg-[#15151a]">
      <div className="flex items-center gap-2 p-2.5">
        {lead}
        {onName ? (
          <button type="button" onClick={onName.run} aria-label={onName.label} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            {who}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">{who}</div>
        )}
        {menu ? (
          <button type="button" aria-label="More" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cn(DISC, open ? "bg-ink text-on-ink" : "bg-surface-muted")}>
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <circle cx="5" cy="12" r="2.4" />
              <circle cx="12" cy="12" r="2.4" />
              <circle cx="19" cy="12" r="2.4" />
            </svg>
          </button>
        ) : null}
        {children}
      </div>
      {note ? <p className="px-3 pb-3 text-[14.5px] leading-snug text-ink-soft">{note}</p> : null}
      {menu && open ? (
        // Any choice closes it.
        <div onClick={() => setOpen(false)} className="job-in flex flex-wrap gap-2 px-2.5 pb-3">
          {menu}
        </div>
      ) : null}
    </div>
  );
}
