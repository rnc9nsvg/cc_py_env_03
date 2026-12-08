import { footprints } from '../data/room';
import { project } from '../iso/project';
import type { Liquid, RoomDef, RoomState, ShapeId, Spill } from '../types';
import { hiddenOnFloor } from './room';

/**
 * 床の水たまり（こぼれた水・しょうゆ）。猫が落としたマグ・調味料のびんから、こぼれることがある。
 * 床を小さいマスに分けて、濡れているマスを持つ。指（マウス）でなぞると、なぞった所のマスが乾く。
 * 残りが少なくなったら（doneRatio）、残りもぜんぶ消える。描画とは分けてある
 */

/** src/config.ts の spill */
export interface SpillConfig {
  /** 猫が落としたマグ・びんが床に着いたときに、こぼれる割合（0 ならこぼれない） */
  chance: number;
  /** 1部屋の水たまりの上限（これだけあると、もうこぼれない） */
  max: number;
  /** こぼれる物の形と、こぼれる物 */
  shapes: Readonly<Partial<Record<ShapeId, Liquid>>>;
  /** 水たまりの大きさ（まんなかの丸の半径。マス） */
  radius: number;
  /** 小さいマスの大きさ（マス）。小さいほど、拭いた所の形がなめらか（保存も描くのも重くなる） */
  cell: number;
  /** はじめのマスのうち、これだけの割合を拭いたら、残りも消える */
  doneRatio: number;
}

/** 水たまりの id（こぼした物の id から） */
export function spillId(itemId: string): string {
  return `spill:${itemId}`;
}

/** 部屋の水たまりの数 */
export function spillCount(s: RoomState): number {
  return s.spills ? Object.keys(s.spills).length : 0;
}

/** 濡れているマスの数 */
export function wetCount(sp: Spill): number {
  let n = 0;
  for (let k = 0; k < sp.wet.length; k++) if (sp.wet.charCodeAt(k) === 49) n++;
  return n;
}

/** k 番目の小さいマスの真ん中（部屋の座標） */
export function cellCenter(sp: Spill, k: number): { x: number; y: number } {
  const i = k % sp.n;
  const j = Math.floor(k / sp.n);
  return { x: sp.x + (i + 0.5) * sp.c, y: sp.y + (j + 0.5) * sp.c };
}

/** 水たまりのだいたいの真ん中（濡れているマスの真ん中の平均。描くときに使う） */
export function spillCenter(sp: Spill): { x: number; y: number } {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let k = 0; k < sp.wet.length; k++) {
    if (sp.wet.charCodeAt(k) !== 49) continue;
    const p = cellCenter(sp, k);
    sx += p.x;
    sy += p.y;
    n++;
  }
  return n > 0 ? { x: sx / n, y: sy / n } : { x: sp.x + (sp.n * sp.c) / 2, y: sp.y + (sp.n * sp.c) / 2 };
}

/** 床の (x, y) の小さいマスが、ほかの水たまりで濡れているか */
function wetIn(s: RoomState, x: number, y: number): boolean {
  for (const sp of Object.values(s.spills ?? {})) {
    const i = Math.floor((x - sp.x) / sp.c);
    const j = Math.floor((y - sp.y) / sp.c);
    if (i >= 0 && j >= 0 && i < sp.n && j < sp.n && sp.wet.charCodeAt(j * sp.n + i) === 49) return true;
  }
  return false;
}

/** 水たまりが、この数より小さいマスしか置けないときは、こぼれないことにする（壁の角や家具のすきまで） */
const MIN_CELLS = 20;

/**
 * (x, y) のあたりに水たまりを作る。形は rng で決める（まんなかの楕円と、まわりの小さい丸 2〜3 個を合わせた形）。
 * 壁の外・家具の下・ゴミ箱の下・休んでいる猫などの後ろ（見えない所）・ほかの水たまりの所には広がらない。
 * 広がれる所が少なすぎたら null
 */
export function makeSpill(room: RoomDef, s: RoomState, x: number, y: number, liquid: Liquid, rng: () => number, cfg: SpillConfig): Spill | null {
  const R = cfg.radius;
  const c = cfg.cell;
  // まんなかは、物が落ちた所から少しずれる
  const a0 = rng() * Math.PI * 2;
  const d0 = rng() * R * 0.4;
  const cx = x + Math.cos(a0) * d0;
  const cy = y + Math.sin(a0) * d0;
  const ra = R * (0.85 + 0.3 * rng());
  const rb = R * (0.6 + 0.3 * rng());
  const th = rng() * Math.PI;
  const lobes: { x: number; y: number; r: number }[] = [];
  const nl = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < nl; i++) {
    const a = rng() * Math.PI * 2;
    const d = R * (0.55 + 0.35 * rng());
    lobes.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, r: R * (0.3 + 0.25 * rng()) });
  }
  const n = Math.ceil((R * 3.2) / c);
  const ox = cx - (n * c) / 2;
  const oy = cy - (n * c) / 2;
  const { w, d } = room.size;
  const m = 0.03;
  const feet = footprints(room);
  const bin = room.bin;
  const cos = Math.cos(th);
  const sin = Math.sin(th);
  let wet = '';
  let count = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const px = ox + (i + 0.5) * c;
      const py = oy + (j + 0.5) * c;
      const u = ((px - cx) * cos + (py - cy) * sin) / ra;
      const v = (-(px - cx) * sin + (py - cy) * cos) / rb;
      const inBlob = u * u + v * v <= 1 || lobes.some((l) => (px - l.x) ** 2 + (py - l.y) ** 2 <= l.r * l.r);
      const ok =
        inBlob &&
        px > m &&
        px < w - m &&
        py > m &&
        py < d - m &&
        !feet.some((f) => px > f.x0 && px < f.x1 && py > f.y0 && py < f.y1) &&
        Math.hypot(px - bin.x, py - bin.y) > bin.r + c / 2 &&
        !hiddenOnFloor(room, px, py, c / 2) &&
        !wetIn(s, px, py);
      wet += ok ? '1' : '0';
      if (ok) count++;
    }
  if (count < MIN_CELLS) return null;
  return { liquid, x: ox, y: oy, c, n, wet, n0: count };
}

/**
 * 猫が落とした物 id が床に着いたとき：こぼれる物（マグ・びん）なら、chance の割合で水たまりを足す。
 * 部屋の水たまりが上限なら・同じ物の水たまりがまだあるなら、こぼれない。足した水たまりの id も返す
 */
export function maybeSpill(room: RoomDef, s: RoomState, id: string, rng: () => number, cfg: SpillConfig): { state: RoomState; spill: string | null } {
  const shape = room.items.find((it) => it.id === id)?.shape;
  const liquid = shape ? cfg.shapes[shape] : undefined;
  const pos = s.floor[id];
  if (!liquid || !pos || cfg.chance <= 0) return { state: s, spill: null };
  if (rng() >= cfg.chance) return { state: s, spill: null };
  const sid = spillId(id);
  if (spillCount(s) >= cfg.max || s.spills?.[sid]) return { state: s, spill: null };
  const sp = makeSpill(room, s, pos.x, pos.y, liquid, rng, cfg);
  if (!sp) return { state: s, spill: null };
  return { state: { ...s, spills: { ...s.spills, [sid]: sp } }, spill: sid };
}

/** 点 (X, Y) から線分 (X0, Y0)-(X1, Y1) までの距離の2乗 */
function dist2ToSeg(X: number, Y: number, X0: number, Y0: number, X1: number, Y1: number): number {
  const dx = X1 - X0;
  const dy = Y1 - Y0;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((X - X0) * dx + (Y - Y0) * dy) / len2)) : 0;
  const ex = X - (X0 + t * dx);
  const ey = Y - (Y0 + t * dy);
  return ex * ex + ey * ey;
}

/**
 * 画面（SVG の座標）の (X, Y) から r 以内に、濡れているマスがある水たまり（拭きはじめられるか）。なければ null。
 * 近いマスがある水たまりを先に
 */
export function spillAt(s: RoomState, X: number, Y: number, r: number): string | null {
  let best: string | null = null;
  let bestD = r * r;
  for (const [sid, sp] of Object.entries(s.spills ?? {})) {
    for (let k = 0; k < sp.wet.length; k++) {
      if (sp.wet.charCodeAt(k) !== 49) continue;
      const p = cellCenter(sp, k);
      const [cx, cy] = project(p.x, p.y, 0);
      const d2 = (cx - X) ** 2 + (cy - Y) ** 2;
      if (d2 <= bestD) {
        bestD = d2;
        best = sid;
      }
    }
  }
  return best;
}

/**
 * 画面（SVG の座標）の線分 (X0, Y0)-(X1, Y1) から r 以内のマスを拭く（指でなぞった所）。
 * 拭いて残りが少なくなった水たまり（はじめのマスの doneRatio 以上を拭いた）は、残りも消える。
 * 拭いたマスの数と、消えた水たまり（拭き終わった）を返す
 */
export function wipe(
  s: RoomState,
  X0: number,
  Y0: number,
  X1: number,
  Y1: number,
  r: number,
  doneRatio: number,
): { state: RoomState; wiped: number; done: { id: string; spill: Spill }[] } {
  if (!s.spills) return { state: s, wiped: 0, done: [] };
  const r2 = r * r;
  let wiped = 0;
  const done: { id: string; spill: Spill }[] = [];
  let spills: Record<string, Spill> | null = null;
  for (const [sid, sp] of Object.entries(s.spills)) {
    let wet: string[] | null = null;
    let left = 0;
    for (let k = 0; k < sp.wet.length; k++) {
      if (sp.wet.charCodeAt(k) !== 49) continue;
      const p = cellCenter(sp, k);
      const [cx, cy] = project(p.x, p.y, 0);
      if (dist2ToSeg(cx, cy, X0, Y0, X1, Y1) <= r2) {
        wet ??= sp.wet.split('');
        wet[k] = '0';
        wiped++;
      } else left++;
    }
    if (!wet) continue;
    spills ??= { ...s.spills };
    if (left <= sp.n0 * (1 - doneRatio)) {
      delete spills[sid];
      done.push({ id: sid, spill: sp });
    } else spills[sid] = { ...sp, wet: wet.join('') };
  }
  if (!spills) return { state: s, wiped: 0, done: [] };
  const next: RoomState = { ...s, spills };
  if (Object.keys(spills).length === 0) delete next.spills;
  return { state: next, wiped, done };
}
