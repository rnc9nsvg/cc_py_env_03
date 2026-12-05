import { CONFIG } from '../config';

/** 斜め上から見た図（等角図）。部屋の座標（マス）と、SVG の中の座標（px）を行き来する */

const COS30 = Math.cos(Math.PI / 6);
const S = CONFIG.view.unitPx;

export type Pt = readonly [number, number];

/** 部屋の座標 → SVG の座標 */
export function project(x: number, y: number, z: number): Pt {
  return [(x - y) * S * COS30, (x + y) * S * 0.5 - z * S];
}

/** SVG の座標 → 高さ z の水平な面の上の、部屋の座標 */
export function unproject(X: number, Y: number, z = 0): { x: number; y: number } {
  const a = X / (S * COS30); // x - y
  const b = (Y + z * S) / (S * 0.5); // x + y
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/** SVG の座標 → x が一定の壁と平行な面（本棚の前の面など）の上の y */
export function yOnPlaneX(X: number, x: number): number {
  return x - X / (S * COS30);
}

/** SVG の px を部屋のマスに直す（縦・横で縮み方が違うので、だいたいの値） */
export function pxToUnits(px: number): number {
  return px / S;
}

/** SVG の座標 → y が一定の壁と平行な面（おもちゃ棚の前の面など）の上の x */
export function xOnPlaneY(X: number, y: number): number {
  return y + X / (S * COS30);
}
