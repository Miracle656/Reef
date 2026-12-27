"use client";

/**
 * The picture a paid cash-out is shared as: one sentence in naira on a dark
 * ground with a blue glow rising from the bottom and the time it took, huge
 * and faint, cut off by the edge. Drawn on a canvas, so the preview is exactly
 * the file that gets shared. What it says is decided in `@umbra/core`.
 */
import type { cashout } from "@umbra/core";

export type PictureShape = "chat" | "status";

const W = 1080;
const HEIGHT: Record<PictureShape, number> = { chat: 1350, status: 1920 };
const PAD = 88;
const INK = "#f3f7f8";
const STRONG = "#7cfcd8";
const SOFT = "#9fb3bd";
/** the brand mark: one drop, turned four times */
const DROP = "M0,-98 C10,-80 38,-62 38,-40 A38 38 0 1 1 -38,-40 C-38,-62 -10,-80 0,-98 Z";

export async function drawSharePicture(canvas: HTMLCanvasElement, card: cashout.ShareCard, shape: PictureShape): Promise<void> {
  const H = HEIGHT[shape];
  const g = canvas.getContext("2d");
  if (!g) return;
  const sans = getComputedStyle(document.body).fontFamily || "sans-serif";
  const mono = `${getComputedStyle(document.documentElement).getPropertyValue("--font-space-mono").trim() || "ui-monospace"}, monospace`;
  const font = (weight: number, size: number, family = sans) => `${weight} ${size}px ${family}`;
  // a weight that hasn't been used on the page yet isn't loaded until asked for
  await Promise.all([400, 700, 900].map((w) => document.fonts?.load(font(w, 40), "₦a").catch(() => undefined)));
  canvas.width = W;
  canvas.height = H;

  g.fillStyle = "#0e1116";
  g.fillRect(0, 0, W, H);
  // the glow: an oval rising from below the bottom edge, left of centre
  g.save();
  g.translate(W * 0.3, H * 1.08);
  g.scale(W * 1.1, H * 0.82);
  const glow = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, "#0a72e8");
  glow.addColorStop(0.45, "#0b3566");
  glow.addColorStop(1, "rgba(14,17,22,0)");
  g.fillStyle = glow;
  g.fillRect(-2, -2, 4, 4);
  g.restore();

  // the giant faint mark
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.font = font(900, shape === "status" ? 760 : 620);
  g.fillStyle = "rgba(255,255,255,0.075)";
  g.fillText(card.mark, -44, H + 70);

  // who it is from, and when
  g.save();
  g.translate(PAD + 24, PAD + 24);
  g.scale(0.24, 0.24);
  g.fillStyle = "#18c2c2";
  const drop = new Path2D(DROP);
  for (let i = 0; i < 4; i++) {
    g.fill(drop);
    g.rotate(Math.PI / 2);
  }
  g.restore();
  g.textBaseline = "middle";
  g.font = font(900, 44);
  g.fillStyle = INK;
  g.fillText("ReeF", PAD + 64, PAD + 26);
  g.font = font(400, 34);
  g.fillStyle = SOFT;
  g.textAlign = "right";
  g.fillText(card.day, W - PAD, PAD + 26);
  g.textAlign = "left";
  g.textBaseline = "alphabetic";

  // the sentence, wrapped; a very long one is set smaller so it keeps to its space
  const room = W - PAD * 2;
  let size = 100;
  const lines = () => {
    g.font = font(700, size);
    const space = g.measureText(" ").width;
    let x = 0;
    let line = 0;
    const placed = card.words.map((word) => {
      const width = g.measureText(word.text).width;
      if (x > 0 && x + width > room) {
        x = 0;
        line++;
      }
      const at = { ...word, x, line };
      x += width + space;
      return at;
    });
    return { placed, count: line + 1, widest: Math.max(...card.words.map((w) => g.measureText(w.text).width)) };
  };
  let set = lines();
  while (size > 56 && (set.count > 4 || set.widest > room)) {
    size -= 6;
    set = lines();
  }
  const top = shape === "status" ? 600 : 345;
  const step = size * 1.2;
  for (const word of set.placed) {
    g.fillStyle = word.strong ? STRONG : INK;
    g.fillText(word.text, PAD + word.x, top + word.line * step);
  }

  // the facts
  let y = top + (set.count - 1) * step + 110;
  g.fillStyle = "rgba(255,255,255,0.16)";
  g.fillRect(PAD, y, room, 2);
  y += 66;
  card.facts.forEach(([label, value], i) => {
    const last = i === card.facts.length - 1;
    const x = last ? W - PAD : PAD + i * 340;
    g.textAlign = last ? "right" : "left";
    g.font = font(400, 30);
    g.fillStyle = SOFT;
    g.fillText(label, x, y);
    g.font = font(700, 44);
    g.fillStyle = INK;
    g.fillText(value, x, y + 58);
  });
  g.textAlign = "left";
  g.font = font(400, 30, mono);
  g.fillStyle = SOFT;
  g.fillText(card.reference, PAD, y + 130);
  g.textAlign = "right";
  g.font = font(700, 34);
  g.fillStyle = INK;
  g.fillText("intodreef.xyz", W - PAD, H - PAD + 10);
  g.textAlign = "left";
}

export const pictureName = (reference: string) => `reef-${reference.toLowerCase()}.png`;

export function downloadPicture(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const canvasBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
