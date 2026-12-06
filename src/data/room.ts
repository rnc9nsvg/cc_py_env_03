import shapesRaw from '../../data/shapes.json';
import kidsRaw from '../../data/rooms/kids.json';
import livingRaw from '../../data/rooms/living.json';
import studyRaw from '../../data/rooms/study.json';
import { CONFIG } from '../config';
import type { ItemDef, Kind, RoomDef, ShapeDef, ShapeId, Spot, ToyShelfDef } from '../types';

/** 段の中で、本と本のあいだにあける、ごく小さいすき間（描いたときに背が見分けられるように） */
export const BOOK_GAP = 0.015;

export const KINDS: readonly Kind[] = ['book', 'toy', 'mug', 'cushion', 'plant', 'cloth'];
const SHAPES: readonly ShapeId[] = ['book', 'ball', 'block', 'car', 'mug', 'cushion', 'plant', 'shirt', 'socks'];

/** 猫の高さ（絵は src/view/render.ts の catSvg。大きさは CONFIG.cat.size） */
export const CAT_H = 1.1 * CONFIG.cat.size;

/** 種類ごとの名前（画面に出す） */
export const KIND_NAME: Record<Kind, string> = { book: '本', toy: 'おもちゃ', mug: 'マグ', cushion: 'クッション', plant: '植木鉢', cloth: '服' };

const itemMaps = new WeakMap<RoomDef, Map<string, ItemDef>>();
export function itemOf(room: RoomDef, id: string): ItemDef | undefined {
  let m = itemMaps.get(room);
  if (!m) {
    m = new Map(room.items.map((it) => [it.id, it]));
    itemMaps.set(room, m);
  }
  return m.get(id);
}

export function shapeOf(room: RoomDef, id: string): ShapeDef | undefined {
  const it = itemOf(room, id);
  return it ? room.shapes[it.shape] : undefined;
}

/** 本棚の段の中で本を置ける y の範囲 [奥, 手前]（本棚がない部屋は [0, 0]） */
export function innerRange(room: RoomDef): [number, number] {
  const s = room.bookshelf;
  return s ? [s.y0 + s.side, s.y1 - s.side] : [0, 0];
}

/** 本棚の1段に入る本の数 */
export function levelCapacity(room: RoomDef): number {
  const [a, b] = innerRange(room);
  return Math.floor((b - a + BOOK_GAP + 1e-9) / (room.shapes.book.w + BOOK_GAP));
}

/** おもちゃを置く位置（おもちゃ棚の前の端から、おもちゃの真ん中まで） */
const TOY_FRONT = 0.34;

/** マスに区切った棚（おもちゃ棚・服の棚）のマスの大きさ */
export function shelfCell(t: ToyShelfDef): { w: number; h: number } {
  return { w: (t.x1 - t.x0 - t.side * (t.cols + 1)) / t.cols, h: (t.height - t.board * (t.rows + 1)) / t.rows };
}

/** たたんだ服を置く位置（服の棚の前の端から、服の真ん中まで） */
const CLOTH_FRONT = 0.34;

/** 服の棚のマスの中で、服を置く奥行きの位置（横の板に隠れにくいように、マスの前のほうに置く） */
export function clothSpotY(k: ToyShelfDef): number {
  return k.depth - CLOTH_FRONT;
}

/** 窓辺の板の x の範囲と、上の面の高さ（窓辺がない部屋は、窓の幅） */
export function sillRange(room: RoomDef): { x0: number; x1: number; z: number } {
  const wn = room.window;
  const o = room.windowsill?.over ?? 0;
  return { x0: wn.x0 - o, x1: wn.x1 + o, z: wn.z0 };
}

const spotCache = new WeakMap<RoomDef, Spot[]>();
/** 決まった置き場をすべて出す（おもちゃ棚のマス → マグの棚 → ソファの席 → 窓辺 → 服の棚のマスの順） */
export function spotsOf(room: RoomDef): Spot[] {
  const cached = spotCache.get(room);
  if (cached) return cached;
  const spots: Spot[] = [];

  const t = room.toyShelf;
  const cell = t ? shelfCell(t) : { w: 0, h: 0 };
  for (let r = 0; t && r < t.rows; r++) {
    for (let c = 0; c < t.cols; c++) {
      const u0 = t.x0 + t.side + c * (cell.w + t.side);
      const z0 = t.board + r * (cell.h + t.board);
      spots.push({
        id: `toy${r * t.cols + c + 1}`,
        kind: 'toy',
        face: 'y',
        x: u0 + cell.w / 2,
        // 仕切りに隠れにくいように、マスの前のほうに置く
        y: t.depth - TOY_FRONT,
        z: z0,
        plane: t.depth - TOY_FRONT,
        u0,
        u1: u0 + cell.w,
        z0,
        z1: z0 + cell.h,
      });
    }
  }

  const m = room.mugShelf;
  const mw = m ? (m.x1 - m.x0) / m.spots : 0;
  for (let i = 0; m && i < m.spots; i++) {
    const u0 = m.x0 + i * mw;
    const z0 = m.z + m.board;
    spots.push({ id: `mug${i + 1}`, kind: 'mug', face: 'y', x: u0 + mw / 2, y: m.depth / 2, z: z0, plane: m.depth / 2, u0, u1: u0 + mw, z0, z1: z0 + m.gap });
  }

  const s = room.sofa;
  const sw = s ? (s.y1 - s.y0 - s.arm * 2) / s.seats : 0;
  const cd = room.shapes.cushion.d;
  for (let i = 0; s && i < s.seats; i++) {
    const u0 = s.y0 + s.arm + i * sw;
    const x = s.back + cd / 2 + 0.02;
    spots.push({
      id: `seat${i + 1}`,
      kind: 'cushion',
      face: 'x',
      x,
      y: u0 + sw / 2,
      z: s.seatZ,
      plane: x,
      u0,
      u1: u0 + sw,
      // 席の前のほうで離しても、その席に入るように、下は座面より少し下まで
      z0: s.seatZ - 0.45,
      z1: s.seatZ + room.shapes.cushion.h + 0.1,
    });
  }

  const ws = room.windowsill;
  const sill = sillRange(room);
  const pw = ws ? (sill.x1 - sill.x0) / ws.spots : 0;
  const plantH = Math.max(...room.items.filter((it) => room.shapes[it.shape]?.kind === 'plant').map((it) => room.shapes[it.shape].h), 0.5);
  for (let i = 0; ws && i < ws.spots; i++) {
    const u0 = sill.x0 + i * pw;
    spots.push({ id: `sill${i + 1}`, kind: 'plant', face: 'y', x: u0 + pw / 2, y: ws.depth / 2, z: sill.z, plane: ws.depth / 2, u0, u1: u0 + pw, z0: sill.z, z1: sill.z + plantH });
  }

  const k = room.clothShelf;
  const cc = k ? shelfCell(k) : { w: 0, h: 0 };
  const cy = k ? clothSpotY(k) : 0;
  for (let r = 0; k && r < k.rows; r++) {
    for (let c = 0; c < k.cols; c++) {
      const u0 = k.x0 + k.side + c * (cc.w + k.side);
      const z0 = k.board + r * (cc.h + k.board);
      spots.push({ id: `cloth${r * k.cols + c + 1}`, kind: 'cloth', face: 'y', x: u0 + cc.w / 2, y: cy, z: z0, plane: cy, u0, u1: u0 + cc.w, z0, z1: z0 + cc.h });
    }
  }
  spotCache.set(room, spots);
  return spots;
}

export function spotOf(room: RoomDef, id: string): Spot | undefined {
  return spotsOf(room).find((sp) => sp.id === id);
}

/** 床の上で家具が占めている所。物はここに置けないので、push の向き（家具の前）へずらす */
export interface Footprint {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  push: 'x' | 'y';
}

const footCache = new WeakMap<RoomDef, Footprint[]>();
export function footprints(room: RoomDef): Footprint[] {
  const cached = footCache.get(room);
  if (cached) return cached;
  const b = room.bookshelf;
  const t = room.toyShelf;
  const s = room.sofa;
  const k = room.clothShelf;
  const fs: Footprint[] = [];
  // 本棚。本棚とおもちゃ棚のあいだの奥の角（物が隠れてしまう）も、本棚の前に出す
  if (b) fs.push({ x0: 0, y0: 0, x1: b.depth, y1: b.y1, push: 'x' });
  if (t) fs.push({ x0: t.x0, y0: 0, x1: t.x1, y1: t.depth, push: 'y' });
  if (s) fs.push({ x0: 0, y0: s.y0, x1: s.depth, y1: s.y1, push: 'x' });
  if (k) fs.push({ x0: k.x0, y0: 0, x1: k.x1, y1: k.depth, push: 'y' });
  // 本棚とソファのあいだのすきまが、ソファの背もたれより狭いときは、そこに置いた物がソファに隠れるので、家具の前に出す
  const gap = s && b ? s.y0 - b.y1 : 0;
  if (s && b && gap > 0 && gap <= s.backH) fs.push({ x0: 0, y0: b.y1, x1: Math.max(b.depth, s.depth), y1: s.y0, push: 'x' });
  footCache.set(room, fs);
  return fs;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;

/** 部屋の定義がおかしくないか調べる。問題があれば文章のリストを返す（空なら OK） */
export function checkRoom(room: RoomDef): string[] {
  const errors: string[] = [];
  const { size, bookshelf: bs, toyShelf: ts, mugShelf: ms, sofa, windowsill: ws, clothShelf: cs, bin } = room;

  if (!room.id || !/^[a-z0-9-]+$/.test(room.id)) errors.push('部屋の id は英小文字・数字・- だけにする');
  if (!room.name) errors.push('部屋の名前（name）がない');
  for (const id of SHAPES) {
    const sh = room.shapes[id];
    if (!sh) {
      errors.push(`形 ${id} が shapes にない`);
      continue;
    }
    if (!KINDS.includes(sh.kind)) errors.push(`形 ${id} の kind ${sh.kind} がわからない`);
    if (!(sh.w > 0 && sh.d > 0 && sh.h > 0)) errors.push(`形 ${id} の大きさが0以下`);
    const sp = sh.spread;
    if (sh.kind === 'cloth' && !sp) errors.push(`服（${id}）に広げたときの大きさ（spread）がない`);
    if (sp && !(sp.w > 0 && sp.d > 0 && sp.h > 0)) errors.push(`形 ${id} の広げたときの大きさが0以下`);
  }
  if (errors.length) return errors;

  const ids = new Set<string>();
  const count: Record<Kind, number> = { book: 0, toy: 0, mug: 0, cushion: 0, plant: 0, cloth: 0 };
  for (const it of room.items) {
    if (ids.has(it.id)) errors.push(`物の id が重複している：${it.id}`);
    ids.add(it.id);
    const sh = room.shapes[it.shape];
    if (!sh) errors.push(`${it.id} の形 ${it.shape} が shapes にない`);
    else count[sh.kind]++;
    if (!/^#[0-9a-f]{6}$/i.test(it.color)) errors.push(`${it.id} の色が #rrggbb になっていない`);
    if (/^(trash|bird)/.test(it.id)) errors.push(`${it.id}：trash・bird で始まる id はゴミ用`);
  }

  // 本棚
  const book = room.shapes.book;
  if (bs) {
    bs.levels.forEach((lv, i) => {
      const next = bs.levels[i + 1];
      const ceil = next ? next.z - bs.board : bs.height - bs.board;
      if (lv.z + lv.h > ceil + 1e-9) errors.push(`本棚の${i + 1}段目の高さが上の棚板にぶつかる`);
      if (book.h > lv.h) errors.push(`本棚の${i + 1}段目に本が入らない（本の背が高い）`);
    });
    if (book.d > bs.depth) errors.push('本の奥行きが本棚より深い');
  }
  if (count.book > levelCapacity(room) * (bs?.levels.length ?? 0)) errors.push(bs ? '本が本棚に入りきらない' : '本があるのに本棚がない');

  // おもちゃ棚・マグの棚・ソファ・窓辺・服の棚
  const kindSpots = (k: Kind) => spotsOf(room).filter((sp) => sp.kind === k).length;
  const sill = sillRange(room);
  const lack = (k: Kind, has: unknown, name: string, home: string) => {
    if (count[k] > kindSpots(k)) errors.push(has ? `${name}が${home}に入りきらない` : `${name}があるのに${home}がない`);
  };
  lack('toy', ts, 'おもちゃ', 'おもちゃ棚');
  lack('mug', ms, 'マグ', 'マグの棚');
  lack('cushion', sofa, 'クッション', 'ソファ');
  lack('plant', ws, '植木鉢', '窓辺');
  lack('cloth', cs, '服', '服の棚');
  // 部屋にある物だけ、入るかを調べる（ない物の形は、ほかの部屋のための物）
  const used = new Set(room.items.map((it) => it.shape));
  for (const id of SHAPES) {
    const sh = room.shapes[id];
    if (!used.has(id)) continue;
    if (sh.kind === 'toy' && ts) {
      const cell = shelfCell(ts);
      if (sh.w > cell.w || sh.h > cell.h || sh.d / 2 > TOY_FRONT || sh.d / 2 > ts.depth - ts.back - TOY_FRONT) errors.push(`おもちゃ（${id}）がマスに入らない`);
    }
    if (sh.kind === 'mug' && ms && (sh.w > (ms.x1 - ms.x0) / ms.spots || sh.h > ms.gap || sh.d > ms.depth)) errors.push('マグが棚に入らない');
    if (sh.kind === 'cushion' && sofa && (sh.w > (sofa.y1 - sofa.y0 - sofa.arm * 2) / sofa.seats || sofa.seatZ + sh.h > sofa.backH || sofa.back + sh.d > sofa.depth))
      errors.push('クッションがソファの席に入らない');
    if (sh.kind === 'plant' && ws && (sh.w > (sill.x1 - sill.x0) / ws.spots || sh.d > ws.depth || sill.z + sh.h > room.window.z1)) errors.push(`植木鉢（${id}）が窓辺に入らない`);
    if (sh.kind === 'cloth' && cs) {
      const cc = shelfCell(cs);
      if (sh.w > cc.w || sh.h > cc.h || sh.d / 2 > CLOTH_FRONT || sh.d / 2 > cs.depth - cs.back - CLOTH_FRONT) errors.push(`服（${id}）が服の棚のマスに入らない`);
    }
  }

  // 部屋からはみ出していないか、壁ぞいの物がぶつかっていないか
  const inRoom = (x: number, y: number) => x > 0 && x < size.w && y > 0 && y < size.d;
  if (bs && !(bs.y0 > 0 && bs.y1 < size.d && bs.depth < size.w && bs.height <= size.h)) errors.push('本棚が部屋からはみ出している');
  if (ts && !(ts.x0 > 0 && ts.x1 < size.w && ts.depth < size.d && ts.height <= size.h)) errors.push('おもちゃ棚が部屋からはみ出している');
  if (ms && !(ms.x0 > 0 && ms.x1 < size.w && ms.depth < size.d && ms.z + ms.board * 2 + ms.gap <= size.h)) errors.push('マグの棚が部屋からはみ出している');
  if (sofa && !(sofa.y0 > 0 && sofa.y1 < size.d && sofa.depth < size.w)) errors.push('ソファが部屋からはみ出している');
  if (cs && !(cs.x0 > 0 && cs.x1 < size.w && cs.depth < size.d && cs.height <= size.h)) errors.push('服の棚が部屋からはみ出している');
  const wn = room.window;
  if (!(wn.x0 > 0 && wn.x1 < size.w && wn.x0 < wn.x1 && wn.z0 > 0 && wn.z0 < wn.z1 && wn.z1 <= size.h)) errors.push('窓が壁からはみ出している');
  if (ws && !(sill.x0 > 0 && sill.x1 < size.w && ws.depth < size.d)) errors.push('窓辺が部屋からはみ出している');
  if (bs && sofa && overlap(bs.y0, bs.y1, sofa.y0, sofa.y1)) errors.push('本棚とソファが重なっている');
  // 右の壁：窓は窓辺の板もふくめて見る。服の棚は床に置くので、床に置いたおもちゃ棚とだけぶつかる
  const sillX: [number, number] = ws ? [sill.x0, sill.x1] : [wn.x0, wn.x1];
  if (ts && (overlap(ts.x0, ts.x1, sillX[0], sillX[1]) || (ms && overlap(ts.x0, ts.x1, ms.x0, ms.x1)))) errors.push('右の壁の、おもちゃ棚・窓（窓辺）・マグの棚が重なっている');
  if (ms && (overlap(sillX[0], sillX[1], ms.x0, ms.x1) || overlap(wn.x0, wn.x1, ms.x0, ms.x1))) errors.push('右の壁の、おもちゃ棚・窓（窓辺）・マグの棚が重なっている');
  if (ts && cs && overlap(ts.x0, ts.x1, cs.x0, cs.x1)) errors.push('おもちゃ棚と服の棚が重なっている');
  // 服の棚の上に乗った猫が、マグの棚（背板の下の端は ms.z − 0.15）や窓辺の板にぶつからない
  if (cs && ms && overlap(cs.x0, cs.x1, ms.x0, ms.x1) && cs.height + CAT_H > ms.z - 0.15) errors.push('服の棚に乗った猫がマグの棚にぶつかる');
  if (cs && ws && overlap(cs.x0, cs.x1, sill.x0, sill.x1) && cs.height + CAT_H > sill.z - ws.board) errors.push('服の棚に乗った猫が窓辺にぶつかる');
  if (cs && overlap(cs.x0, cs.x1, bin.x - bin.r, bin.x + bin.r) && cs.depth > bin.y - bin.r) errors.push('服の棚とゴミ箱が重なっている');
  if (!inRoom(bin.x - bin.r, bin.y - bin.r) || !inRoom(bin.x + bin.r, bin.y + bin.r)) errors.push('ゴミ箱が部屋からはみ出している');
  if (!inRoom(room.catRest.x, room.catRest.y)) errors.push('猫の休む場所が部屋の外');

  for (const k of KINDS) if (room.start[k] > count[k]) errors.push(`最初に床に出す数（${k}）が、物の数より多い`);
  if (!(room.start.trash >= 0)) errors.push('最初のゴミの数がおかしい');
  return errors;
}

/** 部屋のファイル（data/rooms/*.json）に、共通の物の形（data/shapes.json）をつけて読み込む。問題があれば止める */
export function loadRoom(raw: unknown, file: string): RoomDef {
  const { _comment, ...shapes } = shapesRaw as Record<string, unknown>;
  void _comment;
  const room = { ...(raw as object), shapes } as unknown as RoomDef;
  const errors = checkRoom(room);
  if (errors.length) throw new Error(`${file} に問題があります：\n${errors.join('\n')}`);
  return room;
}

/** 家の部屋。部屋ボタンはこの順に並ぶ。いちばん最初の部屋（リビング）から始まる */
export const ROOMS: readonly RoomDef[] = [
  loadRoom(livingRaw, 'data/rooms/living.json'),
  loadRoom(kidsRaw, 'data/rooms/kids.json'),
  loadRoom(studyRaw, 'data/rooms/study.json'),
];

/** リビング（テストでよく使う） */
export const LIVING = ROOMS[0] as RoomDef;
