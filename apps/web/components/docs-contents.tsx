"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { TONE, type Tone } from "@/lib/tones";
import { Job } from "./job";
import { Sheet } from "./sheet";

export type DocsGroup = { /** its heading on the page */ id: string; name: string; topics: readonly (readonly [id: string, label: string, tone: Tone])[] };

/**
 * The way around the docs: a pill that stays in sight and says which topic is
 * on the screen, and the whole list when it is tapped. The links are plain
 * ones to each topic's address, so they can be copied and opened in a new tab.
 */
export function DocsContents({ groups }: { groups: readonly DocsGroup[] }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const line = window.innerHeight * 0.4;
      // A part's first topic starts at that part's own heading.
      const passed = groups.flatMap((g) => g.topics.map((t, i) => [t[0], i ? t[0] : g.id] as const)).filter(([, from]) => (document.getElementById(from)?.getBoundingClientRect().top ?? Infinity) <= line);
      setAt(passed.at(-1)?.[0] ?? null);
    };
    const later = () => (frame ||= requestAnimationFrame(read));
    read();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
    };
  }, [groups]);
  const now = groups.flatMap((g) => g.topics).find(([id]) => id === at);

  const go = (e: MouseEvent, id: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    setOpen(false);
    // Once the pop-up has let go of the page and of the keyboard.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.getElementById(id);
        if (!el) return;
        history.pushState(null, "", `#${id}`);
        el.scrollIntoView();
        el.focus({ preventScroll: true });
      }),
    );
  };

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-[max(16px,env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={now ? `Contents. You are at: ${now[1]}` : "Contents"} className="pointer-events-auto flex h-14 max-w-full items-center gap-3 rounded-full bg-[#15151a] pl-2 pr-6 text-[16px] font-bold text-[#f6f5f1] shadow-[0_0_0_3px_#f6f5f1,0_18px_34px_-12px_rgba(21,21,26,.55)] transition-transform active:scale-95">
          <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[#15151a] transition-colors duration-300" style={{ background: TONE[now?.[2] ?? "home"] }}>
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
              <path d="M5 7h14M5 12h14M5 17h9" />
            </svg>
          </span>
          <span className="truncate">{now ? now[1] : "Contents"}</span>
        </button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} label="Contents" wide>
        <Job
          tone="home"
          title="Contents"
          list
          top={
            <p aria-hidden className="text-[clamp(48px,14vw,64px)] font-black leading-[0.92] tracking-[-0.03em] @3xl:text-[84px]">
              What do you need?
            </p>
          }
        >
          {groups.map((g) => (
            <nav key={g.name} aria-label={g.name} className="mb-6 last:mb-2">
              <p className="text-[21px] font-black tracking-[-0.03em]">{g.name}</p>
              <ul className="mt-1.5 grid grid-cols-2 gap-x-4">
                {g.topics.map(([id, label, tone]) => (
                  <li key={id}>
                    <a href={`#${id}`} onClick={(e) => go(e, id)} aria-current={id === at ? "true" : undefined} className="flex min-h-11 items-center gap-2.5 text-[16px] font-bold leading-tight">
                      <span aria-hidden className={`h-4 w-4 shrink-0 rounded-full transition-shadow ${id === at ? "shadow-[0_0_0_3px_var(--ink)]" : ""}`} style={{ background: TONE[tone] }} />
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </Job>
      </Sheet>
    </>
  );
}
