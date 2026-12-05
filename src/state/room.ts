import { BOOK_GAP, CAT_H, footprints, innerRange, itemOf, KINDS, shapeOf, spotOf, spotsOf } from '../data/room';
import { createRng, shuffle } from '../lib/rng';
import type { Dest, FloorPos, Kind, Loc, Pose, RoomDef, RoomState, ShapeDef, TrashDef } from '../types';

export { BOOK_GAP, innerRange };

/** 本棚の本を、段の前の端からこれだけ奥に引っ込めて置く */
export const BOOK_INSET = 0.06;
/** 床に置いた物を、壁や家具からこれだけ離す（マス） */
const FLOOR_MARGIN = 0.08;

export interface RowSlot {
  id: string;
  /** 本が占める y の範囲 */
  y0: number;
  y1: number;
}

/** 段の本の並び（0番目が左端＝手前側）から、それぞれの本の位置を出す */
export function rowSlots(room: RoomDef, ids: readonly string[]): RowSlot[] {
  const t = room.shapes.book.w;
  let y = innerRange(room)[1];
  return ids.map((id) => {
    const slot = { id, y0: y - t, y1: y };
    y -= t + BOOK_GAP;
    return slot;
  });
}

export function usedWidth(room: RoomDef, ids: readonly string[]): number {
  return ids.length * room.shapes.book.w + BOOK_GAP * Math.max(0, ids.length - 1);
}

/** 段の空いている幅（excludeId の本は数えない） */
export function freeWidth(room: RoomDef, s: RoomState, level: number, excludeId?: string): number {
  const [a, b] = innerRange(room);
  const ids = (s.levels[level] ?? []).filter((id) => id !== excludeId);
  return b - a - usedWidth(room, ids);
}

export function isTrash(s: RoomState, id: string): boolean {
  return id in s.trash;
}

/** しまう場所の種類。ゴミなら 'trash' */
export function kindOf(room: RoomDef, s: RoomState, id: string): Kind | 'trash' | null {
  if (isTrash(s, id)) return 'trash';
  return shapeOf(room, id)?.kind ?? null;
}

export type PlaceCheck = { ok: true } | { ok: false; reason: 'kind' | 'full' | 'taken' };

/** id の物を、そこにしまえるか */
export function canPlace(room: RoomDef, s: RoomState, id: string, dest: Dest): PlaceCheck {
  const sh = shapeOf(room, id);
  if (!sh || isTrash(s, id)) return { ok: false, reason: 'kind' };
  if (dest.at === 'shelf') {
    if (sh.kind !== 'book' || !room.bookshelf.levels[dest.level]) return { ok: false, reason: 'kind' };
    const [a, b] = innerRange(room);
    const ids = (s.levels[dest.level] ?? []).filter((x) => x !== id);
    if (usedWidth(room, [...ids, id]) > b - a + 1e-9) return { ok: false, reason: 'full' };
    return { ok: true };
  }
  const sp = spotOf(room, dest.spot);
  if (!sp || sp.kind !== sh.kind) return { ok: false, reason: 'kind' };
  const cur = s.spots[dest.spot];
  if (cur && cur !== id) return { ok: false, reason: 'taken' };
  return { ok: true };
}

export function locate(s: RoomState, id: string): Loc {
  for (let level = 0; level < s.levels.length; level++) {
    const index = (s.levels[level] ?? []).indexOf(id);
    if (index >= 0) return { at: 'shelf', level, index };
  }
  for (const [spot, held] of Object.entries(s.spots)) if (held === id) return { at: 'spot', spot };
  const pos = s.floor[id];
  if (pos) return { at: 'floor', pos };
  return { at: 'gone' };
}

/** 床がきれい（しまう物はぜんぶしまった、ゴミはぜんぶ捨てた） */
export function isClean(s: RoomState): boolean {
  return messCount(s) === 0;
}

/** 床に出ている物とゴミの数 */
export function messCount(s: RoomState): number {
  return Object.keys(s.floor).length;
}

function without(s: RoomState, id: string): RoomState {
  const floor = { ...s.floor };
  delete floor[id];
  const spots: Record<string, string> = {};
  for (const [k, v] of Object.entries(s.spots)) if (v !== id) spots[k] = v;
  return { levels: s.levels.map((ids) => ids.filter((x) => x !== id)), spots, floor, trash: s.trash };
}

/** 本を段の index 番目に差し込む（同じ段の中での並べ替えもこれ）。入るかどうかは canPlace で先に確かめる */
export function insertBook(s: RoomState, id: string, level: number, index: number): RoomState {
  const next = without(s, id);
  const row = next.levels[level];
  if (!row) return s;
  row.splice(Math.max(0, Math.min(index, row.length)), 0, id);
  return next;
}

/** 決まった置き場に置く。入るかどうかは canPlace で先に確かめる */
export function putInSpot(s: RoomState, id: string, spot: string): RoomState {
  const next = without(s, id);
  next.spots[spot] = id;
  return next;
}

/** 床に寝かせて置く物（本・クッション） */
export function liesFlat(sh: ShapeDef): boolean {
  return sh.kind === 'book' || sh.kind === 'cushion';
}

/** 置き方に合わせた、x・y・z 方向の大きさ */
export function extentOf(sh: ShapeDef, pose: Pick<Pose, 'face' | 'lying'>): [number, number, number] {
  let along = sh.w;
  let deep = sh.d;
  let tall = sh.h;
  if (pose.lying && liesFlat(sh)) {
    along = sh.h;
    deep = Math.max(sh.w, sh.d);
    tall = Math.min(sh.w, sh.d);
  }
  return pose.face === 'y' ? [along, deep, tall] : [deep, along, tall];
}

/** ゴミの x・y・z 方向の大きさ */
export function trashExtent(t: TrashDef, turn: boolean): [number, number, number] {
  const L = t.r * 2;
  if (t.kind === 'paper') return [L, L, L];
  const [w, h] = t.kind === 'twig' ? [0.13, 0.1] : [0.36, 0.04];
  return turn ? [w, L, h] : [L, w, h];
}

/** しまってある物の置き方（床の物・捨てた物は null） */
export function storedPose(room: RoomDef, s: RoomState, id: string): Pose | null {
  const l = locate(s, id);
  if (l.at === 'shelf') {
    const sh = room.shapes.book;
    const slot = rowSlots(room, s.levels[l.level] ?? [])[l.index];
    const lv = room.bookshelf.levels[l.level];
    if (!slot || !lv) return null;
    return { x: room.bookshelf.depth - BOOK_INSET - sh.d / 2, y: (slot.y0 + slot.y1) / 2, z: lv.z, face: 'x', lying: false };
  }
  if (l.at === 'spot') {
    const sp = spotOf(room, l.spot);
    return sp ? { x: sp.x, y: sp.y, z: sp.z, face: sp.face, lying: false } : null;
  }
  return null;
}

export function floorPose(room: RoomDef, id: string, p: FloorPos): Pose {
  const sh = shapeOf(room, id);
  return { x: p.x, y: p.y, z: 0, face: p.turn ? 'x' : 'y', lying: sh ? liesFlat(sh) : false };
}

export interface Box {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

export function boxAt(x: number, y: number, z: number, [dx, dy, dz]: readonly [number, number, number]): Box {
  return { x0: x - dx / 2, y0: y - dy / 2, z0: z, x1: x + dx / 2, y1: y + dy / 2, z1: z + dz };
}

/** 物が占めている箱（しまってある物も、床の物も。捨てた物は null） */
export function boxOf(room: RoomDef, s: RoomState, id: string): Box | null {
  const p = s.floor[id];
  const t = s.trash[id];
  if (p && t) return boxAt(p.x, p.y, 0, trashExtent(t, p.turn));
  const sh = shapeOf(room, id);
  if (!sh) return null;
  const pose = p ? floorPose(room, id, p) : storedPose(room, s, id);
  return pose ? boxAt(pose.x, pose.y, pose.z, extentOf(sh, pose)) : null;
}

/** 床に置いたときに、物の中心から端までのだいたいの長さ */
export function floorRadius(room: RoomDef, s: RoomState, id: string): number {
  const t = s.trash[id];
  if (t) return t.r;
  const sh = shapeOf(room, id);
  if (!sh) return 0.3;
  const [dx, dy] = extentOf(sh, { face: 'y', lying: true });
  return Math.max(dx, dy) / 2;
}

/** 床の上の位置を、壁・家具・ゴミ箱にめり込まないところへずらす */
export function clampToFloor(room: RoomDef, x: number, y: number, r: number): { x: number; y: number } {
  const { w, d } = room.size;
  const m = r + FLOOR_MARGIN;
  const inRoom = () => {
    x = Math.min(Math.max(x, m), w - m);
    y = Math.min(Math.max(y, m), d - m);
  };
  inRoom();
  // 家具の上なら、家具の前へ（2回まわして、家具のあいだで押し合ってもおさまるように）
  for (let pass = 0; pass < 2; pass++) {
    for (const f of footprints(room)) {
      if (x > f.x0 - m && x < f.x1 + m && y > f.y0 - m && y < f.y1 + m) {
        if (f.push === 'x') x = f.x1 + m;
        else y = f.y1 + m;
      }
    }
  }
  const bin = room.bin;
  const dx = x - bin.x;
  const dy = y - bin.y;
  const dist = Math.hypot(dx, dy);
  const need = bin.r + m;
  if (dist < need) {
    const [ux, uy] = dist > 1e-6 ? [dx / dist, dy / dist] : [-1, 0];
    // ゴミ箱のまわりの、いちばん近い所へ。ゴミ箱と壁のすきまに入らないときは、壁ぞいに横へずらす
    const cands = [{ x: bin.x + ux * need, y: bin.y + uy * need }];
    for (const wy of [m, d - m]) {
      const h = need * need - (wy - bin.y) ** 2;
      if (h >= 0) cands.push({ x: bin.x - Math.sqrt(h), y: wy }, { x: bin.x + Math.sqrt(h), y: wy });
    }
    for (const wx of [m, w - m]) {
      const h = need * need - (wx - bin.x) ** 2;
      if (h >= 0) cands.push({ x: wx, y: bin.y - Math.sqrt(h) }, { x: wx, y: bin.y + Math.sqrt(h) });
    }
    const inside = (p: { x: number; y: number }) => p.x >= m - 1e-9 && p.x <= w - m + 1e-9 && p.y >= m - 1e-9 && p.y <= d - m + 1e-9;
    const ok = cands.filter(inside).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
    const p = ok[0] ?? cands[0];
    if (p) [x, y] = [p.x, p.y];
  }
  inRoom();
  return { x, y };
}

/** 床に置く（棚から下ろすのもこれ） */
export function placeOnFloor(room: RoomDef, s: RoomState, id: string, x: number, y: number, turn = false): RoomState {
  const next = without(s, id);
  const p = clampToFloor(room, x, y, floorRadius(room, s, id));
  next.floor[id] = { ...p, turn };
  return next;
}

/** ゴミをゴミ箱に捨てる。ゴミ以外は何もしない */
export function throwAway(s: RoomState, id: string): RoomState {
  if (!isTrash(s, id)) return s;
  const next = without(s, id);
  const trash = { ...s.trash };
  delete trash[id];
  return { ...next, trash };
}

/** ゴミを床に足す（鳥が置いていく） */
export function addTrash(room: RoomDef, s: RoomState, t: TrashDef, x: number, y: number, turn = false): RoomState {
  return placeOnFloor(room, { ...s, trash: { ...s.trash, [t.id]: t } }, t.id, x, y, turn);
}

/** 床の空いていそうな場所をランダムに選ぶ（ほかの物から少し離す） */
export function randomFloorSpot(
  room: RoomDef,
  rng: () => number,
  r: number,
  avoid: readonly { x: number; y: number }[],
): { x: number; y: number } {
  const { w, d } = room.size;
  let best: { x: number; y: number } | null = null;
  let bestGap = -1;
  for (let i = 0; i < 48; i++) {
    const p = clampToFloor(room, 0.6 + rng() * (w - 1.2), 0.6 + rng() * (d - 1.2), r);
    // 休んでいる猫やゴミ箱の後ろには置かない（見えなくなるので）
    if (hiddenOnFloor(room, p.x, p.y, r)) continue;
    const gap = Math.min(Infinity, ...avoid.map((a) => Math.hypot(a.x - p.x, a.y - p.y)));
    if (gap > 1.1) return p;
    if (gap > bestGap) {
      best = p;
      bestGap = gap;
    }
  }
  // 何回引いても隠れる所だったとき（まず起きない）は、部屋の奥のまんなかあたりに置く
  return best ?? clampToFloor(room, w / 2, d * 0.3, r);
}

/** 休んでいる猫の体の範囲（猫の位置からの距離。絵は src/view/render.ts の catSvg） */
export const CAT_BODY = { x0: -0.95, x1: 0.65, y0: -0.37, y1: 0.93, h: CAT_H } as const;

/**
 * 床の (x, y) に半径 r の物を置くと、休んでいる猫・ゴミ箱・洗濯かごの後ろに隠れるか（重なるときも）。
 * 画面の上で、物の床の範囲と猫・ゴミ箱・洗濯かごの絵の範囲（どれも外側の四角で見る）が重なっていて、
 * 物がそれより手前（後から描かれる側）でなければ、隠れるとみなす
 */
export function hiddenOnFloor(room: RoomDef, x: number, y: number, r: number): boolean {
  const c = room.catRest;
  const b = room.bin;
  const k = room.basket;
  const talls = [
    { x0: c.x + CAT_BODY.x0, x1: c.x + CAT_BODY.x1, y0: c.y + CAT_BODY.y0, y1: c.y + CAT_BODY.y1, h: CAT_BODY.h },
    { x0: b.x - b.r, x1: b.x + b.r, y0: b.y - b.r, y1: b.y + b.r, h: b.h },
    { x0: k.x0, x1: k.x1, y0: 0, y1: k.depth, h: k.height },
  ];
  const [x0, x1, y0, y1] = [x - r, x + r, y - r, y + r];
  return talls.some((t) => {
    if (x0 >= t.x1 || y0 >= t.y1) return false;
    // 画面の横は x − y、縦は (x + y) / 2 − z に比例する
    const across = x0 - y1 < t.x1 - t.y0 && t.x0 - t.y1 < x1 - y0;
    const down = (x0 + y0) / 2 < (t.x1 + t.y1) / 2 && (t.x0 + t.y0) / 2 - t.h < (x1 + y1) / 2;
    return across && down;
  });
}

/** 部屋を開いたときの状態。同じシードなら同じ散らかり方になる */
export function initialState(room: RoomDef, seed: number): RoomState {
  const rng = createRng(seed);
  const levels: string[][] = room.bookshelf.levels.map(() => []);
  let s: RoomState = { levels, spots: {}, floor: {}, trash: {} };
  const ofKind = (k: Kind) => room.items.filter((it) => room.shapes[it.shape].kind === k);

  // まず全部しまう。本はいちばん空いている段へ、ほかの物は空いている置き場へ（どこに入るかはシードで決まる）
  for (const b of ofKind('book')) {
    let best = 0;
    levels.forEach((row, i) => {
      if (row.length < (levels[best]?.length ?? Infinity)) best = i;
    });
    levels[best]?.push(b.id);
  }
  for (const k of KINDS.filter((x) => x !== 'book')) {
    const spots = shuffle(rng, spotsOf(room).filter((sp) => sp.kind === k));
    ofKind(k).forEach((it, i) => {
      const sp = spots[i];
      if (sp) s.spots[sp.id] = it.id;
    });
  }

  // 決まった数を床に散らかす（猫の休む場所はあけておく）
  const taken: { x: number; y: number }[] = [room.catRest];
  for (const k of KINDS) {
    for (const it of shuffle(rng, ofKind(k)).slice(0, room.start[k])) {
      const p = randomFloorSpot(room, rng, floorRadius(room, s, it.id), taken);
      taken.push(p);
      s = placeOnFloor(room, s, it.id, p.x, p.y, rng() < 0.5);
    }
  }

  // 紙くず
  for (let i = 0; i < room.start.trash; i++) {
    const t: TrashDef = { id: `trash${i + 1}`, kind: 'paper', r: 0.16 + rng() * 0.06, tint: rng() };
    const p = randomFloorSpot(room, rng, t.r, taken);
    taken.push(p);
    s = addTrash(room, s, t, p.x, p.y);
  }
  return s;
}

/** 物の id が、部屋の定義にある物か */
export function isItem(room: RoomDef, id: string): boolean {
  return itemOf(room, id) !== undefined;
}
