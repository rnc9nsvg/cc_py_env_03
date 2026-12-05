import { createRng, shuffle } from '../lib/rng';
import type { BookDef, FloorPos, Loc, RoomDef, RoomState } from '../types';

/** 段の中で、本と本のあいだにあける、ごく小さいすき間（描いたときに背が見分けられるように） */
export const BOOK_GAP = 0.015;
/** 床に置いた物を、壁や家具からこれだけ離す（マス） */
const FLOOR_MARGIN = 0.08;

const bookMaps = new WeakMap<RoomDef, Map<string, BookDef>>();
export function bookOf(room: RoomDef, id: string): BookDef | undefined {
  let m = bookMaps.get(room);
  if (!m) {
    m = new Map(room.books.map((b) => [b.id, b]));
    bookMaps.set(room, m);
  }
  return m.get(id);
}

/** 段の中で本を置ける y の範囲 [奥, 手前] */
export function innerRange(room: RoomDef): [number, number] {
  const s = room.shelf;
  return [s.y0 + s.side, s.y1 - s.side];
}

export interface Slot {
  id: string;
  /** 本が占める y の範囲 */
  y0: number;
  y1: number;
}

/** 段の本の並び（0番目が左端＝手前側）から、それぞれの本の位置を出す */
export function slotsOf(room: RoomDef, ids: readonly string[]): Slot[] {
  let y = innerRange(room)[1];
  return ids.map((id) => {
    const t = bookOf(room, id)?.t ?? 0;
    const slot = { id, y0: y - t, y1: y };
    y -= t + BOOK_GAP;
    return slot;
  });
}

export function usedWidth(room: RoomDef, ids: readonly string[]): number {
  const sum = ids.reduce((s, id) => s + (bookOf(room, id)?.t ?? 0), 0);
  return sum + BOOK_GAP * Math.max(0, ids.length - 1);
}

/** 段の空いている幅（excludeId の本は数えない） */
export function freeWidth(room: RoomDef, s: RoomState, level: number, excludeId?: string): number {
  const [a, b] = innerRange(room);
  const ids = (s.levels[level] ?? []).filter((id) => id !== excludeId);
  return b - a - usedWidth(room, ids);
}

export type PlaceCheck = { ok: true } | { ok: false; reason: 'notBook' | 'category' | 'tooTall' | 'full' };

/** id の物を、その段に入れられるか */
export function canPlace(room: RoomDef, s: RoomState, id: string, level: number): PlaceCheck {
  const book = bookOf(room, id);
  const lv = room.shelf.levels[level];
  if (!book || !lv) return { ok: false, reason: 'notBook' };
  if (book.category !== lv.category) return { ok: false, reason: 'category' };
  if (book.h > lv.h) return { ok: false, reason: 'tooTall' };
  const [a, b] = innerRange(room);
  const ids = (s.levels[level] ?? []).filter((x) => x !== id);
  if (usedWidth(room, [...ids, id]) > b - a + 1e-9) return { ok: false, reason: 'full' };
  return { ok: true };
}

export function locate(s: RoomState, id: string): Loc {
  for (let level = 0; level < s.levels.length; level++) {
    const index = (s.levels[level] ?? []).indexOf(id);
    if (index >= 0) return { at: 'shelf', level, index };
  }
  const pos = s.floor[id];
  if (pos) return { at: 'floor', pos };
  return { at: 'gone' };
}

export function isTrash(s: RoomState, id: string): boolean {
  return id in s.trash;
}

/** 床がきれい（本はぜんぶ棚、紙くずはぜんぶ捨てた） */
export function isClean(s: RoomState): boolean {
  return Object.keys(s.floor).length === 0;
}

function without(s: RoomState, id: string): RoomState {
  const floor = { ...s.floor };
  delete floor[id];
  return { levels: s.levels.map((ids) => ids.filter((x) => x !== id)), floor, trash: s.trash };
}

/** 本を段の index 番目に差し込む（同じ段の中での並べ替えもこれ）。入るかどうかは canPlace で先に確かめる */
export function insertBook(s: RoomState, id: string, level: number, index: number): RoomState {
  const next = without(s, id);
  const row = next.levels[level];
  if (!row) return s;
  row.splice(Math.max(0, Math.min(index, row.length)), 0, id);
  return next;
}

/** 床に置いたときに、物の中心から端までのだいたいの長さ */
export function floorRadius(room: RoomDef, s: RoomState, id: string): number {
  const t = s.trash[id];
  if (t) return t.r;
  const b = bookOf(room, id);
  return b ? Math.max(b.h, b.depth) / 2 : 0.3;
}

/** 床の上の位置を、壁・本棚・ゴミ箱にめり込まないところへずらす */
export function clampToFloor(room: RoomDef, x: number, y: number, r: number): { x: number; y: number } {
  const { w, d } = room.size;
  const m = r + FLOOR_MARGIN;
  x = Math.min(Math.max(x, m), w - m);
  y = Math.min(Math.max(y, m), d - m);
  const sh = room.shelf;
  if (x < sh.depth + m && y > sh.y0 - m && y < sh.y1 + m) x = sh.depth + m;
  const bin = room.bin;
  const dx = x - bin.x;
  const dy = y - bin.y;
  const dist = Math.hypot(dx, dy);
  const need = bin.r + m;
  if (dist < need) {
    const [ux, uy] = dist > 1e-6 ? [dx / dist, dy / dist] : [-1, 0];
    x = bin.x + ux * need;
    y = bin.y + uy * need;
  }
  return { x, y };
}

/** 床に置く（本を棚から下ろすのもこれ） */
export function placeOnFloor(room: RoomDef, s: RoomState, id: string, x: number, y: number, turn = false): RoomState {
  const next = without(s, id);
  const p = clampToFloor(room, x, y, floorRadius(room, s, id));
  next.floor[id] = { ...p, turn };
  return next;
}

/** 紙くずをゴミ箱に捨てる。紙くず以外は何もしない */
export function throwAway(s: RoomState, id: string): RoomState {
  if (!isTrash(s, id)) return s;
  const next = without(s, id);
  const trash = { ...s.trash };
  delete trash[id];
  return { ...next, trash };
}

/** 床の空いていそうな場所をランダムに選ぶ（ほかの物から少し離す） */
export function randomFloorSpot(
  room: RoomDef,
  rng: () => number,
  r: number,
  avoid: readonly { x: number; y: number }[],
): { x: number; y: number } {
  const { w, d } = room.size;
  let best = { x: w / 2, y: d / 2 };
  let bestGap = -1;
  for (let i = 0; i < 24; i++) {
    const p = clampToFloor(room, room.shelf.depth + 0.6 + rng() * (w - room.shelf.depth - 1.2), 0.6 + rng() * (d - 1.2), r);
    const gap = Math.min(Infinity, ...avoid.map((a) => Math.hypot(a.x - p.x, a.y - p.y)));
    if (gap > 1.1) return p;
    if (gap > bestGap) {
      best = p;
      bestGap = gap;
    }
  }
  return best;
}

/** 部屋を開いたときの状態。同じシードなら同じ散らかり方になる */
export function initialState(room: RoomDef, seed: number): RoomState {
  const rng = createRng(seed);
  const levels: string[][] = room.shelf.levels.map(() => []);
  let s: RoomState = { levels, floor: {}, trash: {} };

  // まず全部を棚にしまう（同じ種類の段のうち、いちばん空いている段へ）
  for (const b of room.books) {
    let best = -1;
    let bestFree = -Infinity;
    room.shelf.levels.forEach((lv, i) => {
      if (lv.category !== b.category) return;
      const free = freeWidth(room, s, i);
      if (free > bestFree) {
        best = i;
        bestFree = free;
      }
    });
    if (best >= 0) levels[best]?.push(b.id);
  }

  // 何冊かを床に散らかす（猫の休む場所はあけておく）
  const taken: { x: number; y: number }[] = [room.catRest];
  for (const b of shuffle(rng, room.books).slice(0, room.start.floorBooks)) {
    const p = randomFloorSpot(room, rng, Math.max(b.h, b.depth) / 2, taken);
    taken.push(p);
    s = placeOnFloor(room, s, b.id, p.x, p.y, rng() < 0.5);
  }

  // 紙くず
  for (let i = 0; i < room.start.trash; i++) {
    const id = `trash${i + 1}`;
    const r = 0.16 + rng() * 0.06;
    s = { ...s, trash: { ...s.trash, [id]: { id, r } } };
    const p = randomFloorSpot(room, rng, r, taken);
    taken.push(p);
    s = placeOnFloor(room, s, id, p.x, p.y);
  }
  return s;
}

export type { FloorPos };
