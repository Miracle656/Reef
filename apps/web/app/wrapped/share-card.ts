import { wrapped } from "@umbra/core";
import { TRACK } from "@/lib/big-type";
import { TONE } from "@/lib/tones";
import { PERSONAS } from "./creatures";
import { facts, short } from "./words";

const W = 1080, H = 1920, PAD = 80, INK = "#15151a", PAPER = "#f6f5f1";

/** The picture people post: their creature on its colour, and the year in six facts. `creature` is its drawing on the page. It shows no balance. */
export async function drawShareCard(s: wrapped.WrappedSummary, who: string, creature: SVGElement | null): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  if (!g) return null;
  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  await Promise.all([500, 700, 900].map((w) => document.fonts?.load(`${w} 40px ${family}`).catch(() => undefined)));

  const type = (weight: number, size: number, track = 0) => {
    g.font = `${weight} ${size}px ${family}`;
    // Not every browser can: the letters then stand as the type sets them.
    if ("letterSpacing" in g) g.letterSpacing = `${(size * track).toFixed(2)}px`;
  };
  /** A line as wide as `room`, and no larger than `max`. */
  const large = (text: string, x: number, y: number, room: number, max: number) => {
    type(900, 100, TRACK);
    type(900, Math.min(max, (100 * room) / g.measureText(text).width), TRACK);
    g.fillText(text, x, y);
  };
  const persona = PERSONAS[s.persona];

  g.fillStyle = TONE[persona.tone];
  g.fillRect(0, 0, W, H);
  g.fillStyle = INK;
  type(700, 44, -0.015);
  // A long name is set smaller, and past that cut short: never pressed together.
  const room = W - PAD * 2 - 160;
  let name = short(who);
  type(700, Math.max(30, Math.min(44, (44 * room) / g.measureText(name).width)), -0.015);
  while (name.length > 4 && g.measureText(name).width > room) name = `${name.replace(/…$/, "").slice(0, -1)}…`;
  g.fillText(name, PAD, 140);
  g.textAlign = "right";
  type(900, 50, -0.045);
  g.fillText("ReeF", W - PAD, 142);
  g.textAlign = "left";
  large(`${wrapped.WRAPPED_YEAR} on Sui`, PAD - 6, 332, W - PAD * 2, 210);

  if (creature) {
    try {
      const copy = creature.cloneNode(true) as SVGElement;
      const box = copy.getAttribute("viewBox")!.split(" ").map(Number), wide = 760, high = (wide * box[3]!) / box[2]!;
      copy.setAttribute("width", String(wide * 2));
      copy.setAttribute("height", String(high * 2));
      const art = new Image();
      art.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
      await art.decode();
      g.drawImage(art, (W - wide) / 2, 366, wide, high);
    } catch {
      /* the card still says what it is */
    }
  }
  g.fillStyle = INK;
  large(persona.name, PAD - 6, 1270, W - PAD * 2, 236);

  if (s.total === 0) {
    large("A quiet year", PAD - 4, 1512, W - PAD * 2, 150);
    large("under the surface.", PAD - 4, 1650, W - PAD * 2, 150);
  } else {
    const top = 1340, column = (W - PAD * 2 - 96) / 3;
    g.beginPath();
    g.roundRect(PAD, top, W - PAD * 2, 404, 58);
    g.fill();
    facts(s).forEach(([label, value], i) => {
      const x = PAD + 48 + (i % 3) * column, y = top + 84 + Math.floor(i / 3) * 172;
      g.fillStyle = "rgba(246,245,241,.68)";
      type(500, 29);
      g.fillText(label, x, y);
      g.fillStyle = PAPER;
      large(value, x - 2, y + 68, column - 52, 60);
    });
  }

  g.fillStyle = INK;
  type(700, 42, -0.015);
  g.fillText("What lives in your wallet?", PAD, 1836);
  g.textAlign = "right";
  g.fillText("intodreef.xyz/wrapped", W - PAD, 1836);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}
