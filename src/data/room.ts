import raw from '../../data/room.json';
import type { ItemDef, Kind, RoomDef, ShapeDef, ShapeId, Spot } from '../types';

/** 段の中で、本と本のあいだにあける、ごく小さいすき間（描いたときに背が見分けられるように） */
export const BOOK_GAP = 0.015;

const KINDS: readonly Kind[] = ['book', 'toy', 'mug', 'cushion'];
const SHAPES: readonly ShapeId[] = ['book', 'ball', 'block', 'car', 'mug', 'cushion'];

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

/** 本棚の段の中で本を置ける y の範囲 [奥, 手前] */
export function innerRange(room: RoomDef): [number, number] {
  const s = room.bookshelf;
  return [s.y0 + s.side, s.y1 - s.side];
}

/** 本棚の1段に入る本の数 */
export function levelCapacity(room: RoomDef): number {
  const [a, b] = innerRange(room);
  return Math.floor((b - a + BOOK_GAP + 1e-9) / (room.shapes.book.w + BOOK_GAP));
}

/** おもちゃを置く位置（おもちゃ棚の前の端から、おもちゃの真ん中まで） */
const TOY_FRONT = 0.34;

/** おもちゃ棚のマスの大きさ */
export function toyCell(room: RoomDef): { w: number; h: number } {
  const t = room.toyShelf;
  return { w: (t.x1 - t.x0 - t.side * (t.cols + 1)) / t.cols, h: (t.height - t.board * (t.rows + 1)) / t.rows };
}

const spotCache = new WeakMap<RoomDef, Spot[]>();
/** 決まった置き場をすべて出す（おもちゃ棚のマス → マグの棚 → ソファの席の順） */
export function spotsOf(room: RoomDef): Spot[] {
  const cached = spotCache.get(room);
  if (cached) return cached;
  const spots: Spot[] = [];

  const t = room.toyShelf;
  const cell = toyCell(room);
  for (let r = 0; r < t.rows; r++) {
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
  const mw = (m.x1 - m.x0) / m.spots;
  for (let i = 0; i < m.spots; i++) {
    const u0 = m.x0 + i * mw;
    const z0 = m.z + m.board;
    spots.push({ id: `mug${i + 1}`, kind: 'mug', face: 'y', x: u0 + mw / 2, y: m.depth / 2, z: z0, plane: m.depth / 2, u0, u1: u0 + mw, z0, z1: z0 + m.gap });
  }

  const s = room.sofa;
  const sw = (s.y1 - s.y0 - s.arm * 2) / s.seats;
  const cd = room.shapes.cushion.d;
  for (let i = 0; i < s.seats; i++) {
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

export function footprints(room: RoomDef): Footprint[] {
  const b = room.bookshelf;
  const t = room.toyShelf;
  const s = room.sofa;
  const fs: Footprint[] = [
    // 本棚。本棚とおもちゃ棚のあいだの奥の角（物が隠れてしまう）も、本棚の前に出す
    { x0: 0, y0: 0, x1: b.depth, y1: b.y1, push: 'x' },
    { x0: t.x0, y0: 0, x1: t.x1, y1: t.depth, push: 'y' },
    { x0: 0, y0: s.y0, x1: s.depth, y1: s.y1, push: 'x' },
  ];
  // 本棚とソファのあいだのすきまが、ソファの背もたれより狭いときは、そこに置いた物がソファに隠れるので、家具の前に出す
  const gap = s.y0 - b.y1;
  if (gap > 0 && gap <= s.backH) fs.push({ x0: 0, y0: b.y1, x1: Math.max(b.depth, s.depth), y1: s.y0, push: 'x' });
  return fs;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;

/** 部屋の定義がおかしくないか調べる。問題があれば文章のリストを返す（空なら OK） */
export function checkRoom(room: RoomDef): string[] {
  const errors: string[] = [];
  const { size, bookshelf: bs, toyShelf: ts, mugShelf: ms, sofa, bin } = room;

  for (const id of SHAPES) {
    const sh = room.shapes[id];
    if (!sh) {
      errors.push(`形 ${id} が shapes にない`);
      continue;
    }
    if (!KINDS.includes(sh.kind)) errors.push(`形 ${id} の kind ${sh.kind} がわからない`);
    if (!(sh.w > 0 && sh.d > 0 && sh.h > 0)) errors.push(`形 ${id} の大きさが0以下`);
  }
  if (errors.length) return errors;

  const ids = new Set<string>();
  const count: Record<Kind, number> = { book: 0, toy: 0, mug: 0, cushion: 0 };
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
  bs.levels.forEach((lv, i) => {
    const next = bs.levels[i + 1];
    const ceil = next ? next.z - bs.board : bs.height - bs.board;
    if (lv.z + lv.h > ceil + 1e-9) errors.push(`本棚の${i + 1}段目の高さが上の棚板にぶつかる`);
    if (book.h > lv.h) errors.push(`本棚の${i + 1}段目に本が入らない（本の背が高い）`);
  });
  if (book.d > bs.depth) errors.push('本の奥行きが本棚より深い');
  if (count.book > levelCapacity(room) * bs.levels.length) errors.push('本が本棚に入りきらない');

  // おもちゃ棚・マグの棚・ソファ
  const kindSpots = (k: Kind) => spotsOf(room).filter((sp) => sp.kind === k).length;
  const cell = toyCell(room);
  if (count.toy > kindSpots('toy')) errors.push('おもちゃがおもちゃ棚に入りきらない');
  if (count.mug > kindSpots('mug')) errors.push('マグがマグの棚に入りきらない');
  if (count.cushion > kindSpots('cushion')) errors.push('クッションがソファに入りきらない');
  for (const id of SHAPES) {
    const sh = room.shapes[id];
    if (sh.kind === 'toy' && (sh.w > cell.w || sh.h > cell.h || sh.d / 2 > TOY_FRONT || sh.d / 2 > ts.depth - ts.back - TOY_FRONT))
      errors.push(`おもちゃ（${id}）がマスに入らない`);
    if (sh.kind === 'mug' && (sh.w > (ms.x1 - ms.x0) / ms.spots || sh.h > ms.gap || sh.d > ms.depth)) errors.push('マグが棚に入らない');
    if (sh.kind === 'cushion' && (sh.w > (sofa.y1 - sofa.y0 - sofa.arm * 2) / sofa.seats || sofa.seatZ + sh.h > sofa.backH || sofa.back + sh.d > sofa.depth))
      errors.push('クッションがソファの席に入らない');
  }

  // 部屋からはみ出していないか、壁ぞいの物がぶつかっていないか
  const inRoom = (x: number, y: number) => x > 0 && x < size.w && y > 0 && y < size.d;
  if (!(bs.y0 > 0 && bs.y1 < size.d && bs.depth < size.w && bs.height <= size.h)) errors.push('本棚が部屋からはみ出している');
  if (!(ts.x0 > 0 && ts.x1 < size.w && ts.depth < size.d && ts.height <= size.h)) errors.push('おもちゃ棚が部屋からはみ出している');
  if (!(ms.x0 > 0 && ms.x1 < size.w && ms.depth < size.d && ms.z + ms.board * 2 + ms.gap <= size.h)) errors.push('マグの棚が部屋からはみ出している');
  if (!(sofa.y0 > 0 && sofa.y1 < size.d && sofa.depth < size.w)) errors.push('ソファが部屋からはみ出している');
  if (overlap(bs.y0, bs.y1, sofa.y0, sofa.y1)) errors.push('本棚とソファが重なっている');
  const wn = room.window;
  if (overlap(ts.x0, ts.x1, wn.x0, wn.x1) || overlap(ts.x0, ts.x1, ms.x0, ms.x1) || overlap(wn.x0, wn.x1, ms.x0, ms.x1))
    errors.push('右の壁の、おもちゃ棚・窓・マグの棚が重なっている');
  if (!inRoom(bin.x - bin.r, bin.y - bin.r) || !inRoom(bin.x + bin.r, bin.y + bin.r)) errors.push('ゴミ箱が部屋からはみ出している');
  if (!inRoom(room.catRest.x, room.catRest.y)) errors.push('猫の休む場所が部屋の外');

  for (const k of KINDS) if (room.start[k] > count[k]) errors.push(`最初に床に出す数（${k}）が、物の数より多い`);
  if (!(room.start.trash >= 0)) errors.push('最初の紙くずの数がおかしい');
  return errors;
}

function load(): RoomDef {
  const room = raw as unknown as RoomDef;
  const errors = checkRoom(room);
  if (errors.length) throw new Error(`data/room.json に問題があります：\n${errors.join('\n')}`);
  return room;
}

export const ROOM: RoomDef = load();
