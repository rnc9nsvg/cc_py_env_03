import shapesRaw from '../../data/shapes.json';
import bedroomRaw from '../../data/rooms/bedroom.json';
import gardenRaw from '../../data/rooms/garden.json';
import kidsRaw from '../../data/rooms/kids.json';
import kitchenRaw from '../../data/rooms/kitchen.json';
import livingRaw from '../../data/rooms/living.json';
import studyRaw from '../../data/rooms/study.json';
import { CONFIG } from '../config';
import type { BedDef, BinDef, ClosetDef, ItemDef, Kind, PlantStandDef, RoomDef, ShapeDef, ShapeId, Spot, Stack, ToyShelfDef } from '../types';

/** 段の中で、本と本のあいだにあける、ごく小さいすき間（描いたときに背が見分けられるように） */
export const BOOK_GAP = 0.015;

export const KINDS: readonly Kind[] = [
  'book',
  'toy',
  'mug',
  'cushion',
  'plant',
  'cloth',
  'bigPot',
  'smallPot',
  'plate',
  'bowl',
  'pan',
  'fruit',
  'spice',
  'pillow',
  'plush',
  'garment',
  'clock',
  'bag',
];
const SHAPES: readonly ShapeId[] = [
  'book',
  'ball',
  'block',
  'car',
  'mug',
  'cushion',
  'plant',
  'shirt',
  'socks',
  'bigPot',
  'smallPot',
  'plate',
  'bowl',
  'pot',
  'pan',
  'apple',
  'orange',
  'banana',
  'bottle',
  'pillow',
  'bear',
  'rabbit',
  'dress',
  'blouse',
  'jacket',
  'clock',
  'bag',
  'hat',
];

/** 猫の高さ（絵は src/view/render.ts の catSvg。大きさは CONFIG.cat.size） */
export const CAT_H = 1.1 * CONFIG.cat.size;

/** 種類ごとの名前（画面に出す） */
export const KIND_NAME: Record<Kind, string> = {
  book: '本',
  toy: 'おもちゃ',
  mug: 'マグ',
  cushion: 'クッション',
  plant: '植木鉢',
  cloth: '服',
  bigPot: '大きい鉢',
  smallPot: '小さい鉢',
  plate: 'お皿',
  bowl: 'お椀',
  pan: '鍋・フライパン',
  fruit: '果物',
  spice: '調味料',
  pillow: '枕',
  plush: 'ぬいぐるみ',
  garment: '洋服',
  clock: '時計',
  bag: 'かばん・帽子',
};

/** その部屋での種類の名前。ひな壇がある部屋（庭）では、植木鉢は大きい鉢・小さい鉢と区別して「中くらいの鉢」 */
export function kindName(room: RoomDef, k: Kind): string {
  return k === 'plant' && room.plantStand ? '中くらいの鉢' : KIND_NAME[k];
}

/** ゴミ箱の名前（庭は落ち葉の袋） */
export function binName(bin: BinDef): string {
  return bin.bag ? '落ち葉の袋' : 'ゴミ箱';
}

/** 形ごとの名前（画面に出す。「猫が子ども部屋のボールを持ってきた」など） */
export const SHAPE_NAME: Record<ShapeId, string> = {
  book: '本',
  ball: 'ボール',
  block: '積み木',
  car: 'ミニカー',
  mug: 'マグ',
  cushion: 'クッション',
  plant: '植木鉢',
  shirt: 'Tシャツ',
  socks: 'くつした',
  bigPot: '大きい鉢',
  smallPot: '小さい鉢',
  plate: 'お皿',
  bowl: 'お椀',
  pot: '鍋',
  pan: 'フライパン',
  apple: 'りんご',
  orange: 'みかん',
  banana: 'バナナ',
  bottle: '調味料のびん',
  pillow: '枕',
  bear: 'くまのぬいぐるみ',
  rabbit: 'うさぎのぬいぐるみ',
  dress: 'ワンピース',
  blouse: 'シャツ',
  jacket: 'ジャケット',
  clock: '時計',
  bag: 'かばん',
  hat: '帽子',
};

/**
 * よその部屋の物（猫がほかの部屋から持ってきた物）の id。持ち主の部屋の id と、その部屋での物の id を「/」でつなぐ（例：kids/ball1）。
 * 置いてある部屋の床にだけある。家具にはしまえない（持ち主の部屋のボタンへ持っていくと、持ち主の部屋に戻る）
 */
export function guestId(owner: string, id: string): string {
  return `${owner}/${id}`;
}

/** よその部屋の物の id なら、持ち主の部屋の id と、その部屋での物の id。ふつうの物・ゴミなら null */
export function parseGuest(id: string): { owner: string; id: string } | null {
  const i = id.indexOf('/');
  return i > 0 ? { owner: id.slice(0, i), id: id.slice(i + 1) } : null;
}

/** よその部屋の物の、持ち主の部屋（家にない部屋なら undefined） */
export function guestOwner(id: string): RoomDef | undefined {
  const g = parseGuest(id);
  return g ? ROOMS.find((r) => r.id === g.owner) : undefined;
}

const itemMaps = new WeakMap<RoomDef, Map<string, ItemDef>>();
/** 物の形と色。よその部屋の物（kids/ball1 など）は、持ち主の部屋の物を引く */
export function itemOf(room: RoomDef, id: string): ItemDef | undefined {
  const g = parseGuest(id);
  if (g) {
    const owner = g.owner === room.id ? undefined : guestOwner(id);
    return owner ? itemOf(owner, g.id) : undefined;
  }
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

/** ひな壇の、前の段（中くらいの鉢）と奥の段（小さい鉢）の置き場の奥行きの位置（段の奥行きの真ん中） */
export function standRows(p: PlantStandDef): { lowY: number; topY: number } {
  return { lowY: (p.split + p.depth) / 2, topY: p.split / 2 };
}

/** 窓辺の板の x の範囲と、上の面の高さ（窓辺がない部屋は、窓の幅） */
export function sillRange(room: RoomDef): { x0: number; x1: number; z: number } {
  const wn = room.window;
  const o = room.windowsill?.over ?? 0;
  return { x0: wn.x0 - o, x1: wn.x1 + o, z: wn.z0 };
}

const spotCache = new WeakMap<RoomDef, Spot[]>();
/**
 * 決まった置き場をすべて出す（おもちゃ棚のマス → マグの棚 → ソファの席 → 窓辺 → 服の棚のマス → レンガの台 → ひな壇の前の段 → 奥の段 →
 * コンロの口 → 果物かご → 調味料ラック → ナイトテーブルの時計 → ベッドの枕 → ぬいぐるみ → フックの順）
 */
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
        furniture: 'toyShelf',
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
    spots.push({ id: `mug${i + 1}`, kind: 'mug', furniture: 'mugShelf', face: 'y', x: u0 + mw / 2, y: m.depth / 2, z: z0, plane: m.depth / 2, u0, u1: u0 + mw, z0, z1: z0 + m.gap });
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
      furniture: 'sofa',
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
    spots.push({ id: `sill${i + 1}`, kind: 'plant', furniture: 'windowsill', face: 'y', x: u0 + pw / 2, y: ws.depth / 2, z: sill.z, plane: ws.depth / 2, u0, u1: u0 + pw, z0: sill.z, z1: sill.z + plantH });
  }

  const k = room.clothShelf;
  const cc = k ? shelfCell(k) : { w: 0, h: 0 };
  const cy = k ? clothSpotY(k) : 0;
  for (let r = 0; k && r < k.rows; r++) {
    for (let c = 0; c < k.cols; c++) {
      const u0 = k.x0 + k.side + c * (cc.w + k.side);
      const z0 = k.board + r * (cc.h + k.board);
      spots.push({ id: `cloth${r * k.cols + c + 1}`, kind: 'cloth', furniture: 'clothShelf', face: 'y', x: u0 + cc.w / 2, y: cy, z: z0, plane: cy, u0, u1: u0 + cc.w, z0, z1: z0 + cc.h });
    }
  }

  // 庭：レンガの台（大きい鉢）。席と同じく、台の少し下で離しても入るように
  const bs = room.brickStand;
  const bw = bs ? (bs.y1 - bs.y0) / bs.spots : 0;
  const bigH = room.shapes.bigPot.h;
  for (let i = 0; bs && i < bs.spots; i++) {
    const u0 = bs.y0 + i * bw;
    const x = bs.depth / 2;
    spots.push({ id: `brick${i + 1}`, kind: 'bigPot', furniture: 'brickStand', face: 'x', x, y: u0 + bw / 2, z: bs.height, plane: x, u0, u1: u0 + bw, z0: bs.height - 0.3, z1: bs.height + bigH });
  }

  // 庭：ひな壇。前の低い段に中くらいの鉢、奥の高い段に小さい鉢
  const ps = room.plantStand;
  if (ps) {
    const { lowY, topY } = standRows(ps);
    const midH = room.shapes.plant.h;
    const lw = (ps.x1 - ps.x0) / ps.lowSpots;
    for (let i = 0; i < ps.lowSpots; i++) {
      const u0 = ps.x0 + i * lw;
      spots.push({ id: `stand${i + 1}`, kind: 'plant', furniture: 'plantStand', face: 'y', x: u0 + lw / 2, y: lowY, z: ps.lowZ, plane: lowY, u0, u1: u0 + lw, z0: ps.lowZ - 0.2, z1: ps.lowZ + midH });
    }
    const tw = (ps.x1 - ps.x0) / ps.topSpots;
    const smallH = room.shapes.smallPot.h;
    for (let i = 0; i < ps.topSpots; i++) {
      const u0 = ps.x0 + i * tw;
      spots.push({ id: `standTop${i + 1}`, kind: 'smallPot', furniture: 'plantStand', face: 'y', x: u0 + tw / 2, y: topY, z: ps.topZ, plane: topY, u0, u1: u0 + tw, z0: ps.topZ, z1: ps.topZ + smallH });
    }
  }

  // キッチン：カウンターの上のコンロの口（鍋・フライパン）と、果物かご
  const co = room.counter;
  if (co) {
    const y = co.depth / 2;
    const st = co.stove;
    const bw = (st.x1 - st.x0) / st.burners;
    const z = co.height + BURNER_H;
    const panH = kindHeight(room, 'pan');
    for (let i = 0; i < st.burners; i++) {
      const u0 = st.x0 + i * bw;
      spots.push({ id: `burner${i + 1}`, kind: 'pan', furniture: 'stove', face: 'y', x: u0 + bw / 2, y, z, plane: y, u0, u1: u0 + bw, z0: co.height - 0.25, z1: z + panH });
    }
    const bk = co.basket;
    const kw = (bk.x1 - bk.x0) / bk.spots;
    const kz = co.height + BASKET_FLOOR;
    const fruitH = kindHeight(room, 'fruit');
    for (let i = 0; i < bk.spots; i++) {
      const u0 = bk.x0 + i * kw;
      spots.push({ id: `basket${i + 1}`, kind: 'fruit', furniture: 'fruitBasket', face: 'y', x: u0 + kw / 2, y, z: kz, plane: y, u0, u1: u0 + kw, z0: co.height - 0.25, z1: kz + Math.max(fruitH, bk.h) });
    }
  }
  // キッチン：調味料ラック（下の段から、左から）
  const sr = room.spiceRack;
  const rw = sr ? (sr.x1 - sr.x0) / sr.spots : 0;
  for (let r = 0; sr && r < sr.rows; r++) {
    const z0 = sr.z + sr.board + r * (sr.board + sr.gap);
    for (let i = 0; i < sr.spots; i++) {
      const u0 = sr.x0 + i * rw;
      spots.push({ id: `spice${r * sr.spots + i + 1}`, kind: 'spice', furniture: 'spiceRack', face: 'y', x: u0 + rw / 2, y: sr.depth / 2, z: z0, plane: sr.depth / 2, u0, u1: u0 + rw, z0, z1: z0 + sr.gap });
    }
  }
  // 寝室：ナイトテーブル（本棚）の天板の目覚まし時計
  const ns = room.bookshelf;
  const nc = ns?.clockSpots ?? 0;
  const cw = ns ? (ns.y1 - ns.y0) / Math.max(1, nc) : 0;
  const clockH = kindHeight(room, 'clock');
  for (let i = 0; ns && i < nc; i++) {
    const u0 = ns.y0 + i * cw;
    const x = ns.depth / 2;
    spots.push({ id: `clock${i + 1}`, kind: 'clock', furniture: 'bookshelf', face: 'x', x, y: u0 + cw / 2, z: ns.height, plane: x, u0, u1: u0 + cw, z0: ns.height - 0.2, z1: ns.height + clockH + 0.1 });
  }
  // 寝室：ベッドの頭のほうの枕と、布団の上の足のほうのぬいぐるみ（席と同じく、少し下で離しても入るように）
  const bd = room.bed;
  if (bd) {
    const [a, b] = bedRange(bd);
    const pw = (b - a) / bd.pillows;
    const px = (bd.head + bd.duvetX0) / 2;
    const pillowH = kindHeight(room, 'pillow');
    for (let i = 0; i < bd.pillows; i++) {
      const u0 = a + i * pw;
      spots.push({ id: `pillow${i + 1}`, kind: 'pillow', furniture: 'bed', face: 'x', x: px, y: u0 + pw / 2, z: bd.mattressZ, plane: px, u0, u1: u0 + pw, z0: bd.mattressZ - 0.45, z1: bd.mattressZ + pillowH + 0.4 });
    }
    const qw = (b - a) / bd.plush;
    const qx = bd.length - PLUSH_IN;
    const qz = bd.mattressZ + DUVET_H;
    const plushH = kindHeight(room, 'plush');
    for (let i = 0; i < bd.plush; i++) {
      const u0 = a + i * qw;
      spots.push({ id: `plush${i + 1}`, kind: 'plush', furniture: 'bed', face: 'x', x: qx, y: u0 + qw / 2, z: qz, plane: qx, u0, u1: u0 + qw, z0: qz - 0.45, z1: qz + plushH + 0.3 });
    }
  }
  // 寝室：壁のフック（かばん・帽子をつるす。z は物の上の端）
  const hk = room.hooks;
  const hw = hk ? (hk.y1 - hk.y0) / hk.spots : 0;
  const bagH = kindHeight(room, 'bag');
  for (let i = 0; hk && i < hk.spots; i++) {
    const u0 = hk.y0 + i * hw;
    spots.push({ id: `hook${i + 1}`, kind: 'bag', furniture: 'hooks', face: 'x', x: HOOK_OUT, y: u0 + hw / 2, z: hk.z, plane: HOOK_OUT, u0, u1: u0 + hw, z0: hk.z - bagH - 0.15, z1: hk.z + 0.2, hang: true });
  }
  spotCache.set(room, spots);
  return spots;
}

export function spotOf(room: RoomDef, id: string): Spot | undefined {
  return spotsOf(room).find((sp) => sp.id === id);
}

/** 布団（整えてあるとき）の厚み。ぬいぐるみは布団の上に置く */
export const DUVET_H = 0.12;
/** ぬいぐるみを置く位置（ベッドの足の端から、ぬいぐるみの真ん中まで） */
const PLUSH_IN = 0.55;
/** フックにつるした物の真ん中の、壁からの距離 */
export const HOOK_OUT = 0.36;

/** ベッドの、枕・ぬいぐるみを並べる y の範囲 [奥, 手前]（ベッドのふちから少し内側） */
export function bedRange(b: BedDef): [number, number] {
  return [b.y0 + 0.1, b.y1 - 0.1];
}

/** クローゼットの棒の、洋服1着ぶんの幅と、洋服をかける x の範囲 [奥, 手前] */
export function railRange(c: ClosetDef): { a: number; b: number; pitch: number } {
  const a = c.x0 + c.side;
  const b = c.x1 - c.side;
  return { a, b, pitch: (b - a) / c.slots };
}

/** コンロの五徳（鍋をのせる台）の高さ。鍋・フライパンは天板からこれだけ上に置く */
export const BURNER_H = 0.05;
/** 果物かごの底の厚み。果物は天板からこれだけ上に置く */
export const BASKET_FLOOR = 0.04;
/** 食器棚の重ねる所を、段の前の端からこれだけ奥に引っ込める */
const STACK_INSET = 0.08;

/** その種類の物のうち、いちばん背の高い物の高さ（部屋にない種類は 0） */
function kindHeight(room: RoomDef, k: Kind): number {
  return Math.max(0, ...room.items.filter((it) => room.shapes[it.shape]?.kind === k).map((it) => room.shapes[it.shape].h));
}

/** その種類の物のうち、いちばん奥行き（横幅）の大きい物の大きさ */
function kindWidth(room: RoomDef, k: Kind): number {
  return Math.max(0, ...room.items.filter((it) => room.shapes[it.shape]?.kind === k).map((it) => Math.max(room.shapes[it.shape].w, room.shapes[it.shape].d)));
}

/** 食器棚の段の中で、重ねる所を並べる y の範囲 [奥, 手前] */
export function cupboardRange(room: RoomDef): [number, number] {
  const c = room.cupboard;
  return c ? [c.y0 + c.side, c.y1 - c.side] : [0, 0];
}

const stackCache = new WeakMap<RoomDef, Stack[]>();
/** 重ねる所（食器棚）をすべて出す（下の段から、段の中は奥から）。id は stack1, stack2, … */
export function stacksOf(room: RoomDef): Stack[] {
  const cached = stackCache.get(room);
  if (cached) return cached;
  const out: Stack[] = [];
  const c = room.cupboard;
  const [a, b] = cupboardRange(room);
  for (const lv of c?.levels ?? []) {
    if (!c) break;
    const w = (b - a) / lv.stacks;
    const x = c.depth - STACK_INSET - kindWidth(room, lv.kind) / 2;
    for (let i = 0; i < lv.stacks; i++) {
      const u0 = a + i * w;
      out.push({
        id: `stack${out.length + 1}`,
        kind: lv.kind as Spot['kind'],
        furniture: 'cupboard',
        face: 'x',
        x,
        y: u0 + w / 2,
        z: lv.z,
        plane: x,
        u0,
        u1: u0 + w,
        z0: lv.z,
        z1: lv.z + lv.h,
        cap: lv.cap,
      });
    }
  }
  stackCache.set(room, out);
  return out;
}

export function stackOf(room: RoomDef, id: string): Stack | undefined {
  return stacksOf(room).find((st) => st.id === id);
}

/** 床の上で家具が占めている所。物はここに置けないので、push の向き（家具の前）へずらす */
export interface Footprint {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  push: 'x' | 'y';
}

/**
 * ベッドの足の端からこの長さの所で、ベッドの幅の奥半分に置いた物は、ベッドの足の前へ出す。
 * それ以外（頭のほう、手前半分）は、ベッドの横（手前）へ出す。ベッドの横にかすった物が、足の前まで飛ばないように
 */
const BED_FOOT = 1.2;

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
  // 庭：レンガの台。奥の角（木の幹がある）も、台の前に出す
  const bs = room.brickStand;
  const tree = room.outdoor?.tree;
  if (bs) fs.push({ x0: 0, y0: 0, x1: Math.max(bs.depth, tree ? tree.x + tree.r : 0), y1: bs.y1, push: 'x' });
  else if (tree) fs.push({ x0: 0, y0: 0, x1: tree.x + tree.r, y1: tree.y + tree.r, push: 'x' });
  const ps = room.plantStand;
  if (ps) fs.push({ x0: ps.x0, y0: 0, x1: ps.x1, y1: ps.depth, push: 'y' });
  // キッチン：食器棚（本棚と同じく、奥の角も食器棚の前に出す）とカウンター
  const cb = room.cupboard;
  if (cb) fs.push({ x0: 0, y0: 0, x1: cb.depth, y1: cb.y1, push: 'x' });
  const co = room.counter;
  if (co) fs.push({ x0: co.x0, y0: 0, x1: co.x1, y1: co.depth, push: 'y' });
  // 寝室：クローゼットと、ベッド（ベッドの後ろの床は、ベッドに隠れるので、ベッドの横に出す）
  const cl = room.closet;
  if (cl) fs.push({ x0: cl.x0, y0: 0, x1: cl.x1, y1: cl.depth, push: 'y' });
  // ベッドの足のほう（BED_FOOT）の奥半分は足の前へ、それ以外はベッドの横へ出す（足のほうを先に）
  const bd = room.bed;
  if (bd) {
    const fx = Math.max(0, bd.length - BED_FOOT);
    fs.push({ x0: fx, y0: 0, x1: bd.length, y1: (bd.y0 + bd.y1) / 2, push: 'x' }, { x0: 0, y0: 0, x1: bd.length, y1: bd.y1, push: 'y' });
  }
  footCache.set(room, fs);
  return fs;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;

/** 部屋の定義がおかしくないか調べる。問題があれば文章のリストを返す（空なら OK） */
export function checkRoom(room: RoomDef): string[] {
  const errors: string[] = [];
  const { size, bookshelf: bs, toyShelf: ts, mugShelf: ms, sofa, windowsill: ws, clothShelf: cs, brickStand: br, plantStand: ps, outdoor, bin } = room;
  const { cupboard: cb, counter: co, spiceRack: sr, bed, closet: cl, hooks: hk } = room;

  if (!room.id || !/^[a-z0-9-]+$/.test(room.id)) errors.push('部屋の id は英小文字・数字・- だけにする');
  if (!room.name) errors.push('部屋の名前（name）がない');
  if (!(Number.isInteger(room.seedNo) && room.seedNo >= 0)) errors.push('シードをずらす番号（seedNo）は0以上の整数にする');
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
    if (sh.nest !== undefined && !(sh.nest > 0 && sh.nest <= sh.h)) errors.push(`形 ${id} の重ねる高さ（nest）は0より大きく、高さ以下にする`);
  }
  if (errors.length) return errors;

  const ids = new Set<string>();
  const count = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Kind, number>;
  for (const it of room.items) {
    if (ids.has(it.id)) errors.push(`物の id が重複している：${it.id}`);
    ids.add(it.id);
    const sh = room.shapes[it.shape];
    if (!sh) errors.push(`${it.id} の形 ${it.shape} が shapes にない`);
    else count[sh.kind]++;
    if (!/^#[0-9a-f]{6}$/i.test(it.color)) errors.push(`${it.id} の色が #rrggbb になっていない`);
    if (/^(trash|bird|wind)/.test(it.id)) errors.push(`${it.id}：trash・bird・wind で始まる id はゴミ用`);
    if (it.id.includes('/')) errors.push(`${it.id}：物の id に「/」は使わない（よその部屋の物の印）`);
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
  if (count.plant > kindSpots('plant')) errors.push(ws || ps ? `植木鉢が${ws ? '窓辺' : 'ひな壇'}に入りきらない` : '植木鉢があるのに窓辺がない');
  lack('cloth', cs, '服', '服の棚');
  lack('bigPot', br, '大きい鉢', 'レンガの台');
  lack('smallPot', ps, '小さい鉢', 'ひな壇');
  lack('pan', co, '鍋・フライパン', 'コンロ');
  lack('fruit', co, '果物', '果物かご');
  lack('spice', sr, '調味料のびん', '調味料ラック');
  lack('pillow', bed, '枕', 'ベッド');
  lack('plush', bed, 'ぬいぐるみ', 'ベッド');
  lack('clock', bs?.clockSpots, '時計', 'ナイトテーブル');
  lack('bag', hk, 'かばん・帽子', 'フック');
  if (count.garment > (cl?.slots ?? 0)) errors.push(cl ? '洋服がクローゼットに入りきらない' : '洋服があるのにクローゼットがない');
  // 重ねる物（お皿・お椀）：食器棚の、その種類の重ねる所に入りきるか
  const stackKinds = new Set((cb?.levels ?? []).map((lv) => lv.kind));
  for (const k of KINDS) {
    const capSum = stacksOf(room)
      .filter((st) => st.kind === k)
      .reduce((a, st) => a + st.cap, 0);
    if (stackKinds.has(k) ? count[k] > capSum : (k === 'plate' || k === 'bowl') && count[k] > 0) errors.push(cb ? `${KIND_NAME[k]}が食器棚に入りきらない` : `${KIND_NAME[k]}があるのに食器棚がない`);
  }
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
    if (sh.kind === 'bigPot' && br && (sh.w > (br.y1 - br.y0) / br.spots || sh.d > br.depth)) errors.push(`大きい鉢（${id}）がレンガの台に入らない`);
    if (sh.kind === 'plant' && ps && (sh.w > (ps.x1 - ps.x0) / ps.lowSpots || sh.d > ps.depth - ps.split)) errors.push(`植木鉢（${id}）がひな壇の前の段に入らない`);
    if (sh.kind === 'smallPot' && ps && (sh.w > (ps.x1 - ps.x0) / ps.topSpots || sh.d > ps.split)) errors.push(`小さい鉢（${id}）がひな壇の奥の段に入らない`);
    if (sh.kind === 'pan' && co && (sh.w > (co.stove.x1 - co.stove.x0) / co.stove.burners || sh.d > co.depth)) errors.push(`鍋・フライパン（${id}）がコンロの口に入らない`);
    if (sh.kind === 'fruit' && co && (sh.w > (co.basket.x1 - co.basket.x0) / co.basket.spots || sh.d > co.basket.depth)) errors.push(`果物（${id}）が果物かごに入らない`);
    if (sh.kind === 'spice' && sr && (sh.w > (sr.x1 - sr.x0) / sr.spots || sh.h > sr.gap || sh.d > sr.depth)) errors.push(`調味料のびん（${id}）が調味料ラックに入らない`);
    if (bed) {
      const [a, b] = bedRange(bed);
      if (sh.kind === 'pillow' && (sh.w > (b - a) / bed.pillows || sh.d > bed.duvetX0 - bed.head)) errors.push(`枕（${id}）がベッドの頭のほうに入らない`);
      if (sh.kind === 'plush' && (sh.w > (b - a) / bed.plush || sh.d / 2 > PLUSH_IN || bed.length - PLUSH_IN - sh.d / 2 < bed.duvetX0)) errors.push(`ぬいぐるみ（${id}）がベッドの足のほうに入らない`);
    }
    if (sh.kind === 'garment' && cl && (sh.w > railRange(cl).pitch || sh.d > cl.depth || cl.railZ - sh.h < cl.board)) errors.push(`洋服（${id}）がクローゼットに入らない`);
    if (sh.kind === 'clock' && bs?.clockSpots && (sh.w > (bs.y1 - bs.y0) / bs.clockSpots || sh.d > bs.depth)) errors.push(`時計（${id}）がナイトテーブルの天板に入らない`);
    if (sh.kind === 'bag' && hk && (sh.w > (hk.y1 - hk.y0) / hk.spots || hk.z - sh.h < 0.2 || sh.d / 2 > HOOK_OUT)) errors.push(`かばん・帽子（${id}）がフックにかからない`);
    // 食器棚：その種類の段に、cap 個重ねても入るか
    for (const [i, lv] of (cb?.levels ?? []).entries()) {
      if (lv.kind !== sh.kind || !cb) continue;
      const [a, b] = cupboardRange(room);
      if (sh.nest === undefined) errors.push(`食器棚の${i + 1}段目の物（${id}）に、重ねる高さ（nest）がない`);
      else if ((lv.cap - 1) * sh.nest + sh.h > lv.h + 1e-9) errors.push(`食器棚の${i + 1}段目に、${KIND_NAME[sh.kind]}を${lv.cap}個重ねると入らない`);
      if (Math.max(sh.w, sh.d) > (b - a) / lv.stacks || Math.max(sh.w, sh.d) > cb.depth - STACK_INSET) errors.push(`食器棚の${i + 1}段目に、${KIND_NAME[sh.kind]}（${id}）が入らない`);
    }
  }
  // 食器棚の段
  if (cb) {
    cb.levels.forEach((lv, i) => {
      const next = cb.levels[i + 1];
      const ceil = next ? next.z - cb.board : cb.height - cb.board;
      if (lv.z + lv.h > ceil + 1e-9) errors.push(`食器棚の${i + 1}段目の高さが上の棚板にぶつかる`);
      if (lv.kind === 'book' || !(lv.stacks >= 1 && lv.cap >= 1)) errors.push(`食器棚の${i + 1}段目の重ねる所がおかしい`);
    });
  }
  // ひな壇：奥の段の鉢が、前の段の植木鉢に隠れないように、奥の段は前の段の鉢の上の端より上に見える高さにする
  if (ps) {
    const { lowY, topY } = standRows(ps);
    const midH = used.has('plant') ? room.shapes.plant.h : 0;
    if (!(ps.split > 0 && ps.split < ps.depth && ps.lowZ > 0 && ps.topZ > ps.lowZ)) errors.push('ひな壇の段の形がおかしい');
    // 画面の上の高さは (x + y) / 2 − z。奥の段の鉢の底が、前の段の鉢の上の端より上（小さい）なら隠れない
    if (topY / 2 - ps.topZ > lowY / 2 - (ps.lowZ + midH) + 1e-9) errors.push('ひな壇の奥の段の鉢が、前の段の植木鉢に隠れる');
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
  // 庭：レンガの台・ひな壇・木
  if (br && !(br.y0 > 0 && br.y1 < size.d && br.depth < size.w && br.height > 0)) errors.push('レンガの台が庭からはみ出している');
  if (ps && !(ps.x0 > 0 && ps.x1 < size.w && ps.depth < size.d && ps.topZ <= size.h)) errors.push('ひな壇が庭からはみ出している');
  if (ps && (overlap(ps.x0, ps.x1, wn.x0, wn.x1) && ps.topZ + room.shapes.smallPot.h > wn.z0)) errors.push('ひな壇の鉢が窓にかかる');
  if (ps && overlap(ps.x0, ps.x1, bin.x - bin.r, bin.x + bin.r) && ps.depth > bin.y - bin.r) errors.push('ひな壇とゴミ箱が重なっている');
  if (br && ps && ps.x0 < br.depth) errors.push('レンガの台とひな壇が重なっている');
  // キッチン：食器棚・カウンター・調味料ラック
  if (cb && !(cb.y0 > 0 && cb.y1 < size.d && cb.depth < size.w && cb.height <= size.h)) errors.push('食器棚が部屋からはみ出している');
  if (cb && ((bs && overlap(cb.y0, cb.y1, bs.y0, bs.y1)) || (sofa && overlap(cb.y0, cb.y1, sofa.y0, sofa.y1)))) errors.push('食器棚と、左の壁のほかの家具が重なっている');
  if (co) {
    const { stove: st, basket: bk } = co;
    if (!(co.x0 > 0 && co.x1 < size.w && co.depth < size.d && co.height > 0 && co.height <= size.h)) errors.push('カウンターが部屋からはみ出している');
    if (!(st.x0 >= co.x0 && st.x1 <= co.x1 && st.x0 < st.x1 && bk.x0 >= co.x0 && bk.x1 <= co.x1 && bk.x0 < bk.x1 && bk.depth <= co.depth)) errors.push('コンロか果物かごが、カウンターからはみ出している');
    if (overlap(st.x0, st.x1, bk.x0, bk.x1)) errors.push('コンロと果物かごが重なっている');
    if (overlap(co.x0, co.x1, wn.x0, wn.x1) && co.height > wn.z0) errors.push('カウンターが窓にかかる');
    if ((ts && overlap(co.x0, co.x1, ts.x0, ts.x1)) || (cs && overlap(co.x0, co.x1, cs.x0, cs.x1)) || (ps && overlap(co.x0, co.x1, ps.x0, ps.x1))) errors.push('カウンターと、右の壁のほかの家具が重なっている');
    if (overlap(co.x0, co.x1, bin.x - bin.r, bin.x + bin.r) && co.depth > bin.y - bin.r) errors.push('カウンターとゴミ箱が重なっている');
    if (cb && co.x0 < cb.depth) errors.push('食器棚とカウンターが重なっている');
  }
  if (sr) {
    const top = sr.z + sr.rows * (sr.board + sr.gap) + sr.board;
    if (!(sr.x0 > 0 && sr.x1 < size.w && sr.depth < size.d && sr.z > 0 && top <= size.h)) errors.push('調味料ラックが部屋からはみ出している');
    if (overlap(sr.x0, sr.x1, wn.x0, wn.x1) && overlap(sr.z - 0.15, top, wn.z0, wn.z1)) errors.push('調味料ラックが窓にかかる');
    if (ms && overlap(sr.x0, sr.x1, ms.x0, ms.x1)) errors.push('調味料ラックとマグの棚が重なっている');
    // カウンターの上に乗った猫と、コンロの鍋が、ラック（背板の下の端は z − 0.15）にぶつからない
    if (co && overlap(co.x0, co.x1, sr.x0, sr.x1) && co.height + CAT_H > sr.z - 0.15) errors.push('カウンターに乗った猫が調味料ラックにぶつかる');
    if (co && overlap(co.stove.x0, co.stove.x1, sr.x0, sr.x1) && co.height + BURNER_H + kindHeight(room, 'pan') > sr.z - 0.15) errors.push('コンロの鍋が調味料ラックにぶつかる');
  }
  // 寝室：ベッド・クローゼット・フック
  if (bed) {
    if (!(bed.y0 > 0 && bed.y1 < size.d && bed.length < size.w && bed.headH <= size.h)) errors.push('ベッドが部屋からはみ出している');
    if (!(bed.head > 0 && bed.head < bed.duvetX0 && bed.duvetX0 < bed.length && bed.mattressZ > 0 && bed.pillows >= 1 && bed.plush >= 1)) errors.push('ベッドの形がおかしい');
    if ((bs && overlap(bed.y0, bed.y1, bs.y0, bs.y1)) || (sofa && overlap(bed.y0, bed.y1, sofa.y0, sofa.y1)) || (cb && overlap(bed.y0, bed.y1, cb.y0, cb.y1))) errors.push('ベッドと、左の壁のほかの家具が重なっている');
    if (Math.hypot(Math.max(0, bin.x - bed.length), Math.max(0, bin.y - bed.y1)) < bin.r) errors.push('ベッドとゴミ箱が重なっている');
  }
  if (cl) {
    const { pitch } = railRange(cl);
    if (!(cl.x0 > 0 && cl.x1 < size.w && cl.depth < size.d && cl.height <= size.h && cl.height + CAT_H <= size.h)) errors.push('クローゼットが部屋からはみ出している');
    if (!(pitch > 0 && cl.railZ > cl.board && cl.railZ < cl.height - cl.board)) errors.push('クローゼットの棒の形がおかしい');
    if (overlap(cl.x0, cl.x1, wn.x0, wn.x1)) errors.push('クローゼットが窓にかかる');
    if ((ts && overlap(cl.x0, cl.x1, ts.x0, ts.x1)) || (cs && overlap(cl.x0, cl.x1, cs.x0, cs.x1)) || (co && overlap(cl.x0, cl.x1, co.x0, co.x1)) || (ms && overlap(cl.x0, cl.x1, ms.x0, ms.x1))) errors.push('クローゼットと、右の壁のほかの家具が重なっている');
    if (overlap(cl.x0, cl.x1, bin.x - bin.r, bin.x + bin.r) && cl.depth > bin.y - bin.r) errors.push('クローゼットとゴミ箱が重なっている');
    if (bs && cl.x0 < bs.depth && cl.depth > bs.y0) errors.push('クローゼットとナイトテーブルが重なっている');
    if (bed && cl.x0 < bed.length && cl.depth > bed.y0) errors.push('クローゼットとベッドが重なっている');
  }
  if (hk) {
    if (!(hk.y0 > 0 && hk.y1 < size.d && hk.y0 < hk.y1 && hk.z > 0 && hk.z < size.h && hk.spots >= 1)) errors.push('フックが部屋からはみ出している');
    if ((bs && overlap(hk.y0, hk.y1, bs.y0, bs.y1)) || (bed && overlap(hk.y0, hk.y1, bed.y0, bed.y1)) || (sofa && overlap(hk.y0, hk.y1, sofa.y0, sofa.y1))) errors.push('フックと、左の壁のほかの家具が重なっている');
  }
  if (bs?.clockSpots !== undefined && !(Number.isInteger(bs.clockSpots) && bs.clockSpots >= 1)) errors.push('ナイトテーブルの時計の置き場の数がおかしい');

  if (outdoor) {
    const t = outdoor.tree;
    if (!(t.x - t.r > 0 && t.y - t.r > 0 && t.x + t.r < size.w && t.y + t.r < size.d && t.r > 0 && t.trunkH > 0 && t.crown > 0)) errors.push('木が庭からはみ出している');
    // 幹は奥の角（物を置かない所）に立てる。幹の前に置いた物が隠れないように
    if (br && !(t.y + t.r <= br.y1)) errors.push('木の幹がレンガの台の横から出ている');
    if (!(outdoor.fenceH > 0 && outdoor.fenceH <= size.h)) errors.push('塀の高さがおかしい');
  }
  if ((br || ps) && !outdoor) errors.push('レンガの台・ひな壇は庭（outdoor）だけ');

  for (const k of KINDS) if ((room.start[k] ?? 0) > count[k]) errors.push(`最初に床に出す数（${k}）が、物の数より多い`);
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

/** 家の部屋。部屋ボタンはこの順に並ぶ（家の中の部屋 → 庭）。いちばん最初の部屋（リビング）から始まる。散らかり方のシードは、並びではなく部屋の seedNo でずらす */
export const ROOMS: readonly RoomDef[] = [
  loadRoom(livingRaw, 'data/rooms/living.json'),
  loadRoom(kidsRaw, 'data/rooms/kids.json'),
  loadRoom(studyRaw, 'data/rooms/study.json'),
  loadRoom(kitchenRaw, 'data/rooms/kitchen.json'),
  loadRoom(bedroomRaw, 'data/rooms/bedroom.json'),
  loadRoom(gardenRaw, 'data/rooms/garden.json'),
];

/** リビング（テストでよく使う） */
export const LIVING = ROOMS[0] as RoomDef;
