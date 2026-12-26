"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type ReactNode, type RefObject } from "react";
import { sheet, type Design } from "@/lib/claim-art/poster";

/** Whether an element is on the screen or within `margin` of it. It stays true once it has been, unless `stay` is false. */
export function useNear(ref: RefObject<Element | null>, margin = "100% 0px", stay = true): boolean {
  const [near, setNear] = useState(false);
  const settled = near && stay;
  useEffect(() => {
    const el = ref.current;
    if (!el || settled) return;
    const watch = new IntersectionObserver((seen) => setNear(seen.at(-1)!.isIntersecting), { rootMargin: margin });
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref, settled, margin]);
  return near;
}

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
/** Px above the lower sheet's edge in its own drawing, so the tear's shape and its lean have room. */
const ROOM = 150;

/**
 * A full screen that arrives as a closed poster and tears open as the page
 * moves: the same paper, letters and tear as the page a claim link opens on.
 * What is inside sits under the paper all along, so a screen reader and a
 * browser without JavaScript get it straight away. Someone who asked their
 * device for less motion never sees the paper.
 *
 * It opens first and moves on after, so a screen with more to say than fits is
 * read to its end like any other. The paper is only there near the screen: a
 * phone doesn't keep eight of them. `cut` says which line the tear runs through,
 * `tint` is the colour inside where it isn't the poster's own.
 */
export function Tear({ id, design, tint = design.inside, cut = 0, z, children }: { id: string; design: Design; tint?: string; cut?: number; z: number; children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const inside = useRef<HTMLDivElement>(null);
  const upper = useRef<SVGSVGElement>(null);
  const lower = useRef<SVGSVGElement>(null);
  const near = useNear(section, "130% 0px", false);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (!near || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setSize(null);
    // 100vh, as the browser counts it: on a phone that is the screen with its address bar out of the way.
    const read = () => {
      const [w, h] = [document.documentElement.clientWidth, Math.max(window.innerHeight, parseFloat(getComputedStyle(stage.current!).minHeight) || 0)];
      setSize((was) => (was && was.w === w && was.h === h ? was : { w, h }));
    };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [near]);

  const art = useMemo(() => {
    if (!size) return null;
    const { w, h } = size;
    const said = w > h ? design.wide : design.tall;
    const lead = 20 * (w / 1200);
    const cap = (h * 0.95 - lead * (said.length - 1)) / said.length;
    // The torn line first and the ones before it last: that is the order the sheets are drawn in.
    const words = [...said.slice(cut), ...said.slice(0, cut)];
    const split = 0.6;
    const at = Math.round(h * 0.025 + cut * (cap + lead) + split * cap);
    const shape = { w, h, words, caps: words.map(() => cap), split };
    const lean = Math.tan((Math.abs(design.tilt) * Math.PI) / 180) * (w / 2);
    return {
      at,
      lean,
      upper: { height: Math.ceil(at + lean + 70), art: sheet(design, { ...shape, top: at, bottom: 0 }, "top", id, true) },
      lower: { height: Math.ceil(h - at + ROOM + lean + 160), art: sheet(design, { ...shape, top: 0, bottom: ROOM }, "bottom", id, true) },
    };
  }, [size, design, cut, id]);

  // How far it has opened follows the page, nothing else: no state, just two sheets of paper being moved.
  useBeforePaint(() => {
    const under = inside.current!;
    if (!art || !size) return void (under.style.transform = "");
    let frame = 0;
    const draw = () => {
      frame = 0;
      const p = clamp(-section.current!.getBoundingClientRect().top / Math.max(1, pullOf(section.current!, stage.current!)));
      const t = clamp((p - 0.06) / 0.8);
      const open = t * t * (3 - 2 * t);
      const up = open * (art.at + art.lean + 80);
      const down = open * (size.h - art.at + art.lean + 80);
      const gone = open >= 1;
      upper.current!.style.transform = `translate3d(0,${-up}px,0)`;
      lower.current!.style.transform = `translate3d(0,${down}px,0)`;
      upper.current!.style.visibility = lower.current!.style.visibility = gone ? "hidden" : "visible";
      under.style.transform = gone ? "" : `translate3d(0,${(1 - open) * 44}px,0) scale(${0.93 + 0.07 * open})`;
    };
    const ask = () => void (frame ||= requestAnimationFrame(draw));
    draw();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
    };
  }, [art, size]);

  /** Someone moving through the page by keyboard reached something still under the paper: open it. */
  function reveal(e: FocusEvent) {
    if (!art || !(e.target as Element).matches(":focus-visible")) return;
    const left = section.current!.getBoundingClientRect().top + pullOf(section.current!, stage.current!);
    if (left > 0) window.scrollBy({ top: left, behavior: "instant" });
  }

  return (
    <section ref={section} className="relative -mt-[38px] md:-mt-[56px]" style={{ zIndex: z }}>
      {/* A link to this part lands where it is already open. */}
      <span id={id} aria-hidden className="tear-open absolute left-0" />
      <div ref={stage} onFocus={reveal} className="on-tint sticky top-0 min-h-[100vh] overflow-hidden rounded-b-[38px] transition-[background-color] duration-700 md:rounded-b-[56px]" style={{ backgroundColor: tint }}>
        <div ref={inside} className="relative flex min-h-[100vh] flex-col">
          {children}
        </div>
        {art && size ? (
          <>
            <svg ref={upper} aria-hidden className="pointer-events-none absolute left-0 top-0 z-10 will-change-transform" width={size.w} height={art.upper.height} dangerouslySetInnerHTML={{ __html: art.upper.art }} />
            <svg ref={lower} aria-hidden className="pointer-events-none absolute left-0 z-10 will-change-transform" style={{ top: art.at - ROOM }} width={size.w} height={art.lower.height} dangerouslySetInnerHTML={{ __html: art.lower.art }} />
          </>
        ) : null}
      </div>
      <div aria-hidden className="tear-pull" />
    </section>
  );
}

/** How much scrolling the tear is spread over. */
const pullOf = (section: HTMLElement, stage: HTMLElement) => section.offsetHeight - stage.offsetHeight;
