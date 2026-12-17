"use client";

/**
 * The picture a paid cash-out is shared as: one sentence in naira, on a light
 * or dark ground with the reef colour rising from the bottom and the time it
 * took, huge and faint, cut off by the edge. Drawn on a canvas, so the preview
 * is exactly the file that gets shared. What it says, and its colours, are
 * decided in `@umbra/core`.
 */
import { cashout } from "@umbra/core";

export type PictureFormat = "image" | "pdf";

const W = 1080;
const H = 1350;
const PAD = 88;
/** the brand mark: one drop, turned four times */
const DROP = "M0,-98 C10,-80 38,-62 38,-40 A38 38 0 1 1 -38,-40 C-38,-62 -10,-80 0,-98 Z";

export async function drawSharePicture(canvas: HTMLCanvasElement, card: cashout.ShareCard, tone: cashout.SharePictureTone): Promise<void> {
  const colors = cashout.SHARE_PICTURE[tone];
  const g = canvas.getContext("2d");
  if (!g) return;
  const sans = getComputedStyle(document.body).fontFamily || "sans-serif";
  const mono = `${getComputedStyle(document.documentElement).getPropertyValue("--font-space-mono").trim() || "ui-monospace"}, monospace`;
  const font = (weight: number, size: number, family = sans) => `${weight} ${size}px ${family}`;
  // a weight that hasn't been used on the page yet isn't loaded until asked for
  await Promise.all([400, 700, 900].map((w) => document.fonts?.load(font(w, 40)).catch(() => undefined)));
  canvas.width = W;
  canvas.height = H;

  g.fillStyle = colors.ground;
  g.fillRect(0, 0, W, H);
  // the glow: an oval rising from below the bottom edge, left of centre
  g.save();
  g.translate(W * 0.3, H * 1.08);
  g.scale(W * 1.1, H * 0.82);
  const glow = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, colors.glow[0]);
  glow.addColorStop(0.45, colors.glow[1]);
  // the ground with no strength, so the fade doesn't pass through grey
  glow.addColorStop(1, `${colors.ground}00`);
  g.fillStyle = glow;
  g.fillRect(-2, -2, 4, 4);
  g.restore();

  // the giant faint mark
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.font = font(900, 620);
  g.fillStyle = colors.mark;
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
  g.fillStyle = colors.ink;
  g.fillText("ReeF", PAD + 64, PAD + 26);
  g.font = font(400, 34);
  g.fillStyle = colors.soft;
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
  const top = 345;
  const step = size * 1.2;
  for (const word of set.placed) {
    g.fillStyle = word.strong ? colors.strong : colors.ink;
    g.fillText(word.text, PAD + word.x, top + word.line * step);
  }

  // the facts
  let y = top + (set.count - 1) * step + 110;
  g.fillStyle = colors.rule;
  g.fillRect(PAD, y, room, 2);
  y += 66;
  card.facts.forEach(([label, value], i) => {
    const last = i === card.facts.length - 1;
    const x = last ? W - PAD : PAD + i * 340;
    g.textAlign = last ? "right" : "left";
    g.font = font(400, 30);
    g.fillStyle = colors.soft;
    g.fillText(label, x, y);
    g.font = font(700, 44);
    g.fillStyle = colors.ink;
    g.fillText(value, x, y + 58);
  });
  g.textAlign = "left";
  g.font = font(400, 30, mono);
  g.fillStyle = colors.soft;
  g.fillText(card.reference, PAD, y + 130);
  g.textAlign = "right";
  g.font = font(700, 34);
  g.fillStyle = colors.ink;
  g.fillText("intodreef.xyz", W - PAD, H - PAD + 10);
  g.textAlign = "left";
}

export const pictureName = (reference: string, format: PictureFormat) => `reef-${reference.toLowerCase()}.${format === "pdf" ? "pdf" : "png"}`;

export function downloadPicture(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const canvasBlob = (canvas: HTMLCanvasElement, type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.95));

/** The drawn canvas as the file to share: a PNG, or a PDF page holding it. */
export async function pictureFile(canvas: HTMLCanvasElement, reference: string, format: PictureFormat): Promise<File | null> {
  const blob = await canvasBlob(canvas, format === "pdf" ? "image/jpeg" : "image/png");
  if (!blob) return null;
  const body = format === "pdf" ? cashout.pdfOfPicture(new Uint8Array(await blob.arrayBuffer())) : blob;
  return new File([body], pictureName(reference, format), { type: format === "pdf" ? "application/pdf" : "image/png" });
}
