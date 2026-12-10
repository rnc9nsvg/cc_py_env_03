import { innerRange, parseGuest, shapeOf, spotOf, stackOf, stacksOf } from './data/room';
import { createSavableRng } from './lib/rng';
import { canSpread, isGuest, isItem, usedWidth } from './state/room';
import { carrySeed, fixAway, makeHome, roomSeed, spillSeed, type Home } from './state/house';
import { isVisiting, type Visit } from './state/visit';
import type { Liquid, RoomDef, RoomState, TrashKind } from './types';

/**
 * 進み具合の保存（ブラウザの localStorage）。
 * - 保存するのは、6部屋の中身・猫か鳥が来るまでの残り時間と来ている途中の動き・見ている部屋・シード
 * - 閉じているあいだは時間が止まる（開いたら、残り時間も来ている途中の動きも続きから）
 * - 部屋のデータ（data/rooms/*.json・data/shapes.json）が変わった部屋は、その部屋だけシードから作り直す
 * - 中身がおかしい部屋も、その部屋だけ作り直す（こわれた保存でもゲームが止まらないように）
 * - よその部屋の物（猫がほかの部屋から持ってきた物）は、置いてある部屋の床に「持ち主の部屋/物」の id で入る。持ち主の部屋では、どこにもない。
 *   作り直した部屋があってずれたら、読み込むときにそろえる（src/state/house.ts の fixAway）。これを足したときに保存の形の版は上げていない（前の保存もそのまま読める）
 * - 床の水たまり（こぼれた水・しょうゆ）は、部屋の状態の spills に入る。これを足したときも保存の形の版は上げていない（前の保存は、水たまりなしで読める）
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
  /** 猫がほかの部屋の物を持ってくるかを決める乱数の続き（これを足す前の保存にはない。ないときは、はじめから） */
  carry?: number;
  /** こぼれるかを決める乱数の続き（これを足す前の保存にはない。ないときは、はじめから） */
  spill?: number;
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
        {
          fp: roomPrint(h.room),
          state: h.state,
          visit: h.visit,
          rng: h.rng.state(),
          carry: h.carryRng.state(),
          spill: h.spillRng.state(),
          birdVisits: h.birdVisits,
          windVisits: h.windVisits,
          done: [...h.done],
        },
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
    const h = saved === undefined ? null : restoreHome(room, saved, shift, roomSeed(seed, room.seedNo), awayIn(savedHomes, room.id));
    if (h) return h;
    // 保存になかった部屋（あとから足した部屋）は、何も言わずに最初から
    if (saved !== undefined) reset.push(room);
    return makeHome(room, roomSeed(seed, room.seedNo));
  });
  // 最初からにした部屋があると、よその部屋の物の行方がずれるので、そろえる（ダブった物は消して、どこにもない物は持ち主の部屋にしまう）
  fixAway(homes);
  return { seed, homes, room: Math.max(0, rooms.findIndex((r) => r.id === data.room)), reset };
}

/** 保存の中で、ほかの部屋の床によその部屋の物として出ている、部屋 roomId の物の id */
function awayIn(savedHomes: Obj, roomId: string): Set<string> {
  const out = new Set<string>();
  for (const [rid, sh] of Object.entries(savedHomes)) {
    if (rid === roomId || !isObj(sh) || !isObj(sh.state) || !isObj(sh.state.floor)) continue;
    for (const id of Object.keys(sh.state.floor)) {
      const g = parseGuest(id);
      if (g && g.owner === roomId) out.add(g.id);
    }
  }
  return out;
}

const rngState = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 0xffffffff;

function restoreHome(room: RoomDef, saved: unknown, shift: number, seed: number, away: ReadonlySet<string>): Home | null {
  if (!isObj(saved) || saved.fp !== roomPrint(room)) return null;
  const { state, visit, rng, carry, spill, birdVisits, windVisits, done } = saved;
  if (!rngState(rng) || !(carry === undefined || rngState(carry)) || !(spill === undefined || rngState(spill))) return null;
  if (!count(birdVisits) || !count(windVisits)) return null;
  if (!Array.isArray(done) || !done.every((d) => typeof d === 'string')) return null;
  if (!checkVisit(visit) || checkState(room, state, away).length > 0) return null;
  const v = shiftVisit(visit, shift);
  return {
    room,
    state: state as RoomState,
    visit: v,
    rng: createSavableRng(rng),
    carryRng: createSavableRng(carry ?? carrySeed(seed)),
    spillRng: createSavableRng(spill ?? spillSeed(seed)),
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
          ...(p.carry === undefined ? {} : { carry: { ...p.carry, at: p.carry.at + dt } }),
          ...(p.petAt === undefined ? {} : { petAt: p.petAt + dt }),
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
          ...(p.shooAt === undefined ? {} : { shooAt: p.shooAt + dt }),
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
      (p.petAt === undefined || num(p.petAt)) &&
      (p.carry === undefined || (isObj(p.carry) && str(p.carry.room) && str(p.carry.id) && num(p.carry.at) && spot2(p.carry.to))) &&
      arr(p.stops, (s) => isObj(s) && str(s.furniture) && p3(s.spot) && num(s.jumpAt) && num(s.leaveAt)) &&
      arr(p.steps, (s) => isObj(s) && str(s.id) && count(s.stop) && dest(s.from) && num(s.at) && spot2(s.to) && isObj(s.to) && typeof s.to.spread === 'boolean')
    );
  if (v.mode === 'bird')
    return (
      (p.shooAt === undefined || num(p.shooAt)) &&
      arr(p.legs, (l) => isObj(l) && p3(l.from) && p3(l.to) && num(l.start) && num(l.end)) &&
      arr(p.steps, (s) => isObj(s) && trashDef(s.trash) && num(s.at) && spot2(s.to))
    );
  if (v.mode === 'wind') return arr(p.steps, (s) => isObj(s) && trashDef(s.trash) && num(s.leaveAt) && num(s.at) && p3(s.from) && spot2(s.to));
  return false;
}

/**
 * 部屋の状態が、その部屋の定義に合っているか。合っていない所を返す（空なら合っている）。
 * 物はどれも、ちょうど1か所（本棚の段・置き場・重ねる所・クローゼットの棒・床のどれか。away にある物は、ほかの部屋の床）にあること。
 * away は、ほかの部屋の床に、よその部屋の物として出ているこの部屋の物の id（保存の中のほかの部屋から数える）
 */
export function checkState(room: RoomDef, s: unknown, away: ReadonlySet<string> = new Set()): string[] {
  if (!isObj(s)) return ['状態がない'];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  const see = (id: string) => seen.set(id, (seen.get(id) ?? 0) + 1);
  // よその部屋の物は、床にだけある（家具にはしまえない）
  const kindIs = (id: unknown, k: string) => str(id) && !isGuest(id) && shapeOf(room, id)?.kind === k;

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

  // 水たまり（「spill:こぼした物の id」→ 水たまり。小さいマスが部屋の床の中に収まっていて、濡れているマスがあること）
  if (s.spills !== undefined) {
    if (!isObj(s.spills)) errors.push('水たまりの形がおかしい');
    else
      for (const [id, sp] of Object.entries(s.spills)) if (!spillOk(room, sp) || !id.startsWith('spill:')) errors.push(`水たまり ${id} がおかしい`);
  }

  // 物はどれも、ちょうど1か所に（猫がよその部屋に持っていった物は、その部屋の床に）
  for (const it of room.items) {
    const n = (seen.get(it.id) ?? 0) + (away.has(it.id) ? 1 : 0);
    if (n !== 1) errors.push(`${it.id} が ${n} か所にある`);
  }
  return errors;
}

const LIQUIDS: readonly Liquid[] = ['water', 'soy'];

/** 水たまりの形が、保存から戻せるか */
function spillOk(room: RoomDef, sp: unknown): boolean {
  if (!isObj(sp) || !LIQUIDS.includes(sp.liquid as Liquid) || !num(sp.x) || !num(sp.y) || !num(sp.c) || sp.c <= 0) return false;
  const { n, wet, n0 } = sp;
  if (!count(n) || n < 1 || n > 100 || !str(wet) || wet.length !== n * n || !/^[01]+$/.test(wet) || !count(n0)) return false;
  const left = wet.split('').filter((ch) => ch === '1').length;
  if (left === 0 || left > n0) return false;
  return wetInside(room, sp.x, sp.y, sp.c, n, wet);
}

/** 濡れているマスが、どれも部屋の床の中にあるか */
function wetInside(room: RoomDef, x: number, y: number, c: number, n: number, wet: string): boolean {
  for (let k = 0; k < wet.length; k++) {
    if (wet[k] !== '1') continue;
    const px = x + ((k % n) + 0.5) * c;
    const py = y + (Math.floor(k / n) + 0.5) * c;
    if (px < 0 || px > room.size.w || py < 0 || py > room.size.d) return false;
  }
  return true;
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
