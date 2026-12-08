import { CONFIG } from '../config';
import { BOOK_GAP, BURNER_H, CAT_H, footprints, innerRange, itemOf, KINDS, parseGuest, railRange, shapeOf, spotOf, spotsOf, stackOf, stacksOf } from '../data/room';
import { createRng, randInt, shuffle } from '../lib/rng';
import type { Dest, FloorPos, Kind, Loc, Pose, RoomDef, RoomState, ShapeDef, TrashDef, TrashKind } from '../types';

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

/** away は、よその部屋の物（持ち主の部屋でしかしまえない） */
export type PlaceCheck = { ok: true } | { ok: false; reason: 'kind' | 'full' | 'taken' | 'spread' | 'away' };

/** よその部屋の物（猫がほかの部屋から持ってきた物。id は「持ち主の部屋/物」）か */
export function isGuest(id: string): boolean {
  return parseGuest(id) !== null;
}

/** 床にある、よその部屋の物 */
export function guestsOf(s: RoomState): string[] {
  return Object.keys(s.floor).filter(isGuest);
}

/** 重ねる所（食器棚）に重ねてある物（下から順に）。excludeId の物は数えない */
export function stackIds(s: RoomState, stack: string, excludeId?: string): string[] {
  const ids = s.stacks?.[stack] ?? [];
  return excludeId === undefined ? ids : ids.filter((x) => x !== excludeId);
}

/** 床に広げてある服か */
export function isSpread(s: RoomState, id: string): boolean {
  return s.spread?.[id] === true;
}

/** 広げられる物（服）か */
export function canSpread(room: RoomDef, id: string): boolean {
  return shapeOf(room, id)?.spread !== undefined;
}

/** id を広げてある／たたんである状態にする（ほかは変えない） */
function withSpread(s: RoomState, id: string, on: boolean): RoomState {
  if (isSpread(s, id) === on) return s;
  const spread = { ...s.spread };
  if (on) spread[id] = true;
  else delete spread[id];
  return { ...s, spread };
}

/** id の物を、そこにしまえるか */
export function canPlace(room: RoomDef, s: RoomState, id: string, dest: Dest): PlaceCheck {
  const sh = shapeOf(room, id);
  if (!sh || isTrash(s, id)) return { ok: false, reason: 'kind' };
  // よその部屋の物は、この部屋の家具にはしまえない（同じ種類の家具があっても）
  if (isGuest(id)) return { ok: false, reason: 'away' };
  if (dest.at === 'shelf') {
    if (sh.kind !== 'book' || !room.bookshelf?.levels[dest.level]) return { ok: false, reason: 'kind' };
    const [a, b] = innerRange(room);
    const ids = (s.levels[dest.level] ?? []).filter((x) => x !== id);
    if (usedWidth(room, [...ids, id]) > b - a + 1e-9) return { ok: false, reason: 'full' };
    return { ok: true };
  }
  if (dest.at === 'rail') {
    const cl = room.closet;
    if (sh.kind !== 'garment' || !cl) return { ok: false, reason: 'kind' };
    if ((s.rail ?? []).filter((x) => x !== id).length >= cl.slots) return { ok: false, reason: 'full' };
    return { ok: true };
  }
  if (dest.at === 'stack') {
    const st = stackOf(room, dest.stack);
    if (!st || st.kind !== sh.kind) return { ok: false, reason: 'kind' };
    if (stackIds(s, dest.stack, id).length >= st.cap) return { ok: false, reason: 'full' };
    return { ok: true };
  }
  const sp = spotOf(room, dest.spot);
  if (!sp || sp.kind !== sh.kind) return { ok: false, reason: 'kind' };
  // 広げたままの服はしまえない（たたんでから）
  if (isSpread(s, id)) return { ok: false, reason: 'spread' };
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
  for (const [stack, ids] of Object.entries(s.stacks ?? {})) {
    const index = ids.indexOf(id);
    if (index >= 0) return { at: 'stack', stack, index };
  }
  const ri = s.rail?.indexOf(id) ?? -1;
  if (ri >= 0) return { at: 'rail', index: ri };
  const pos = s.floor[id];
  if (pos) return { at: 'floor', pos };
  return { at: 'gone' };
}

/** 部屋がきれい（しまう物はぜんぶしまった、ゴミはぜんぶ捨てた、布団も整えた、こぼれた水も拭いた） */
export function isClean(s: RoomState): boolean {
  return messCount(s) === 0;
}

/** 床に出ている物とゴミの数（布団が乱れていたら、それも1つ。水たまりも1つずつ） */
export function messCount(s: RoomState): number {
  return Object.keys(s.floor).length + (s.messyBed ? 1 : 0) + (s.spills ? Object.keys(s.spills).length : 0);
}

/** 布団を整える（寝室） */
export function makeBed(s: RoomState): RoomState {
  return s.messyBed ? { ...s, messyBed: false } : s;
}

/** 布団を乱す（猫が乗ったとき） */
export function rumpleBed(room: RoomDef, s: RoomState): RoomState {
  return room.bed && !s.messyBed ? { ...s, messyBed: true } : s;
}

/**
 * id の物を、いまある場所から抜く（どこにも置かない）。床の山から抜いたら、上に乗っていた物は下に落ちる。
 * ドラッグしているあいだの見た目にも使う
 */
export function liftOut(room: RoomDef, s: RoomState, id: string): RoomState {
  const floor = { ...s.floor };
  delete floor[id];
  const spots: Record<string, string> = {};
  for (const [k, v] of Object.entries(s.spots)) if (v !== id) spots[k] = v;
  const next: RoomState = { ...s, levels: s.levels.map((ids) => ids.filter((x) => x !== id)), spots, floor };
  // 重ねてある物を抜いたら、上の物が下に詰まる
  if (s.stacks) next.stacks = Object.fromEntries(Object.entries(s.stacks).map(([k, ids]) => [k, ids.includes(id) ? ids.filter((x) => x !== id) : ids]));
  // ハンガーの洋服を抜いたら、残りの洋服が奥に詰まる
  if (s.rail) next.rail = s.rail.filter((x) => x !== id);
  return id in s.floor ? settleFloor(room, next) : next;
}

/** 本を段の index 番目に差し込む（同じ段の中での並べ替えもこれ）。入るかどうかは canPlace で先に確かめる */
export function insertBook(room: RoomDef, s: RoomState, id: string, level: number, index: number): RoomState {
  const next = liftOut(room, s, id);
  const row = next.levels[level];
  if (!row) return s;
  row.splice(Math.max(0, Math.min(index, row.length)), 0, id);
  return next;
}

/** 洋服をクローゼットの棒の index 番目（奥から）にかける（同じ棒の中での並べ替えもこれ）。入るかどうかは canPlace で先に確かめる */
export function hangGarment(room: RoomDef, s: RoomState, id: string, index: number): RoomState {
  const next = liftOut(room, s, id);
  const rail = [...(next.rail ?? [])];
  rail.splice(Math.max(0, Math.min(index, rail.length)), 0, id);
  return { ...next, rail };
}

/** 棒にかけた洋服の並び（0番目が奥）から、それぞれの洋服の真ん中の x を出す（奥から1着ぶんずつ詰める） */
export function railSlots(room: RoomDef, ids: readonly string[]): { id: string; x: number }[] {
  const cl = room.closet;
  if (!cl) return [];
  const { a, pitch } = railRange(cl);
  return ids.map((id, i) => ({ id, x: a + pitch * (i + 0.5) }));
}

/** 決まった置き場に置く。入るかどうかは canPlace で先に確かめる（しまった服は、たたんである） */
export function putInSpot(room: RoomDef, s: RoomState, id: string, spot: string): RoomState {
  const next = withSpread(liftOut(room, s, id), id, false);
  next.spots[spot] = id;
  return next;
}

/** 重ねる所（食器棚）のいちばん上に重ねる。入るかどうかは canPlace で先に確かめる */
export function putOnStack(room: RoomDef, s: RoomState, id: string, stack: string): RoomState {
  const next = liftOut(room, s, id);
  return { ...next, stacks: { ...next.stacks, [stack]: [...stackIds(next, stack), id] } };
}

/**
 * id の物をしまえる、空いている所（持ち主の部屋に戻すとき）。本はいちばん空いている段のはし、
 * 置き場・クローゼットの棒は空いている所、重ねる所はいちばん少ない所。どこも空いていなければ null
 */
export function homeDest(room: RoomDef, s: RoomState, id: string): Dest | null {
  const sh = shapeOf(room, id);
  if (!sh || isGuest(id)) return null;
  const ok = (d: Dest) => canPlace(room, s, id, d).ok;
  if (sh.kind === 'book') {
    const levels = (room.bookshelf?.levels ?? []).map((_, level) => level).filter((level) => ok({ at: 'shelf', level }));
    const best = levels.sort((a, b) => freeWidth(room, s, b, id) - freeWidth(room, s, a, id) || a - b)[0];
    return best === undefined ? null : { at: 'shelf', level: best };
  }
  if (sh.kind === 'garment') return ok({ at: 'rail' }) ? { at: 'rail' } : null;
  const st = stacksOf(room)
    .filter((x) => ok({ at: 'stack', stack: x.id }))
    .sort((a, b) => stackIds(s, a.id, id).length - stackIds(s, b.id, id).length)[0];
  if (st) return { at: 'stack', stack: st.id };
  // 広げてある服も、たたんでしまう
  const t = withSpread(s, id, false);
  const sp = spotsOf(room).find((x) => canPlace(room, t, id, { at: 'spot', spot: x.id }).ok);
  return sp ? { at: 'spot', spot: sp.id } : null;
}

/** id の物を dest にしまう（本は段の右のはし、洋服は棒の手前のはし）。入るかどうかは canPlace で先に確かめる */
export function storeAt(room: RoomDef, s: RoomState, id: string, dest: Dest): RoomState {
  if (dest.at === 'shelf') return insertBook(room, s, id, dest.level, (s.levels[dest.level] ?? []).filter((x) => x !== id).length);
  if (dest.at === 'rail') return hangGarment(room, s, id, (s.rail ?? []).filter((x) => x !== id).length);
  if (dest.at === 'stack') return putOnStack(room, s, id, dest.stack);
  return putInSpot(room, s, id, dest.spot);
}

/**
 * id の物を、部屋の空いている所にしまう（よその部屋から持ち主の部屋に戻ってきたとき）。
 * どこも空いていなければ（まず起きない）、部屋のまんなかの床に置く
 */
export function putAway(room: RoomDef, s: RoomState, id: string): RoomState {
  const dest = homeDest(room, s, id);
  if (dest) return storeAt(room, s, id, dest);
  return placeOnFloor(room, s, id, room.size.w / 2, room.size.d / 2, false, false);
}

/** 重ねる所の index 番目の物の底の高さ（下の物の重ねる高さ nest を足していく） */
function stackZ(room: RoomDef, s: RoomState, stack: string, index: number): number {
  const st = stackOf(room, stack);
  let z = st?.z ?? 0;
  for (const id of stackIds(s, stack).slice(0, index)) z += shapeOf(room, id)?.nest ?? 0;
  return z;
}

/** 床に広げてある服をたたむ（その場で小さくなる。上に乗っていた物は下りる）。広げてある服でなければ何もしない */
export function fold(room: RoomDef, s: RoomState, id: string): RoomState {
  if (!isSpread(s, id) || !(id in s.floor)) return s;
  return settleFloor(room, withSpread(s, id, false));
}

/** 床に寝かせて置く物（本・クッション・洋服） */
export function liesFlat(sh: ShapeDef): boolean {
  return sh.kind === 'book' || sh.kind === 'cushion' || sh.kind === 'garment';
}

/** 置き方に合わせた、x・y・z 方向の大きさ（広げてある服は、広げたときの大きさ） */
export function extentOf(sh: ShapeDef, pose: Pick<Pose, 'face' | 'lying' | 'spread'>): [number, number, number] {
  let along = sh.w;
  let deep = sh.d;
  let tall = sh.h;
  if (pose.spread && sh.spread) {
    along = sh.spread.w;
    deep = sh.spread.d;
    tall = sh.spread.h;
  } else if (pose.lying && liesFlat(sh)) {
    along = sh.h;
    deep = Math.max(sh.w, sh.d);
    tall = Math.min(sh.w, sh.d);
  }
  return pose.face === 'y' ? [along, deep, tall] : [deep, along, tall];
}

/** ゴミの、長い辺と直角の向きの幅と、高さ（紙くずは丸いので別） */
const TRASH_CROSS: Record<Exclude<TrashKind, 'paper'>, [number, number]> = {
  twig: [0.13, 0.1],
  leaf: [0.36, 0.04],
  snack: [0.36, 0.1],
  fallen: [0.5, 0.05],
};

/** ゴミの x・y・z 方向の大きさ */
export function trashExtent(t: TrashDef, turn: boolean): [number, number, number] {
  const L = t.r * 2;
  if (t.kind === 'paper') return [L, L, L];
  const [w, h] = TRASH_CROSS[t.kind];
  return turn ? [w, L, h] : [L, w, h];
}

/** しまってある物の置き方（床の物・捨てた物は null） */
export function storedPose(room: RoomDef, s: RoomState, id: string): Pose | null {
  const l = locate(s, id);
  if (l.at === 'shelf') {
    const sh = room.shapes.book;
    const slot = rowSlots(room, s.levels[l.level] ?? [])[l.index];
    const bs = room.bookshelf;
    const lv = bs?.levels[l.level];
    if (!slot || !bs || !lv) return null;
    return { x: bs.depth - BOOK_INSET - sh.d / 2, y: (slot.y0 + slot.y1) / 2, z: lv.z, face: 'x', lying: false };
  }
  if (l.at === 'spot') {
    const sp = spotOf(room, l.spot);
    // つるす置き場（フック）は、物の上の端がフックの高さ
    return sp ? { x: sp.x, y: sp.y, z: sp.hang ? sp.z - (shapeOf(room, id)?.h ?? 0) : sp.z, face: sp.face, lying: false } : null;
  }
  if (l.at === 'rail') {
    const cl = room.closet;
    const slot = railSlots(room, s.rail ?? [])[l.index];
    const sh = shapeOf(room, id);
    // 洋服の上の端（ハンガーのフック）が棒の高さ
    return cl && slot && sh ? { x: slot.x, y: cl.depth / 2, z: cl.railZ - sh.h, face: 'y', lying: false } : null;
  }
  if (l.at === 'stack') {
    const st = stackOf(room, l.stack);
    return st ? { x: st.x, y: st.y, z: stackZ(room, s, l.stack, l.index), face: st.face, lying: false } : null;
  }
  return null;
}

export function floorPose(room: RoomDef, s: RoomState, id: string, p: FloorPos): Pose {
  const sh = shapeOf(room, id);
  return { x: p.x, y: p.y, z: p.z, face: p.turn ? 'x' : 'y', lying: sh ? liesFlat(sh) : false, ...(isSpread(s, id) ? { spread: true } : {}) };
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

/** 床の p の位置に置いたときの、物（ゴミも）の箱 */
function floorBoxAt(room: RoomDef, s: RoomState, id: string, p: FloorPos): Box | null {
  const t = s.trash[id];
  if (t) return boxAt(p.x, p.y, p.z, trashExtent(t, p.turn));
  const sh = shapeOf(room, id);
  return sh ? boxAt(p.x, p.y, p.z, extentOf(sh, floorPose(room, s, id, p))) : null;
}

/** 物が占めている箱（しまってある物も、床の物も。捨てた物は null） */
export function boxOf(room: RoomDef, s: RoomState, id: string): Box | null {
  const p = s.floor[id];
  if (p) return floorBoxAt(room, s, id, p);
  const sh = shapeOf(room, id);
  if (!sh) return null;
  const pose = storedPose(room, s, id);
  if (!pose) return null;
  const b = boxAt(pose.x, pose.y, pose.z, extentOf(sh, pose));
  // 重ねてある物は、下の物の上の端より上だけ（お椀は下のお椀の中に入っていて、そこは見えないので。つかむ物を見えている物にする）
  const l = locate(s, id);
  if (l.at === 'stack' && l.index > 0) {
    const below = stackIds(s, l.stack)[l.index - 1] as string;
    const under = boxOf(room, s, below);
    if (under) b.z0 = Math.min(Math.max(b.z0, under.z1), b.z1);
  }
  return b;
}

/** 床の上で、これより広く重なっていたら上に乗る（角がかすっただけなら乗らない）（マス） */
const STACK_OVERLAP = 0.04;

/** 床の物の箱 a が、b の上に乗っているか（じかに、か、間にほかの物をはさんで。床の上で重なっていて、a の底が b の上の面より上） */
function restsOn(a: Box, b: Box): boolean {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return ox > STACK_OVERLAP && oy > STACK_OVERLAP && a.z0 >= b.z1 - 1e-6;
}

/**
 * 床の山で、id の物の上に乗っている物を上へたどって、上に何も乗っていない物を返す（山のいちばん上の物。枝分かれしていれば2つ以上）。
 * id の上に何も乗っていなければ [id]。床の物でなければ [id]
 */
export function floorTops(room: RoomDef, s: RoomState, id: string): string[] {
  if (!(id in s.floor)) return [id];
  const boxes: [string, Box][] = [];
  for (const k of Object.keys(s.floor)) {
    const b = boxOf(room, s, k);
    if (b) boxes.push([k, b]);
  }
  const boxOfId = new Map(boxes);
  const seen = new Set([id]);
  const queue = [id];
  const tops: string[] = [];
  while (queue.length) {
    const k = queue.shift() as string;
    const b = boxOfId.get(k);
    const up = b ? boxes.filter(([o, ob]) => o !== k && restsOn(ob, b)).map(([o]) => o) : [];
    if (!up.length) tops.push(k);
    for (const o of up)
      if (!seen.has(o)) {
        seen.add(o);
        queue.push(o);
      }
  }
  return tops;
}

/**
 * 床の (x, y) に id の物を置いたら、どの高さに乗るか。下に重なる床の物のうち、いちばん上の面の高さ（なければ 0）。
 * id の物そのものは数えない
 */
export function restHeight(room: RoomDef, s: RoomState, id: string, x: number, y: number, turn: boolean): number {
  const me = floorBoxAt(room, s, id, { x, y, z: 0, turn });
  if (!me) return 0;
  let z = 0;
  for (const [oid, p] of Object.entries(s.floor)) {
    if (oid === id) continue;
    const b = floorBoxAt(room, s, oid, p);
    if (!b) continue;
    const ox = Math.min(me.x1, b.x1) - Math.max(me.x0, b.x0);
    const oy = Math.min(me.y1, b.y1) - Math.max(me.y0, b.y0);
    if (ox > STACK_OVERLAP && oy > STACK_OVERLAP) z = Math.max(z, b.z1);
  }
  return z;
}

/** 床の物を、下の物がなくなった分だけ下ろす（低い物から順に、下にある物の上に乗せ直す） */
export function settleFloor(room: RoomDef, s: RoomState): RoomState {
  const ids = Object.keys(s.floor).sort((a, b) => (s.floor[a] as FloorPos).z - (s.floor[b] as FloorPos).z || (a < b ? -1 : 1));
  const done: RoomState = { ...s, floor: {} };
  let changed = false;
  for (const id of ids) {
    const p = s.floor[id] as FloorPos;
    const z = restHeight(room, done, id, p.x, p.y, p.turn);
    if (Math.abs(z - p.z) > 1e-9) changed = true;
    done.floor[id] = Math.abs(z - p.z) > 1e-9 ? { ...p, z } : p;
  }
  if (!changed) return s;
  // 床の物の並び（キーの順）は、もとのまま
  const floor: Record<string, FloorPos> = {};
  for (const id of Object.keys(s.floor)) floor[id] = done.floor[id] as FloorPos;
  return { ...s, floor };
}

/** 床に置いたときに、物の中心から端までのだいたいの長さ（spread は、広げて置くか。ふだんはいまの状態） */
export function floorRadius(room: RoomDef, s: RoomState, id: string, spread = isSpread(s, id)): number {
  const t = s.trash[id];
  if (t) return t.r;
  const sh = shapeOf(room, id);
  if (!sh) return 0.3;
  const [dx, dy] = extentOf(sh, { face: 'y', lying: true, spread });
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

/**
 * 床に置く（棚から下ろすのもこれ）。下にほかの物があれば、その上に乗る。
 * spread を true にすると、服を広げて置く（猫が落とした服）。false ならたたんで置く。ふだん（undefined）はいまの状態のまま
 */
export function placeOnFloor(room: RoomDef, s: RoomState, id: string, x: number, y: number, turn = false, spread?: boolean): RoomState {
  const lifted = spread === undefined || !canSpread(room, id) ? liftOut(room, s, id) : withSpread(liftOut(room, s, id), id, spread);
  const p = clampToFloor(room, x, y, floorRadius(room, lifted, id));
  const z = restHeight(room, lifted, id, p.x, p.y, turn);
  return { ...lifted, floor: { ...lifted.floor, [id]: { ...p, z, turn } } };
}

/** ゴミをゴミ箱に捨てる。ゴミ以外は何もしない */
export function throwAway(room: RoomDef, s: RoomState, id: string): RoomState {
  if (!isTrash(s, id)) return s;
  const next = liftOut(room, s, id);
  const trash = { ...s.trash };
  delete trash[id];
  return { ...next, trash };
}

/** ゴミを床に足す（鳥が置いていく） */
export function addTrash(room: RoomDef, s: RoomState, t: TrashDef, x: number, y: number, turn = false): RoomState {
  return placeOnFloor(room, { ...s, trash: { ...s.trash, [t.id]: t } }, t.id, x, y, turn);
}

/** 床の空いていそうな場所をランダムに選ぶ（ほかの物から gap 以上離す。離せないときは、なるべく離す） */
export function randomFloorSpot(
  room: RoomDef,
  rng: () => number,
  r: number,
  avoid: readonly { x: number; y: number }[],
  gap = 1.1,
): { x: number; y: number } {
  const { w, d } = room.size;
  let best: { x: number; y: number } | null = null;
  let bestGap = -1;
  for (let i = 0; i < 48; i++) {
    const p = clampToFloor(room, 0.6 + rng() * (w - 1.2), 0.6 + rng() * (d - 1.2), r);
    // 休んでいる猫やゴミ箱の後ろには置かない（見えなくなるので）
    if (hiddenOnFloor(room, p.x, p.y, r)) continue;
    const near = Math.min(Infinity, ...avoid.map((a) => Math.hypot(a.x - p.x, a.y - p.y)));
    if (near > gap) return p;
    if (near > bestGap) {
      best = p;
      bestGap = near;
    }
  }
  // 何回引いても隠れる所だったとき（まず起きない）は、部屋の奥のまんなかあたりに置く
  return best ?? clampToFloor(room, w / 2, d * 0.3, r);
}

/** 猫の体の範囲（猫の位置からの距離。絵は src/view/render.ts の catSvg。大きさは CONFIG.cat.size） */
export const CAT_BODY = {
  x0: -0.95 * CONFIG.cat.size,
  x1: 0.65 * CONFIG.cat.size,
  y0: -0.37 * CONFIG.cat.size,
  y1: 0.93 * CONFIG.cat.size,
  h: CAT_H,
} as const;

/**
 * 床の (x, y) に半径 r の物を置くと、休んでいる猫・ゴミ箱・服の棚（庭はレンガの台・ひな壇とその上の鉢も。キッチンはカウンター）の後ろに隠れるか（重なるときも）。
 * 画面の上で、物の床の範囲と猫・ゴミ箱・服の棚の絵の範囲（どれも外側の四角で見る）が重なっていて、
 * 物がそれより手前（後から描かれる側）でなければ、隠れるとみなす
 */
export function hiddenOnFloor(room: RoomDef, x: number, y: number, r: number): boolean {
  const c = room.catRest;
  const b = room.bin;
  const k = room.clothShelf;
  const talls = [
    { x0: c.x + CAT_BODY.x0, x1: c.x + CAT_BODY.x1, y0: c.y + CAT_BODY.y0, y1: c.y + CAT_BODY.y1, h: CAT_BODY.h },
    { x0: b.x - b.r, x1: b.x + b.r, y0: b.y - b.r, y1: b.y + b.r, h: b.h },
  ];
  if (k) talls.push({ x0: k.x0, x1: k.x1, y0: 0, y1: k.depth, h: k.height });
  const br = room.brickStand;
  if (br) talls.push({ x0: 0, x1: br.depth, y0: br.y0, y1: br.y1, h: br.height + room.shapes.bigPot.h });
  const ps = room.plantStand;
  if (ps) talls.push({ x0: ps.x0, x1: ps.x1, y0: 0, y1: ps.depth, h: Math.max(ps.topZ + room.shapes.smallPot.h, ps.lowZ + room.shapes.plant.h) });
  // キッチン：カウンター（と、コンロの鍋）
  const co = room.counter;
  if (co) talls.push({ x0: co.x0, x1: co.x1, y0: 0, y1: co.depth, h: co.height + BURNER_H + room.shapes.pot.h });
  const [x0, x1, y0, y1] = [x - r, x + r, y - r, y + r];
  return talls.some((t) => {
    if (x0 >= t.x1 || y0 >= t.y1) return false;
    // 画面の横は x − y、縦は (x + y) / 2 − z に比例する
    const across = x0 - y1 < t.x1 - t.y0 && t.x0 - t.y1 < x1 - y0;
    const down = (x0 + y0) / 2 < (t.x1 + t.y1) / 2 && (t.x0 + t.y0) / 2 - t.h < (x1 + y1) / 2;
    return across && down;
  });
}

/** 最初の散らかり方（src/config.ts の pile） */
export interface PileConfig {
  count: readonly [number, number];
  share: number;
  radius: number;
  maxHeight: number;
  gap: number;
  trashMix: Readonly<Partial<Record<TrashKind, number>>>;
}

/** 割合にしたがって、ゴミの種類を1つ選ぶ */
export function pickTrashKind(rng: () => number, mix: PileConfig['trashMix']): TrashKind {
  const entries = (Object.entries(mix) as [TrashKind, number][]).filter(([, w]) => w > 0);
  let u = rng() * entries.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of entries) {
    u -= w;
    if (u < 0) return k;
  }
  return entries[entries.length - 1]?.[0] ?? 'paper';
}

/** ゴミを1つ作る。大きさ（r）は種類ごとに少しずつちがう */
export function makeTrash(id: string, kind: TrashKind, rng: () => number): TrashDef {
  const r: Record<TrashKind, () => number> = {
    paper: () => 0.16 + rng() * 0.06,
    snack: () => 0.24 + rng() * 0.04,
    twig: () => 0.36 + rng() * 0.08,
    leaf: () => 0.3,
    // 庭の落ち葉は、鳥の葉っぱより大きい（スマホでもつかみやすいように）
    fallen: () => 0.38 + rng() * 0.06,
  };
  return { id, kind, r: r[kind](), tint: rng() };
}

/** その部屋の山の積み方（src/config.ts の pile に、部屋ごとの pile を上書きしたもの） */
export function pileOf(room: RoomDef): PileConfig {
  return { ...CONFIG.pile, ...room.pile };
}

/** 部屋を開いたときの状態。同じシードなら同じ散らかり方になる。床に出す物とゴミの多くは、いくつかの山に積む */
export function initialState(room: RoomDef, seed: number, cfg: PileConfig = pileOf(room)): RoomState {
  const rng = createRng(seed);
  const levels: string[][] = (room.bookshelf?.levels ?? []).map(() => []);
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
  // 重ねる物（お皿・お椀）は、その種類の重ねる所に、順番にならして重ねる（どこから入れるかはシードで決まる）。重ねる所がない部屋では、乱数を使わない
  if (room.cupboard) {
    const stacks: Record<string, string[]> = Object.fromEntries(stacksOf(room).map((st) => [st.id, []]));
    for (const k of KINDS) {
      const sts = shuffle(
        rng,
        stacksOf(room).filter((st) => st.kind === k),
      );
      let j = 0;
      for (const it of ofKind(k)) {
        for (let tries = 0; tries < sts.length; tries++, j++) {
          const st = sts[j % sts.length];
          const ids = st ? stacks[st.id] : undefined;
          if (st && ids && ids.length < st.cap) {
            ids.push(it.id);
            j++;
            break;
          }
        }
      }
    }
    s = { ...s, stacks };
  }
  // クローゼットがある部屋（寝室）：洋服は、ぜんぶ棒にかける（物の並びの順に奥から）。布団は、はじめは乱れている
  if (room.closet) s = { ...s, rail: ofKind('garment').map((it) => it.id) };
  if (room.bed) s = { ...s, messyBed: true };

  // 床に出す物（種類ごとに決まった数）と、ゴミ
  const out: string[] = [];
  for (const k of KINDS) for (const it of shuffle(rng, ofKind(k)).slice(0, room.start[k] ?? 0)) out.push(it.id);
  const trash = { ...s.trash };
  for (let i = 0; i < room.start.trash; i++) {
    const t = makeTrash(`trash${i + 1}`, pickTrashKind(rng, cfg.trashMix), rng);
    trash[t.id] = t;
    out.push(t.id);
  }
  // 床に出す服は、広げてある
  const spread: Record<string, true> = {};
  for (const id of out) if (canSpread(room, id)) spread[id] = true;
  s = { ...s, trash, spread };

  // 山の真ん中を決める（猫の休む場所から離して、山どうしも離す）
  const all = shuffle(rng, out);
  const nPile = Math.round(all.length * cfg.share);
  const centers: { x: number; y: number }[] = [];
  const nCenters = Math.max(1, randInt(rng, cfg.count[0], cfg.count[1]));
  for (let i = 0; i < nCenters; i++) centers.push(randomFloorSpot(room, rng, cfg.radius, [room.catRest, ...centers], cfg.gap));

  // 山に積む。大きい物ほど先に積んで（山の下のほうに来やすい。きっちり大きい順にすると本ばかりの塔になるので、ばらつかせる）、
  // あとの物ほど真ん中に寄せる
  const order = new Map<string, number>();
  for (const id of all.slice(0, nPile)) {
    const b = floorBoxAt(room, s, id, { x: 0, y: 0, z: 0, turn: false });
    order.set(id, (b ? (b.x1 - b.x0) * (b.y1 - b.y0) : 0) * (0.4 + rng()));
  }
  const pileIds = all.slice(0, nPile).sort((a, b) => (order.get(b) ?? 0) - (order.get(a) ?? 0));
  pileIds.forEach((id, i) => {
    const c = centers[i % centers.length] as { x: number; y: number };
    const r = floorRadius(room, s, id);
    const reach = cfg.radius * (1 - (0.5 * i) / Math.max(1, pileIds.length));
    let best: { x: number; y: number; turn: boolean; top: number } | null = null;
    for (let tries = 0; tries < 12; tries++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * reach;
      const turn = rng() < 0.5;
      const p = clampToFloor(room, c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, r);
      // 休んでいる猫・ゴミ箱・服の棚の後ろには置かない（見えなくなるので）
      if (hiddenOnFloor(room, p.x, p.y, r)) continue;
      const b = floorBoxAt(room, s, id, { ...p, z: restHeight(room, s, id, p.x, p.y, turn), turn });
      const top = b ? b.z1 : 0;
      if (!best || top < best.top) best = { ...p, turn, top };
      if (top <= cfg.maxHeight) break;
    }
    const at = best ?? { ...randomFloorSpot(room, rng, r, [room.catRest, ...centers]), turn: false };
    s = placeOnFloor(room, s, id, at.x, at.y, at.turn);
  });

  // 残りはバラで、山や猫の休む場所から少し離して置く
  const taken: { x: number; y: number }[] = [room.catRest, ...centers];
  for (const id of all.slice(nPile)) {
    const p = randomFloorSpot(room, rng, floorRadius(room, s, id), taken);
    taken.push(p);
    s = placeOnFloor(room, s, id, p.x, p.y, rng() < 0.5);
  }
  return s;
}

/** 物の id が、部屋の定義にある物か */
export function isItem(room: RoomDef, id: string): boolean {
  return itemOf(room, id) !== undefined;
}
