/** One small fish, drawn on a canvas. Shared by the water behind the app and the water on a receipt. */
export interface Fish {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  /** where in its tail beat it is, and how quickly it beats */
  phase: number;
  pace: number;
}

export const FISH_COLORS = ["#18c2c2", "#7cfcd8", "#ff8a5b", "#ffd166", "#4da2ff"];

export function drawFish(g: CanvasRenderingContext2D, fish: Fish, time: number, alpha: number) {
  const s = fish.size;
  const wag = Math.sin(time * 9 * fish.pace + fish.phase) * 0.35;
  g.save();
  g.translate(fish.x, fish.y);
  g.scale(fish.vx < 0 ? -1 : 1, 1);
  g.rotate(Math.max(-0.3, Math.min(0.3, fish.vy / 80)));
  g.globalAlpha = alpha;
  g.fillStyle = fish.color;
  // tail
  g.beginPath();
  g.moveTo(-s * 0.8, 0);
  g.lineTo(-s * 1.55, -s * 0.55 + wag * s);
  g.quadraticCurveTo(-s * 1.25, wag * s * 0.6, -s * 1.55, s * 0.55 + wag * s);
  g.closePath();
  g.fill();
  // body and back fin
  g.beginPath();
  g.moveTo(s, 0);
  g.bezierCurveTo(s * 0.5, -s * 0.75, -s * 0.5, -s * 0.65, -s * 0.9, 0);
  g.bezierCurveTo(-s * 0.5, s * 0.65, s * 0.5, s * 0.75, s, 0);
  g.fill();
  g.beginPath();
  g.moveTo(-s * 0.2, -s * 0.45);
  g.quadraticCurveTo(-s * 0.1, -s * 0.95, s * 0.3, -s * 0.45);
  g.fill();
  g.fillStyle = "#0b1216";
  g.beginPath();
  g.arc(s * 0.55, -s * 0.12, s * 0.11, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
