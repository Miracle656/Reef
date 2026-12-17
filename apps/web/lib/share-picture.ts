"use client";

/**
 * The pictures a receipt is shared as, on a light or dark ground with the reef
 * colour rising from the bottom. A paid cash-out is one sentence in naira with
 * the time it took, huge and faint; dollars received are the amount over rising
 * water. Drawn on a canvas, so the preview is exactly the file that gets shared.
 * What they say, and their colours, are decided in `@umbra/core`.
 */
import { cashout } from "@umbra/core";
import { drawFish, type Fish } from "./fish";

export type PictureFormat = "image" | "pdf";

const W = 1080;
const H = 1350;
const PAD = 88;
/** the brand mark: one drop, turned four times */
const DROP = "M0,-98 C10,-80 38,-62 38,-40 A38 38 0 1 1 -38,-40 C-38,-62 -10,-80 0,-98 Z";

/** A canvas set to the picture's size on its ground, with the fonts it needs loaded. */
async function begin(canvas: HTMLCanvasElement, tone: cashout.SharePictureTone) {
  const colors = cashout.SHARE_PICTURE[tone];
  const g = canvas.getContext("2d");
  if (!g) return null;
  const sans = getComputedStyle(document.body).fontFamily || "sans-serif";
  const mono = `${getComputedStyle(document.documentElement).getPropertyValue("--font-space-mono").trim() || "ui-monospace"}, monospace`;
  const font = (weight: number, size: number, family = sans) => `${weight} ${size}px ${family}`;
  // a weight that hasn't been used on the page yet isn't loaded until asked for
  await Promise.all([400, 700, 900].map((w) => document.fonts?.load(font(w, 40)).catch(() => undefined)));
  canvas.width = W;
  canvas.height = H;
  g.fillStyle = colors.ground;
  g.fillRect(0, 0, W, H);
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  return { g, colors, font, mono };
}

/** Who it is from, and when. */
function brand({ g, colors, font }: NonNullable<Awaited<ReturnType<typeof begin>>>, when: string | null) {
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
  if (when) {
    g.font = font(400, 34);
    g.fillStyle = colors.soft;
    g.textAlign = "right";
    g.fillText(when, W - PAD, PAD + 26);
  }
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
}

type Pen = NonNullable<Awaited<ReturnType<typeof begin>>>;

/** Where a moving picture has got to: seconds since it opened. */
interface Moment {
  since: number;
  fish: Fish;
  bubbles: { x: number; y: number; r: number; v: number }[];
}

/** The received picture: still with no moment (the file), or one frame of it moving (the screen). */
function paintReceived(pen: Pen, card: cashout.ReceivedCard, moment?: Moment) {
  const { g, colors, font, mono } = pen;
  const room = W - PAD * 2;
  const since = moment?.since ?? 0;
  const arrived = moment ? cashout.easeOut(since / 0.9) : 1;
  g.fillStyle = colors.ground;
  g.fillRect(0, 0, W, H);
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  brand(pen, card.date);

  g.textAlign = "center";
  g.font = font(400, 40);
  g.fillStyle = colors.soft;
  g.fillText("Money came in", W / 2, 440);
  g.fillText(card.coin, W / 2, 850);

  // the amount, with its cents small; a very large one is set smaller to fit
  g.textAlign = "left";
  let size = 312;
  const measure = () => {
    g.font = font(900, size);
    const whole = g.measureText(card.whole).width;
    g.font = font(900, size * 0.36);
    return { whole, cents: g.measureText(card.cents).width };
  };
  let width = measure();
  while (size > 90 && width.whole + width.cents > room) {
    size -= 8;
    width = measure();
  }
  const x = (W - width.whole - width.cents) / 2;
  g.font = font(900, size);
  g.fillStyle = colors.ink;
  g.fillText(cashout.countUp(card.whole, arrived), x, 750);
  g.font = font(900, size * 0.36);
  g.fillStyle = colors.soft;
  g.fillText(card.cents, x + width.whole, 750);

  const tide = cashout.TIDE;
  // the water rises into place when the receipt opens
  const rise = (1 - arrived) * 340;
  tide.waves.forEach(([outline, strength], i) => {
    // each wave slides to and fro at its own pace, drawn wide enough that no edge shows
    const speed = [0.7, -1.1, 1.5][i]!;
    const slide = moment ? Math.sin(since * speed + i * 2) * 70 : 0;
    const lift = moment ? Math.sin(since * speed * 1.6 + i) * 14 : 0;
    const wide = moment ? 1.16 : 1;
    g.save();
    g.translate(slide - (W * (wide - 1)) / 2, tide.top + rise + lift);
    g.scale((W * wide) / tide.box.width, (H - tide.top + 16) / tide.box.height);
    g.globalAlpha = strength;
    g.fillStyle = tide.color;
    g.fill(new Path2D(outline));
    g.restore();
    if (moment && i === 1) drawFish(g, moment.fish, since, 1);
  });

  if (moment) {
    g.strokeStyle = "#eafffb";
    g.lineWidth = 3;
    g.globalAlpha = 0.7;
    for (const b of moment.bubbles) {
      g.beginPath();
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.globalAlpha = 1;

  // the sender rides the water
  const bob = moment ? Math.sin(since * 1.7) * 9 : 0;
  g.fillStyle = tide.ink;
  if (card.from) {
    g.font = font(400, 32);
    g.fillText("From", PAD, H - 222 + bob);
    let name = 72;
    g.font = font(900, name);
    while (name > 36 && g.measureText(card.from).width > room) g.font = font(900, (name -= 4));
    g.fillText(card.from, PAD, H - 146 + bob);
  }
  if (card.reference) {
    g.font = font(400, 28, mono);
    g.fillText(card.reference, PAD, H - 68);
  }
  g.textAlign = "right";
  g.font = font(700, 34);
  g.fillText("intodreef.xyz", W - PAD, H - 68);
  g.textAlign = "left";
}

export async function drawReceivedPicture(canvas: HTMLCanvasElement, card: cashout.ReceivedCard, tone: cashout.SharePictureTone): Promise<void> {
  const pen = await begin(canvas, tone);
  if (pen) paintReceived(pen, card);
}

/** Play the received picture on a canvas until the returned function is called. */
export function animateReceivedPicture(canvas: HTMLCanvasElement, card: cashout.ReceivedCard, tone: cashout.SharePictureTone): () => void {
  let frame = 0;
  let stopped = false;
  void begin(canvas, tone).then((pen) => {
    if (!pen || stopped) return;
    const fish: Fish = { x: -60, y: 990, vx: 105, vy: 0, size: 34, color: "#ffd166", phase: 1, pace: 1 };
    const moment: Moment = { since: 0, fish, bubbles: [] };
    const from = performance.now();
    let last = from;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      moment.since = (now - from) / 1000;
      fish.x += fish.vx * dt;
      if (fish.x > W + 90 || fish.x < -90) fish.vx *= -1;
      fish.y = 1000 + Math.sin(moment.since * 1.3) * 28;
      if (Math.random() < dt * 9) moment.bubbles.push({ x: 30 + Math.random() * (W - 60), y: H + 12, r: 5 + Math.random() * 8, v: 60 + Math.random() * 90 });
      for (const b of moment.bubbles) b.y -= b.v * dt;
      moment.bubbles = moment.bubbles.filter((b) => b.y > 1060);
      paintReceived(pen, card, moment);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  });
  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
  };
}

export async function drawSharePicture(canvas: HTMLCanvasElement, card: cashout.ShareCard, tone: cashout.SharePictureTone): Promise<void> {
  const pen = await begin(canvas, tone);
  if (!pen) return;
  const { g, colors, font, mono } = pen;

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
  g.font = font(900, 620);
  g.fillStyle = colors.mark;
  g.fillText(card.mark, -44, H + 70);

  brand(pen, card.day);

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

export const pictureName = (stem: string, format: PictureFormat) => `reef-${stem.toLowerCase()}.${format === "pdf" ? "pdf" : "png"}`;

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
export async function pictureFile(canvas: HTMLCanvasElement, stem: string, format: PictureFormat): Promise<File | null> {
  const blob = await canvasBlob(canvas, format === "pdf" ? "image/jpeg" : "image/png");
  if (!blob) return null;
  const body = format === "pdf" ? cashout.pdfOfPicture(new Uint8Array(await blob.arrayBuffer())) : blob;
  return new File([body], pictureName(stem, format), { type: format === "pdf" ? "application/pdf" : "image/png" });
}
