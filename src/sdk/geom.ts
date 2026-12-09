/*
 * Board ↔ screen math (pure). A view's H is the 3×3 homography (row-major)
 * from board points { x, z } (cells) to screen points { x, y } (CSS px of
 * the board element): exact for a tilted camera too. api.geom exposes
 * project / unproject / affineAt / pxPerCell; the rest is the runtime's
 * (views, reprojecting layers).
 */
import type { BoardPoint, ScreenPoint } from "./types.ts";

export type Matrix3 = number[];
/** a, b, c, d, e, f as in ctx.setTransform / CSS matrix(). */
export type Affine = [number, number, number, number, number, number];

/** The homography mapping four source points to four destination points (null if degenerate). */
export function homography(src: readonly [number, number][], dst: readonly [number, number][]): Matrix3 | null {
  // A·h = b, 8×8, Gaussian elimination with partial pivoting.
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i] ?? [0, 0];
    const [u, v] = dst[i] ?? [0, 0];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const at = (r: number, c: number) => A[r]?.[c] ?? 0;
  for (let c = 0; c < 8; c++) {
    let pivot = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(at(r, c)) > Math.abs(at(pivot, c))) pivot = r;
    if (Math.abs(at(pivot, c)) < 1e-12) return null;
    [A[c], A[pivot]] = [A[pivot] as number[], A[c] as number[]];
    [b[c], b[pivot]] = [b[pivot] as number, b[c] as number];
    const row = A[c] as number[];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const other = A[r] as number[];
      const f = (other[c] ?? 0) / (row[c] ?? 1);
      for (let k = c; k < 8; k++) other[k] = (other[k] ?? 0) - f * (row[k] ?? 0);
      b[r] = (b[r] ?? 0) - f * (b[c] ?? 0);
    }
  }
  const h = b.map((value, i) => value / at(i, i));
  return h.every(Number.isFinite) ? [...h, 1] : null;
}

export function invert(H: Matrix3): Matrix3 | null {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0, i = 0] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
}

/** M applied to (x, y) (null behind the camera). */
export function apply(M: Matrix3, x: number, y: number): { x: number; y: number } | null {
  const w = (M[6] ?? 0) * x + (M[7] ?? 0) * y + (M[8] ?? 1);
  if (!(Math.abs(w) > 1e-12)) return null;
  return { x: ((M[0] ?? 0) * x + (M[1] ?? 0) * y + (M[2] ?? 0)) / w, y: ((M[3] ?? 0) * x + (M[4] ?? 0) * y + (M[5] ?? 0)) / w };
}

/** Board → screen. */
export function project(H: Matrix3, x: number, z: number): ScreenPoint | null {
  const w = (H[6] ?? 0) * x + (H[7] ?? 0) * z + (H[8] ?? 1);
  if (!(w > 1e-9)) return null;
  return { x: ((H[0] ?? 0) * x + (H[1] ?? 0) * z + (H[2] ?? 0)) / w, y: ((H[3] ?? 0) * x + (H[4] ?? 0) * z + (H[5] ?? 0)) / w };
}

/** Screen → board. */
export function unproject(H: Matrix3, sx: number, sy: number): BoardPoint | null {
  const inv = invert(H);
  const p = inv && apply(inv, sx, sy);
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, z: p.y } : null;
}

/**
 * The local affine transform at board point (x, z): ctx.setTransform(...t)
 * and draw in cells (1 = one cell, +x right, +z down the board) and it lies
 * on the board plane. dpr: for a canvas sized in device pixels.
 */
export function affineAt(H: Matrix3, x: number, z: number, dpr = 1): Affine | null {
  const o = project(H, x, z);
  const px = project(H, x + 1e-3, z);
  const pz = project(H, x, z + 1e-3);
  if (!o || !px || !pz) return null;
  return [
    ((px.x - o.x) / 1e-3) * dpr,
    ((px.y - o.y) / 1e-3) * dpr,
    ((pz.x - o.x) / 1e-3) * dpr,
    ((pz.y - o.y) / 1e-3) * dpr,
    o.x * dpr,
    o.y * dpr,
  ];
}

/** Approximate screen pixels per cell at (x, z). */
export function pxPerCell(H: Matrix3, x: number, z: number): number {
  const t = affineAt(H, x, z);
  return t ? Math.sqrt(Math.abs(t[0] * t[3] - t[1] * t[2])) : 0;
}
