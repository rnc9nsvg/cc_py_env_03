import { CONFIG } from '../config';
import { project, unproject, yOnPlaneX, type Pt } from '../iso/project';
import { canPlace, innerRange, isTrash, slotsOf } from '../state/room';
import type { RoomDef, RoomState } from '../types';

/** SVG の座標で「どこに置こうとしているか」を割り出す。描画とは分けてある */

export type Target =
  | { kind: 'level'; level: number; index: number; ok: boolean; below: { x: number; y: number } }
  | { kind: 'bin'; ok: boolean }
  | { kind: 'floor'; x: number; y: number };

/** 段の前の面（本が見えているところ）の四隅 */
export function levelQuad(room: RoomDef, level: number): Pt[] {
  const sh = room.shelf;
  const lv = sh.levels[level];
  if (!lv) return [];
  const [a, b] = innerRange(room);
  const x = sh.depth;
  return [project(x, a, lv.z), project(x, b, lv.z), project(x, b, lv.z + lv.h), project(x, a, lv.z + lv.h)];
}

function inside(p: Pt, poly: readonly Pt[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] as Pt;
    const [xj, yj] = poly[j] as Pt;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** 多角形までの距離（中なら0） */
export function distToPoly(p: Pt, poly: readonly Pt[]): number {
  if (inside(p, poly)) return 0;
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, distToSegment(p, poly[j] as Pt, poly[i] as Pt));
  return d;
}

/** いちばん近い段（snap より遠ければ null） */
export function levelAt(room: RoomDef, X: number, Y: number, snap: number): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  room.shelf.levels.forEach((_, i) => {
    const d = distToPoly([X, Y], levelQuad(room, i));
    if (d <= snap && d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

/** 段の中の、X の位置に差し込むと何番目になるか（excludeId の本は数えない） */
export function insertIndex(room: RoomDef, s: RoomState, level: number, X: number, excludeId: string | null): number {
  const y = yOnPlaneX(X, room.shelf.depth);
  const ids = (s.levels[level] ?? []).filter((id) => id !== excludeId);
  return slotsOf(room, ids).filter((sl) => (sl.y0 + sl.y1) / 2 > y).length;
}

/** ゴミ箱の上か */
export function binHit(room: RoomDef, X: number, Y: number, snap: number): boolean {
  const S = CONFIG.view.unitPx;
  const { x, y, r, h } = room.bin;
  const [cx, bottom] = project(x, y, 0);
  const top = project(x, y, h)[1];
  const rx = r * S * 1.2247;
  const ry = r * S * 0.7071;
  return X >= cx - rx - snap && X <= cx + rx + snap && Y >= top - ry - snap && Y <= bottom + ry + snap;
}

/** 指の真下の床（壁の上なら、その壁の足もと） */
export function floorBelow(X: number, Y: number): { x: number; y: number } {
  const p = unproject(X, Y, 0);
  if (p.x < 0) return { x: 0, y: yOnPlaneX(X, 0) };
  if (p.y < 0) return { x: X / (CONFIG.view.unitPx * Math.cos(Math.PI / 6)), y: 0 };
  return p;
}

/** id の物を X, Y で離したら、どこに行くか */
export function targetAt(room: RoomDef, s: RoomState, id: string, X: number, Y: number, snap: number): Target {
  if (isTrash(s, id)) {
    if (binHit(room, X, Y, snap)) return { kind: 'bin', ok: true };
    return { kind: 'floor', ...floorBelow(X, Y) };
  }
  const level = levelAt(room, X, Y, snap);
  if (level !== null) {
    const below = { x: room.shelf.depth, y: yOnPlaneX(X, room.shelf.depth) };
    return { kind: 'level', level, index: insertIndex(room, s, level, X, id), ok: canPlace(room, s, id, level).ok, below };
  }
  return { kind: 'floor', ...floorBelow(X, Y) };
}
