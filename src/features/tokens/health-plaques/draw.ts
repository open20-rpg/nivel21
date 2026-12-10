// The plaque's and the conditions' pictures (textures for the decorations).
import type { CharacterEntry } from "../../../sdk/types.ts";

/** The plaque's picture: the face is 4:1 (0.8 × 0.2 cells). */
const W = 512;
const H = 128;
/** One condition icon's px. */
export const ICON_PX = 128;
export const GAP_PX = 12;

/** "current/max" over a bar, crimson for what's left, blue for temporary HP. */
export function drawPlaque(canvas: HTMLCanvasElement, e: CharacterEntry): void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, W, H);
  const r = H / 2;
  const pill = () => {
    ctx.beginPath();
    ctx.roundRect(4, 4, W - 8, H - 8, r - 4);
  };
  pill();
  ctx.fillStyle = "#2b2d31";
  ctx.fill();
  ctx.save();
  pill();
  ctx.clip();
  const ratio = Math.max(0, Math.min(1, e.currentHp / e.maxHp));
  ctx.fillStyle = "#9a1a14";
  ctx.fillRect(0, 0, W * ratio, H);
  if (e.tempHp > 0) {
    ctx.fillStyle = "rgba(60, 130, 220, 0.85)";
    ctx.fillRect(0, H - 22, W * Math.min(1, e.tempHp / e.maxHp), 22);
  }
  ctx.restore();
  pill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#a70909";
  ctx.stroke();
  const text = e.tempHp > 0 ? `${e.currentHp}/${e.maxHp} +${e.tempHp}` : `${e.currentHp}/${e.maxHp}`;
  // Smaller when it doesn't fit between the pill's rounded ends (big numbers).
  const font = (px: number) => `700 ${px}px system-ui, sans-serif`;
  let size = Math.round(H * 0.58);
  ctx.font = font(size);
  const room = W - H;
  const wide = ctx.measureText(text).width;
  if (wide > room) {
    size = Math.floor((size * room) / wide);
    ctx.font = font(size);
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.7)";
  ctx.strokeText(text, W / 2, H / 2 + 4);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, W / 2, H / 2 + 4);
}

/** The icons in a row, each on a dark rounded square (an empty square while it loads). */
export function drawConditions(canvas: HTMLCanvasElement, icons: (ImageBitmap | null)[]): void {
  canvas.width = icons.length * ICON_PX + (icons.length - 1) * GAP_PX;
  canvas.height = ICON_PX;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  icons.forEach((img, i) => {
    const x = i * (ICON_PX + GAP_PX);
    // The icon fills its whole cell (it brings its own frame), rounded.
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, 0, ICON_PX, ICON_PX, 14);
    ctx.fillStyle = "#1a1a1c";
    ctx.fill();
    ctx.clip();
    if (img) ctx.drawImage(img, x, 0, ICON_PX, ICON_PX);
    ctx.restore();
  });
}
