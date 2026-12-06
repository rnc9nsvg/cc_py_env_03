import { CONFIG } from '../config';
import { spotsOf } from '../data/room';
import { project, unproject, xOnPlaneY, yOnPlaneX, type Pt } from '../iso/project';
import { boxOf, canPlace, innerRange, isTrash, kindOf, rowSlots, type Box } from '../state/room';
import type { RoomDef, RoomState, Spot } from '../types';

/** SVG の座標で「どの物をつかむか」「どこに置こうとしているか」を割り出す。描画とは分けてある */

export type Why = 'kind' | 'full' | 'taken' | 'spread';

export type Target =
  | { kind: 'level'; level: number; index: number; ok: boolean; why?: Why; below: { x: number; y: number } }
  | { kind: 'spot'; spot: string; ok: boolean; why?: Why; below: { x: number; y: number } }
  | { kind: 'bin'; ok: boolean }
  | { kind: 'floor'; x: number; y: number };

/** 本棚の段の前の面（本が見えているところ）の四隅 */
export function levelQuad(room: RoomDef, level: number): Pt[] {
  const sh = room.bookshelf;
  const lv = sh.levels[level];
  if (!lv) return [];
  const [a, b] = innerRange(room);
  const x = sh.depth;
  return [project(x, a, lv.z), project(x, b, lv.z), project(x, b, lv.z + lv.h), project(x, a, lv.z + lv.h)];
}

/** 決まった置き場の、置いた物の真ん中を通る面の四隅（画面で見える置き場の位置と合うように） */
export function spotQuad(sp: Spot): Pt[] {
  const P = (u: number, z: number) => (sp.face === 'y' ? project(u, sp.plane, z) : project(sp.plane, u, z));
  return [P(sp.u0, sp.z0), P(sp.u1, sp.z0), P(sp.u1, sp.z1), P(sp.u0, sp.z1)];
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
  room.bookshelf.levels.forEach((_, i) => {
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
  const y = yOnPlaneX(X, room.bookshelf.depth);
  const ids = (s.levels[level] ?? []).filter((id) => id !== excludeId);
  return rowSlots(room, ids).filter((sl) => (sl.y0 + sl.y1) / 2 > y).length;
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

/**
 * 床に置くときの位置。指の先に床の物（山）が見えていれば、見えている所の真下（そこに置くと、山の上に乗る）。
 * 見えていなければ、指の真下の床
 */
export function floorAt(room: RoomDef, s: RoomState, id: string, X: number, Y: number): { x: number; y: number } {
  const p = unproject(X, Y, 0);
  let best = -Infinity;
  for (const oid of Object.keys(s.floor)) {
    if (oid === id) continue;
    const b = boxOf(room, s, oid);
    if (!b) continue;
    // pickAt と同じく、画面の1点は (p.x + t, p.y + t, t) の直線。t が大きいほど手前
    const tin = Math.max(b.x0 - p.x, b.y0 - p.y, b.z0);
    const tout = Math.min(b.x1 - p.x, b.y1 - p.y, b.z1);
    if (tin <= tout && tout > best) best = tout;
  }
  if (best > 0) return { x: p.x + best, y: p.y + best };
  return floorBelow(X, Y);
}

/** 指の真下の床（壁の上なら、その壁の足もと） */
export function floorBelow(X: number, Y: number): { x: number; y: number } {
  const p = unproject(X, Y, 0);
  if (p.x < 0) return { x: 0, y: yOnPlaneX(X, 0) };
  if (p.y < 0) return { x: xOnPlaneY(X, 0), y: 0 };
  return p;
}

/**
 * 画面の (X, Y) から見て、いちばん手前にある物。
 * 斜め上から見た図では、画面の1点は部屋の中の (1, 1, 1) 向きの直線になるので、その直線と物の箱が交わるかを調べる。
 * ぴったり当たる物がなければ、箱を tol（SVG の px）だけ広げてもう一度調べる
 */
export function pickAt(room: RoomDef, s: RoomState, X: number, Y: number, tol: number): string | null {
  const p = unproject(X, Y, 0);
  const ids = [...s.levels.flat(), ...Object.values(s.spots), ...Object.keys(s.floor)];
  const boxes = ids.map((id) => [id, boxOf(room, s, id)] as const).filter((e): e is readonly [string, Box] => e[1] !== null);
  const hit = (b: Box, e: number): number | null => {
    // 直線の上の点は (p.x + t, p.y + t, t)。t が大きいほど手前
    const tin = Math.max(b.x0 - e - p.x, b.y0 - e - p.y, b.z0 - e);
    const tout = Math.min(b.x1 + e - p.x, b.y1 + e - p.y, b.z1 + e);
    return tin <= tout ? tout : null;
  };
  for (const e of [0, tol / CONFIG.view.unitPx]) {
    let best: string | null = null;
    let bestT = -Infinity;
    for (const [id, b] of boxes) {
      const t = hit(b, e);
      if (t !== null && t > bestT) {
        best = id;
        bestT = t;
      }
    }
    if (best) return best;
  }
  return null;
}

type Near = { kind: 'level'; level: number; d: number } | { kind: 'spot'; spot: Spot; d: number };

/** いちばん近い段か置き場（snap より遠ければ null）。同じ近さなら、その物が入る種類を先に */
function nearestDest(room: RoomDef, s: RoomState, id: string, X: number, Y: number, snap: number): Near | null {
  const k = kindOf(room, s, id);
  const cands: Near[] = [];
  room.bookshelf.levels.forEach((_, level) => cands.push({ kind: 'level', level, d: distToPoly([X, Y], levelQuad(room, level)) }));
  for (const sp of spotsOf(room)) cands.push({ kind: 'spot', spot: sp, d: distToPoly([X, Y], spotQuad(sp)) });
  const match = (n: Near) => (n.kind === 'level' ? k === 'book' : n.spot.kind === k);
  const near = cands.filter((n) => n.d <= snap).sort((a, b) => a.d - b.d || Number(match(b)) - Number(match(a)));
  return near[0] ?? null;
}

/** id の物を X, Y で離したら、どこに行くか */
export function targetAt(room: RoomDef, s: RoomState, id: string, X: number, Y: number, snap: number): Target {
  if (isTrash(s, id)) {
    if (binHit(room, X, Y, snap)) return { kind: 'bin', ok: true };
    return { kind: 'floor', ...floorAt(room, s, id, X, Y) };
  }
  const near = nearestDest(room, s, id, X, Y, snap);
  if (near?.kind === 'level') {
    const c = canPlace(room, s, id, { at: 'shelf', level: near.level });
    const below = { x: room.bookshelf.depth, y: yOnPlaneX(X, room.bookshelf.depth) };
    return { kind: 'level', level: near.level, index: insertIndex(room, s, near.level, X, id), ok: c.ok, ...(c.ok ? {} : { why: c.reason }), below };
  }
  if (near?.kind === 'spot') {
    const sp = near.spot;
    const c = canPlace(room, s, id, { at: 'spot', spot: sp.id });
    const below = sp.face === 'y' ? { x: xOnPlaneY(X, sp.plane), y: sp.plane } : { x: sp.plane, y: yOnPlaneX(X, sp.plane) };
    return { kind: 'spot', spot: sp.id, ok: c.ok, ...(c.ok ? {} : { why: c.reason }), below };
  }
  return { kind: 'floor', ...floorAt(room, s, id, X, Y) };
}

