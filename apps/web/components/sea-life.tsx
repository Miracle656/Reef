"use client";

/**
 * The water the wallet sits in: small fish crossing and bubbles rising behind
 * the cards. It is scenery, so it stays off screens where someone is checking
 * an amount (only the pages listed here have it, and a sheet hides it, see
 * globals.css), never takes a tap, stops when the tab is hidden and isn't
 * there at all when the device asks for less motion.
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { drawFish, FISH_COLORS, type Fish } from "@/lib/fish";
import { useMotionAllowed } from "@/lib/motion";

const PLACES = /^\/(wallet(\/activity)?|settings(\/about)?|apps|feed)$/;
const FISH = 11;
/** 30 frames a second is plenty for drifting things, and half the battery of 60. */
const FRAME = 1000 / 30;

type Swimmer = Fish & { scare: number };
interface Bubble {
  x: number;
  y: number;
  r: number;
  v: number;
  phase: number;
}

const between = (a: number, b: number) => a + Math.random() * (b - a);

function Water() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    let w = 0;
    let h = 0;
    const size = () => {
      const d = Math.min(devicePixelRatio || 1, 2);
      w = innerWidth;
      h = innerHeight;
      el.width = w * d;
      el.height = h * d;
      g.setTransform(d, 0, 0, d, 0, 0);
    };
    size();

    const fish: Swimmer[] = Array.from({ length: FISH }, () => ({
      x: between(0, w),
      y: between(80, h - 120),
      vx: between(16, 34) * (Math.random() < 0.5 ? -1 : 1),
      vy: 0,
      size: between(10, 18),
      color: FISH_COLORS[Math.floor(Math.random() * FISH_COLORS.length)]!,
      phase: between(0, 6),
      pace: between(0.7, 1.3),
      scare: 0,
    }));
    let bubbles: Bubble[] = [];
    let next = 0;
    let last = performance.now();
    let frame = 0;

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < FRAME - 1) return;
      // hidden behind a sheet (globals.css): nothing to draw for
      if (document.querySelector('[role="dialog"]')) return;
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const dark = document.documentElement.classList.contains("dark");
      g.clearRect(0, 0, w, h);

      for (const f of fish) {
        f.scare = Math.max(0, f.scare - dt);
        const boost = 1.5 * (1 + f.scare * 4);
        f.x += f.vx * boost * dt;
        f.y += (Math.sin(t * 0.9 + f.phase) * 8 + f.vy) * dt;
        f.vy *= 0.95;
        // turns round off screen, at a new height
        if (f.x > w + 40 || f.x < -40) {
          f.vx = f.x > w ? -Math.abs(f.vx) : Math.abs(f.vx);
          f.y = between(80, h - 150);
        }
        if (f.y < 70) f.vy += 30 * dt;
        if (f.y > h - 120) f.vy -= 30 * dt;
        drawFish(g, f, t, dark ? 0.75 : 0.85);
      }

      next -= dt;
      if (next <= 0) {
        // now and then a little column of them
        const x = between(10, w - 10);
        const count = Math.random() < 0.25 ? 4 : 1;
        for (let i = 0; i < count; i++) bubbles.push({ x: x + between(-10, 10), y: h + 20 + i * 16, r: between(2, count > 1 ? 5 : 8), v: between(28, 70), phase: between(0, 6) });
        next = between(0.08, 0.4);
      }
      bubbles = bubbles.filter((b) => b.y > -20);
      g.lineWidth = 1.2;
      g.strokeStyle = dark ? "#7cfcd8" : "#0c8f95";
      g.fillStyle = "#ffffff";
      for (const b of bubbles) {
        b.y -= b.v * dt;
        const x = b.x + Math.sin(t * 2 + b.phase) * 5;
        g.globalAlpha = Math.max(0, Math.min(0.6, b.y / 500 + 0.1));
        g.beginPath();
        g.arc(x, b.y, b.r, 0, Math.PI * 2);
        g.stroke();
        g.beginPath();
        g.arc(x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.22, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    };

    // a tap on open water sends the nearest fish off
    const scare = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest("a,button,input,label,.wtile,nav,[role=dialog]")) return;
      for (const f of fish) {
        if (Math.hypot(f.x - e.clientX, f.y - e.clientY) > 160) continue;
        f.vx = Math.abs(f.vx) * (f.x < e.clientX ? -1 : 1);
        f.vy = (f.y - e.clientY) * 0.8;
        f.scare = 1;
      }
      for (let i = 0; i < 7; i++) bubbles.push({ x: e.clientX + between(-14, 14), y: e.clientY + between(-6, 14), r: between(2, 6), v: between(40, 90), phase: between(0, 6) });
    };

    window.addEventListener("resize", size);
    window.addEventListener("pointerdown", scare);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", size);
      window.removeEventListener("pointerdown", scare);
    };
  }, []);

  return <canvas ref={canvas} aria-hidden className="reef-life pointer-events-none fixed inset-0 -z-10 h-full w-full" />;
}

export function SeaLife() {
  const pathname = usePathname();
  const allowed = useMotionAllowed();
  return allowed && PLACES.test(pathname) ? <Water /> : null;
}
