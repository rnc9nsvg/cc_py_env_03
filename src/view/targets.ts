import { CONFIG } from '../config';
import { bedRange, DUVET_H, railRange, spotsOf, stacksOf } from '../data/room';
import { project, unproject, xOnPlaneY, yOnPlaneX, type Pt } from '../iso/project';
import { boxOf, canPlace, floorTops, innerRange, isGuest, isTrash, kindOf, railSlots, rowSlots } from '../state/room';
import type { P3 } from '../state/cat';
import type { RoomDef, RoomState, Spot, Stack } from '../types';

/** SVG の座標で「どの物をつかむか」「どこに置こうとしているか」を割り出す。描画とは分けてある */

/** away は、よその部屋の物（この部屋の家具にはしまえない。持ち主の部屋のボタンへ） */
export type Why = 'kind' | 'full' | 'taken' | 'spread' | 'away';

export type Target =
  | { kind: 'level'; level: number; index: number; ok: boolean; why?: Why; below: { x: number; y: number } }
  | { kind: 'spot'; spot: string; ok: boolean; why?: Why; below: { x: number; y: number } }
  /** 重ねる所（食器棚）。いちばん上に重ねる */
  | { kind: 'stack'; stack: string; ok: boolean; why?: Why; below: { x: number; y: number } }
  /** クローゼットの棒（寝室）。奥から index 番目にかける */
  | { kind: 'rail'; index: number; ok: boolean; why?: Why; below: { x: number; y: number } }
  | { kind: 'bin'; ok: boolean }
  | { kind: 'floor'; x: number; y: number };

/** 本棚の段の前の面（本が見えているところ）の四隅 */
export function levelQuad(room: RoomDef, level: number): Pt[] {
  const sh = room.bookshelf;
  const lv = sh?.levels[level];
  if (!sh || !lv) return [];
  const [a, b] = innerRange(room);
  const x = sh.depth;
  return [project(x, a, lv.z), project(x, b, lv.z), project(x, b, lv.z + lv.h), project(x, a, lv.z + lv.h)];
}

/** クローゼットの、洋服をかける所の前の面の四隅（棒の高さから、いちばん長い洋服のすそまで） */
export function railQuad(room: RoomDef): Pt[] {
  const c = room.closet;
  if (!c) return [];
  const { a, b } = railRange(c);
  const y = c.depth;
  const z0 = c.board;
  const z1 = c.railZ;
  return [project(a, y, z0), project(b, y, z0), project(b, y, z1), project(a, y, z1)];
}

/** 棒の、X の位置にかけると何番目（奥から）になるか（excludeId の洋服は数えない） */
export function railIndex(room: RoomDef, s: RoomState, X: number, excludeId: string | null): number {
  const x = xOnPlaneY(X, room.closet?.depth ?? 0);
  const ids = (s.rail ?? []).filter((id) => id !== excludeId);
  return railSlots(room, ids).filter((sl) => sl.x < x).length;
}

/**
 * 画面の (X, Y) が、ベッドの布団の上か（寝室。布団をタップで整える）。
 * 布団の箱（乱れているときは少しふくらむ）と、画面の1点の直線が交わるかで調べる。tol は SVG の単位
 */
export function duvetHit(room: RoomDef, X: number, Y: number, tol = 0): boolean {
  const b = room.bed;
  if (!b) return false;
  const [y0, y1] = bedRange(b);
  const e = tol / CONFIG.view.unitPx;
  const p = unproject(X, Y, 0);
  const z1 = b.mattressZ + DUVET_H * 2;
  const tin = Math.max(b.duvetX0 - e - p.x, y0 - 0.1 - e - p.y, b.mattressZ - e);
  const tout = Math.min(b.length + e - p.x, y1 + 0.1 + e - p.y, z1 + e);
  return tin <= tout;
}

/** 絵が収まる四角（足もとの点から、SVG の px） */
export interface Picture {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * 散らかしに来ている猫の絵（src/view/render.ts の catSvg）が収まる四角。CONFIG.cat.size をかける前。
 * しっぽ（ふる幅とふちどりも）・耳・「ちょい」でのばした前足まで入れる
 */
export const CAT_PICTURE: Picture = { x0: -44, x1: 40, y0: -47, y1: 11 };
/** 鳥の絵（render.ts の birdSvg。左右を反転しても入るように）が収まる四角。羽をいちばん上げたときも入れる */
export const BIRD_PICTURE: Picture = { x0: -24, x1: 24, y0: -23, y1: 11 };

/** 画面の (X, Y) が、at に描いた絵（scale 倍）から tol（SVG の px）以内か */
function pictureHit(at: P3, pic: Picture, scale: number, X: number, Y: number, tol: number): boolean {
  const [px, py] = project(at.x, at.y, at.z);
  return X >= px + pic.x0 * scale - tol && X <= px + pic.x1 * scale + tol && Y >= py + pic.y0 * scale - tol && Y <= py + pic.y1 * scale + tol;
}

/** 画面の (X, Y) が、来ている猫（c はいまの位置）の絵の上か。tol は SVG の px（絵からこれだけ外れていても上とみなす） */
export function catHit(c: P3, X: number, Y: number, tol = 0): boolean {
  return pictureHit(c, CAT_PICTURE, CONFIG.cat.size, X, Y, tol);
}

/** 画面の (X, Y) が、来ている鳥（b はいまの位置）の絵の上か */
export function birdHit(b: P3, X: number, Y: number, tol = 0): boolean {
  return pictureHit(b, BIRD_PICTURE, 1, X, Y, tol);
}

/** 決まった置き場（重ねる所も）の、置いた物の真ん中を通る面の四隅（画面で見える置き場の位置と合うように） */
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
  room.bookshelf?.levels.forEach((_, i) => {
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
  const y = yOnPlaneX(X, room.bookshelf?.depth ?? 0);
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
 * 画面の (X, Y) を通る直線に当たる物のうち、いちばん手前の物と、その手前の端の位置 t（大きいほど手前）。
 * 斜め上から見た図では、画面の1点は部屋の中の (1, 1, 1) 向きの直線になるので、その直線と物の箱が交わるかを調べる。
 * 箱は e（マス）だけ広げて調べる
 */
function frontHit(room: RoomDef, s: RoomState, ids: readonly string[], X: number, Y: number, e: number): { id: string; t: number } | null {
  const p = unproject(X, Y, 0);
  let best: { id: string; t: number } | null = null;
  for (const id of ids) {
    const b = boxOf(room, s, id);
    if (!b) continue;
    // 直線の上の点は (p.x + t, p.y + t, t)
    const tin = Math.max(b.x0 - e - p.x, b.y0 - e - p.y, b.z0 - e);
    const tout = Math.min(b.x1 + e - p.x, b.y1 + e - p.y, b.z1 + e);
    if (tin <= tout && (!best || tout > best.t)) best = { id, t: tout };
  }
  return best;
}

/** 食器棚に重ねた物なら、そこのいちばん上の物（途中の物は取らない。重ねた所のどこをさわっても、いちばん上を取る） */
function topOfStack(s: RoomState, id: string): string {
  for (const ids of Object.values(s.stacks ?? {})) if (ids.includes(id)) return ids[ids.length - 1] ?? id;
  return id;
}

/**
 * 床の山の途中の物なら、その上に乗っている物を上へたどって、上に何も乗っていない物（山のどこをさわっても、いちばん上を取る）。
 * 山が枝分かれしていたら、指（画面の (X, Y)）にいちばん近い物。指が当たっている物があれば、そのうちいちばん手前の物
 */
function topOfPile(room: RoomDef, s: RoomState, id: string, X: number, Y: number): string {
  const tops = floorTops(room, s, id);
  if (tops.length === 1) return tops[0] as string;
  const p = unproject(X, Y, 0);
  let best = id;
  let bestGap = Infinity;
  let bestT = -Infinity;
  for (const t of tops) {
    const b = boxOf(room, s, t);
    if (!b) continue;
    // frontHit と同じ直線で、箱をどれだけ広げれば当たるか（当たっていれば 0）。同じなら手前の物
    const tin = Math.max(b.x0 - p.x, b.y0 - p.y, b.z0);
    const tout = Math.min(b.x1 - p.x, b.y1 - p.y, b.z1);
    const gap = Math.max(0, (tin - tout) / 2);
    if (gap < bestGap - 1e-9 || (Math.abs(gap - bestGap) <= 1e-9 && tout > bestT)) {
      best = t;
      bestGap = gap;
      bestT = tout;
    }
  }
  return best;
}

/** 床の物なら山のいちばん上、重ねた物なら重ねたいちばん上 */
function topOf(room: RoomDef, s: RoomState, id: string, X: number, Y: number): string {
  return s.floor[id] ? topOfPile(room, s, id, X, Y) : topOfStack(s, id);
}

/**
 * 画面の (X, Y) から見て、いちばん手前にある物。
 * ぴったり当たる物がなければ、箱を tol（SVG の px）だけ広げてもう一度調べる。
 * floorTol（SVG の px）を渡すと、床の物を先にする：ぴったり当たったのが棚などにしまってある物でも、
 * それより手前の床の物が floorTol の近さにあれば、床の物をつかむ（スマホで床の物から指が少しずれて、後ろの本に当たっても）
 * 食器棚に重ねた物に当たったら、そこのいちばん上の物を返す。
 * 床の山の途中の物に当たったら、山のいちばん上の物を返す（topOfPile。下の物は、上の物をどかすまで取れない）
 */
export function pickAt(room: RoomDef, s: RoomState, X: number, Y: number, tol: number, floorTol = 0): string | null {
  const floor = Object.keys(s.floor);
  const all = [...s.levels.flat(), ...Object.values(s.spots), ...Object.values(s.stacks ?? {}).flat(), ...(s.rail ?? []), ...floor];
  const exact = frontHit(room, s, all, X, Y, 0);
  if (exact && s.floor[exact.id]) return topOfPile(room, s, exact.id, X, Y);
  if (floorTol > 0) {
    const f = frontHit(room, s, floor, X, Y, floorTol / CONFIG.view.unitPx);
    // 棚の物の後ろ（見えない所）にある床の物は選ばない
    if (f && (!exact || f.t > exact.t)) return topOfPile(room, s, f.id, X, Y);
  }
  if (exact) return topOfStack(s, exact.id);
  const near = frontHit(room, s, all, X, Y, tol / CONFIG.view.unitPx);
  return near ? topOf(room, s, near.id, X, Y) : null;
}

type Near =
  | { kind: 'level'; level: number; d: number }
  | { kind: 'spot'; spot: Spot; d: number }
  | { kind: 'stack'; stack: Stack; d: number }
  | { kind: 'rail'; d: number };

/** いちばん近い段か置き場か重ねる所（snap より遠ければ null）。同じ近さなら、その物が入る種類を先に */
function nearestDest(room: RoomDef, s: RoomState, id: string, X: number, Y: number, snap: number): Near | null {
  const cands: Near[] = [];
  room.bookshelf?.levels.forEach((_, level) => cands.push({ kind: 'level', level, d: distToPoly([X, Y], levelQuad(room, level)) }));
  for (const sp of spotsOf(room)) cands.push({ kind: 'spot', spot: sp, d: distToPoly([X, Y], spotQuad(sp)) });
  for (const st of stacksOf(room)) cands.push({ kind: 'stack', stack: st, d: distToPoly([X, Y], spotQuad(st)) });
  if (room.closet) cands.push({ kind: 'rail', d: distToPoly([X, Y], railQuad(room)) });
  const near = cands.filter((n) => n.d <= snap).sort((a, b) => a.d - b.d || Number(fits(room, s, id, b)) - Number(fits(room, s, id, a)));
  return near[0] ?? null;
}

/** その段・置き場・重ねる所が、id の物の種類の場所か（空いているかは見ない）。よその部屋の物は、どこにも合わない */
function fits(room: RoomDef, s: RoomState, id: string, n: Near): boolean {
  if (isGuest(id)) return false;
  const k = kindOf(room, s, id);
  if (n.kind === 'level') return k === 'book';
  if (n.kind === 'rail') return k === 'garment';
  return (n.kind === 'spot' ? n.spot : n.stack).kind === k;
}

/** 画面の (X, Y) でいちばん手前に見えている物が、床の物か（id の物は数えない） */
function frontIsFloor(room: RoomDef, s: RoomState, id: string, X: number, Y: number): boolean {
  const ids = [...s.levels.flat(), ...Object.values(s.spots), ...Object.values(s.stacks ?? {}).flat(), ...(s.rail ?? []), ...Object.keys(s.floor)].filter((o) => o !== id);
  const hit = frontHit(room, s, ids, X, Y, 0);
  return hit !== null && s.floor[hit.id] !== undefined;
}

/** id の物を X, Y で離したら、どこに行くか */
export function targetAt(room: RoomDef, s: RoomState, id: string, X: number, Y: number, snap: number): Target {
  if (isTrash(s, id)) {
    if (binHit(room, X, Y, snap)) return { kind: 'bin', ok: true };
    return { kind: 'floor', ...floorAt(room, s, id, X, Y) };
  }
  const near = nearestDest(room, s, id, X, Y, snap);
  // 入らない種類の家具の近くでも、指の先に床の物（山）が見えていれば、その山の上に置く（家具の前の山に乗せられるように）
  if (near && !fits(room, s, id, near) && frontIsFloor(room, s, id, X, Y)) return { kind: 'floor', ...floorAt(room, s, id, X, Y) };
  if (near?.kind === 'level') {
    const c = canPlace(room, s, id, { at: 'shelf', level: near.level });
    const depth = room.bookshelf?.depth ?? 0;
    const below = { x: depth, y: yOnPlaneX(X, depth) };
    return { kind: 'level', level: near.level, index: insertIndex(room, s, near.level, X, id), ok: c.ok, ...(c.ok ? {} : { why: c.reason }), below };
  }
  if (near?.kind === 'spot') {
    const sp = near.spot;
    const c = canPlace(room, s, id, { at: 'spot', spot: sp.id });
    const below = sp.face === 'y' ? { x: xOnPlaneY(X, sp.plane), y: sp.plane } : { x: sp.plane, y: yOnPlaneX(X, sp.plane) };
    return { kind: 'spot', spot: sp.id, ok: c.ok, ...(c.ok ? {} : { why: c.reason }), below };
  }
  if (near?.kind === 'rail') {
    const c = canPlace(room, s, id, { at: 'rail' });
    const depth = room.closet?.depth ?? 0;
    const below = { x: xOnPlaneY(X, depth), y: depth };
    return { kind: 'rail', index: railIndex(room, s, X, id), ok: c.ok, ...(c.ok ? {} : { why: c.reason }), below };
  }
  if (near?.kind === 'stack') {
    const st = near.stack;
    const c = canPlace(room, s, id, { at: 'stack', stack: st.id });
    const below = st.face === 'y' ? { x: xOnPlaneY(X, st.plane), y: st.plane } : { x: st.plane, y: yOnPlaneX(X, st.plane) };
    return { kind: 'stack', stack: st.id, ok: c.ok, ...(c.ok ? {} : { why: c.reason }), below };
  }
  return { kind: 'floor', ...floorAt(room, s, id, X, Y) };
}

