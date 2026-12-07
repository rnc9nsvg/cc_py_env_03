import { innerRange, shapeOf, spotOf, stackOf, stacksOf } from './data/room';
import { createSavableRng } from './lib/rng';
import { canSpread, isItem, usedWidth } from './state/room';
import { makeHome, roomSeed, type Home } from './state/house';
import { isVisiting, type Visit } from './state/visit';
import type { RoomDef, RoomState, TrashKind } from './types';

/**
 * 進み具合の保存（ブラウザの localStorage）。
 * - 保存するのは、6部屋の中身・猫か鳥が来るまでの残り時間と来ている途中の動き・見ている部屋・シード
 * - 閉じているあいだは時間が止まる（開いたら、残り時間も来ている途中の動きも続きから）
 * - 部屋のデータ（data/rooms/*.json・data/shapes.json）が変わった部屋は、その部屋だけシードから作り直す
 * - 中身がおかしい部屋も、その部屋だけ作り直す（こわれた保存でもゲームが止まらないように）
 */

export const SAVE_KEY = 'katazuke.save';
/** 保存の形の版。保存する中身の形（RoomState・Visit・下の SaveData）を変えたら上げる。違う版の保存は使わない（最初から） */
export const SAVE_VERSION = 1;
/** 状態が変わったときに保存する間隔（これより短い間隔では保存しない。画面を離れるときは、すぐ保存する） */
export const SAVE_INTERVAL_MS = 1000;

interface SavedHome {
  /** 部屋のデータの指紋（roomPrint） */
  fp: string;
  state: RoomState;
  visit: Visit;
  /** 猫か鳥が来るのを決める乱数の続き */
  rng: number;
  birdVisits: number;
  windVisits: number;
  /** 来ている途中の計画のうち、済んだ手順 */
  done: string[];
}

export interface SaveData {
  v: number;
  seed: number;
  /** 見ている部屋の id */
  room: string;
  /** 保存したときの時計（performance.now()）。開いたときに、残り時間をそのままにするのに使う */
  clock: number;
  /** 部屋の id → その部屋 */
  homes: Record<string, SavedHome>;
}

export interface Restored {
  seed: number;
  homes: Home[];
  /** 見ていた部屋（今の家にない部屋なら、いちばん最初の部屋） */
  room: number;
  /** 保存はあったけれど、データが変わった・中身がおかしいので最初からにした部屋 */
  reset: RoomDef[];
}

/** 部屋のデータの指紋。部屋のファイルと物の形（data/shapes.json）のどこかが変わると変わる（"_" で始まる説明書きは見ない） */
export function roomPrint(room: RoomDef): string {
  const text = JSON.stringify(room, (k, v: unknown) => (k.startsWith('_') ? undefined : v));
  // FNV-1a（32ビット）
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** 家を保存する形にする。clock はいまの performance.now() */
export function toSave(homes: readonly Home[], current: Home, seed: number, clock: number): SaveData {
  return {
    v: SAVE_VERSION,
    seed,
    room: current.room.id,
    clock,
    homes: Object.fromEntries(
      homes.map((h) => [
        h.room.id,
        { fp: roomPrint(h.room), state: h.state, visit: h.visit, rng: h.rng.state(), birdVisits: h.birdVisits, windVisits: h.windVisits, done: [...h.done] },
      ]),
    ),
  };
}

/**
 * 保存から家を作り直す。clock はいまの performance.now()（残り時間がそのままになるように、時刻をずらす）。
 * 保存が使えなければ null。部屋ごとに、データが変わった・中身がおかしい部屋はシードから作り直す
 */
export function fromSave(data: unknown, rooms: readonly RoomDef[], clock: number): Restored | null {
  if (!isObj(data) || data.v !== SAVE_VERSION) return null;
  const seed = data.seed;
  if (!(typeof seed === 'number' && Number.isInteger(seed) && seed > 0) || !num(data.clock) || !isObj(data.homes) || typeof data.room !== 'string') return null;
  const shift = clock - data.clock;
  const savedHomes = data.homes;
  const reset: RoomDef[] = [];
  const homes = rooms.map((room) => {
    const saved = savedHomes[room.id];
    const h = saved === undefined ? null : restoreHome(room, saved, shift);
    if (h) return h;
    // 保存になかった部屋（あとから足した部屋）は、何も言わずに最初から
    if (saved !== undefined) reset.push(room);
    return makeHome(room, roomSeed(seed, room.seedNo));
  });
  return { seed, homes, room: Math.max(0, rooms.findIndex((r) => r.id === data.room)), reset };
}

function restoreHome(room: RoomDef, saved: unknown, shift: number): Home | null {
  if (!isObj(saved) || saved.fp !== roomPrint(room)) return null;
  const { state, visit, rng, birdVisits, windVisits, done } = saved;
  if (!(typeof rng === 'number' && Number.isInteger(rng) && rng >= 0 && rng <= 0xffffffff)) return null;
  if (!count(birdVisits) || !count(windVisits)) return null;
  if (!Array.isArray(done) || !done.every((d) => typeof d === 'string')) return null;
  if (!checkVisit(visit) || checkState(room, state).length > 0) return null;
  const v = shiftVisit(visit, shift);
  return {
    room,
    state: state as RoomState,
    visit: v,
    rng: createSavableRng(rng),
    birdVisits,
    windVisits,
    done: new Set(shiftDone(done, visit, v)),
  };
}

/** 来ている途中の計画の時刻を、dt ミリ秒ずらす */
export function shiftVisit(v: Visit, dt: number): Visit {
  switch (v.mode) {
    case 'rest':
      return v.at === undefined ? { mode: 'rest' } : { mode: 'rest', at: v.at + dt };
    case 'wait':
      return { mode: 'wait', at: v.at + dt };
    case 'cat': {
      const p = v.plan;
      return {
        mode: 'cat',
        plan: {
          ...p,
          start: p.start + dt,
          end: p.end + dt,
          stops: p.stops.map((s) => ({ ...s, jumpAt: s.jumpAt + dt, leaveAt: s.leaveAt + dt })),
          steps: p.steps.map((s) => ({ ...s, at: s.at + dt })),
          ...(p.rumpleAt === undefined ? {} : { rumpleAt: p.rumpleAt + dt }),
        },
      };
    }
    case 'bird': {
      const p = v.plan;
      return {
        mode: 'bird',
        plan: {
          ...p,
          start: p.start + dt,
          end: p.end + dt,
          legs: p.legs.map((l) => ({ ...l, start: l.start + dt, end: l.end + dt })),
          steps: p.steps.map((s) => ({ ...s, at: s.at + dt })),
        },
      };
    }
    case 'wind': {
      const p = v.plan;
      return { mode: 'wind', plan: { ...p, start: p.start + dt, end: p.end + dt, steps: p.steps.map((s) => ({ ...s, leaveAt: s.leaveAt + dt, at: s.at + dt })) } };
    }
  }
}

/** 済んだ手順の印（「cat{始まった時刻}:物の id」など。src/state/house.ts の runSteps）を、ずらした時刻に合わせる */
function shiftDone(done: readonly string[], from: Visit, to: Visit): string[] {
  if (!isVisiting(from) || !isVisiting(to)) return [];
  const a = `${from.mode}${from.plan.start}:`;
  const b = `${to.mode}${to.plan.start}:`;
  return done.filter((d) => d.startsWith(a)).map((d) => b + d.slice(a.length));
}

// ---- 中身のチェック ----

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const count = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
const str = (x: unknown): x is string => typeof x === 'string';
const p3 = (x: unknown): boolean => isObj(x) && num(x.x) && num(x.y) && num(x.z);
const TRASH_KINDS: readonly TrashKind[] = ['paper', 'snack', 'twig', 'leaf', 'fallen'];
const trashDef = (x: unknown): boolean => isObj(x) && str(x.id) && TRASH_KINDS.includes(x.kind as TrashKind) && num(x.r) && x.r > 0 && num(x.tint);
const spot2 = (x: unknown): boolean => isObj(x) && num(x.x) && num(x.y) && typeof x.turn === 'boolean';
const arr = (x: unknown, ok: (e: unknown) => boolean): boolean => Array.isArray(x) && x.every(ok);
const dest = (x: unknown): boolean =>
  isObj(x) && ((x.at === 'shelf' && count(x.level)) || (x.at === 'spot' && str(x.spot)) || (x.at === 'stack' && str(x.stack)) || x.at === 'rail');

/** 猫か鳥が来るの（Visit）が、保存から戻せる形か */
export function checkVisit(v: unknown): v is Visit {
  if (!isObj(v)) return false;
  if (v.mode === 'rest') return v.at === undefined || num(v.at);
  if (v.mode === 'wait') return num(v.at);
  const p = v.plan;
  if (!isObj(p) || !num(p.start) || !num(p.end)) return false;
  if (v.mode === 'cat')
    return (
      p3(p.from) &&
      (p.rumpleAt === undefined || num(p.rumpleAt)) &&
      arr(p.stops, (s) => isObj(s) && str(s.furniture) && p3(s.spot) && num(s.jumpAt) && num(s.leaveAt)) &&
      arr(p.steps, (s) => isObj(s) && str(s.id) && count(s.stop) && dest(s.from) && num(s.at) && spot2(s.to) && isObj(s.to) && typeof s.to.spread === 'boolean')
    );
  if (v.mode === 'bird')
    return (
      arr(p.legs, (l) => isObj(l) && p3(l.from) && p3(l.to) && num(l.start) && num(l.end)) &&
      arr(p.steps, (s) => isObj(s) && trashDef(s.trash) && num(s.at) && spot2(s.to))
    );
  if (v.mode === 'wind') return arr(p.steps, (s) => isObj(s) && trashDef(s.trash) && num(s.leaveAt) && num(s.at) && p3(s.from) && spot2(s.to));
  return false;
}

/**
 * 部屋の状態が、その部屋の定義に合っているか。合っていない所を返す（空なら合っている）。
 * 物はどれも、ちょうど1か所（本棚の段・置き場・重ねる所・クローゼットの棒・床のどれか）にあること
 */
export function checkState(room: RoomDef, s: unknown): string[] {
  if (!isObj(s)) return ['状態がない'];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  const see = (id: string) => seen.set(id, (seen.get(id) ?? 0) + 1);
  const kindIs = (id: unknown, k: string) => str(id) && shapeOf(room, id)?.kind === k;

  // 本棚の段
  const nLevels = room.bookshelf?.levels.length ?? 0;
  if (!Array.isArray(s.levels) || s.levels.length !== nLevels) errors.push('本棚の段の数が合わない');
  else {
    const [a, b] = nLevels > 0 ? innerRange(room) : [0, 0];
    s.levels.forEach((row: unknown, i) => {
      if (!Array.isArray(row) || !row.every((id) => kindIs(id, 'book'))) return void errors.push(`本棚の ${i + 1} 段目に本でない物がある`);
      row.forEach(see);
      if (usedWidth(room, row) > b - a + 1e-9) errors.push(`本棚の ${i + 1} 段目に入りきらない`);
    });
  }

  // 決まった置き場
  if (!isObj(s.spots)) errors.push('置き場がない');
  else
    for (const [sp, id] of Object.entries(s.spots)) {
      const spot = spotOf(room, sp);
      if (!spot || !kindIs(id, spot.kind)) errors.push(`置き場 ${sp} の物が合わない`);
      else see(id as string);
    }

  // 重ねる所（食器棚）
  if (s.stacks !== undefined) {
    if (!isObj(s.stacks)) errors.push('重ねる所の形がおかしい');
    else
      for (const [stId, ids] of Object.entries(s.stacks)) {
        const st = stackOf(room, stId);
        if (!st || !Array.isArray(ids) || !ids.every((id) => kindIs(id, st.kind)) || ids.length > st.cap) errors.push(`重ねる所 ${stId} の物が合わない`);
        else ids.forEach(see);
      }
  } else if (stacksOf(room).length > 0) errors.push('重ねる所がない');

  // クローゼットの棒
  if (s.rail !== undefined) {
    if (!room.closet || !Array.isArray(s.rail) || !s.rail.every((id) => kindIs(id, 'garment')) || s.rail.length > room.closet.slots) errors.push('クローゼットの洋服が合わない');
    else s.rail.forEach(see);
  } else if (room.closet) errors.push('クローゼットがない');

  // 布団
  if (s.messyBed !== undefined && (typeof s.messyBed !== 'boolean' || !room.bed)) errors.push('布団の形がおかしい');

  // 床とゴミ
  const trash = isObj(s.trash) ? s.trash : null;
  if (!trash) errors.push('ゴミがない');
  if (!isObj(s.floor)) errors.push('床がない');
  else
    for (const [id, pos] of Object.entries(s.floor)) {
      if (!isObj(pos) || !num(pos.x) || !num(pos.y) || !num(pos.z) || typeof pos.turn !== 'boolean') {
        errors.push(`床の ${id} の位置がおかしい`);
        continue;
      }
      if (pos.x < 0 || pos.x > room.size.w || pos.y < 0 || pos.y > room.size.d || pos.z < 0 || pos.z > room.size.h) errors.push(`床の ${id} が部屋の外にある`);
      if (isItem(room, id)) see(id);
      else if (!trash || !(id in trash)) errors.push(`床の ${id} が何かわからない`);
    }
  if (trash)
    for (const [id, t] of Object.entries(trash)) {
      if (!trashDef(t) || (t as Obj).id !== id || isItem(room, id)) errors.push(`ゴミ ${id} の形がおかしい`);
      else if (!isObj(s.floor) || !(id in s.floor)) errors.push(`ゴミ ${id} が床にない`);
    }

  // 広げてある服（床にある服だけ）
  if (s.spread !== undefined) {
    if (!isObj(s.spread)) errors.push('広げた服の形がおかしい');
    else
      for (const [id, on] of Object.entries(s.spread))
        if (on !== true || !canSpread(room, id) || !isObj(s.floor) || !(id in s.floor)) errors.push(`広げた服 ${id} がおかしい`);
  }

  // 物はどれも、ちょうど1か所に
  for (const it of room.items) {
    const n = seen.get(it.id) ?? 0;
    if (n !== 1) errors.push(`${it.id} が ${n} か所にある`);
  }
  return errors;
}

// ---- ブラウザに保存する ----

/** 保存を読む。found は保存があったか（あっても読めなければ data は undefined。読めないときは、呼ぶ側で知らせて最初から） */
export function readSave(): { found: boolean; data: unknown } {
  let text: string | null;
  try {
    text = window.localStorage.getItem(SAVE_KEY);
  } catch {
    // 保存を禁止する設定など。保存はないものとして始める（保存しようとしたときに「保存できなかった」と出る）
    return { found: false, data: undefined };
  }
  if (text === null) return { found: false, data: undefined };
  try {
    return { found: true, data: JSON.parse(text) as unknown };
  } catch {
    return { found: true, data: undefined };
  }
}

/** 保存する。できなかったら false（容量がいっぱい・保存を禁止する設定など） */
export function writeSave(data: SaveData): boolean {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/** 保存を消す（「最初から」） */
export function clearSave(): void {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // 消せないのは保存を禁止する設定のときで、そのときは保存もできていない（次に開いたときは、新しいシードの URL で始まる）
  }
}
