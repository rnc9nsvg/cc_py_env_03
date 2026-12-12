import { CONFIG } from '../config';
import { BASKET_FLOOR, BURNER_H, CAT_H, DUVET_H, HOOK_OUT, itemOf, railRange, shapeOf, shelfCell, sillRange, spotOf, spotsOf, stacksOf } from '../data/room';
import { project } from '../iso/project';
import { sticker } from './sticker';
import type { P3 } from '../state/cat';
import { BOOK_INSET, boxAt, CAT_BODY, extentOf, floorPose, hangGarment, innerRange, insertBook, isSpread, railSlots, rowSlots, stackIds, storedPose, trashExtent, type Box } from '../state/room';
import { cellCenter } from '../state/spill';
import { leafInAir, windStrength, type WindPlan } from '../state/wind';
import type {
  BedDef,
  BookshelfDef,
  ClosetDef,
  HooksDef,
  ItemDef,
  BrickStandDef,
  CounterDef,
  CupboardDef,
  MugShelfDef,
  PlantStandDef,
  Pose,
  RoomDef,
  RoomState,
  SofaDef,
  SpiceRackDef,
  Spot,
  Stack,
  ToyShelfDef,
  TrashDef,
  WindowsillDef,
} from '../types';
import { FLOOR_THICK } from './layout';
import { box, flatCircle, floorShadow, lines, poly, polys, rectX, rectY, shade, tube, xy, type V3 } from './iso-svg';
import { ghostItem, itemSvg, trashSvg } from './items';
import type { Target } from './targets';

/** 部屋を SVG の文字列にする。状態は変えない */

/** 布団を整えたときの動き（SceneUi の anims のキー。物の id とかぶらない） */
export const BED_ANIM_KEY = 'bed:duvet';

export type Anim =
  /** 棚や鳥から床に落ちている途中（山の下の物を抜いて、上の物が落ちるときも）。from は落ちる前の置き方 */
  | { kind: 'fall'; from: Pose; start: number; dur: number }
  /** 床に置いた直後に、少し上から吸い付くように下りる */
  | { kind: 'settle'; start: number; dur: number }
  /** しまった直後に、少し上から下りて、ポンと弾む */
  | { kind: 'pop'; start: number; dur: number };

/** ゴミ箱に捨てたゴミが、吸い込まれていく途中。from は離したときにゴミが描かれていた所（SVG の座標） */
export interface Toss {
  trash: TrashDef;
  from: { X: number; Y: number };
  start: number;
  dur: number;
}

export interface SceneUi {
  now: number;
  /** ドラッグ中の物。X, Y は指（カーソル）の位置、lift は物を浮かせて描く高さ（どれも SVG の単位） */
  drag: { id: string; X: number; Y: number; lift: number; target: Target } | null;
  selected: string | null;
  /** pet は、来ている猫をなでてからの時間（ms。なでていなければ null か、なし） */
  cat: P3 & { paw: boolean; pet?: number | null };
  bird: (P3 & { right: boolean; alpha: number; peep: boolean }) | null;
  anims: ReadonlyMap<string, Anim>;
  /** 部屋がきれいになった時刻（きらっと光らせる） */
  cleanAt: number | null;
  /** ゴミ箱に吸い込まれている途中のゴミ */
  tosses: readonly Toss[];
  /** 最後にゴミがゴミ箱に入った時刻（ゴミ箱をゆらす） */
  binBump: number | null;
  /** 吹いている風（庭）。木をゆらして、舞っている落ち葉を描く */
  wind?: WindPlan | null;
  /** 休んでいる猫が、へそ天でくつろぐ（部屋がきれいで、猫も鳥も（庭は風も）来ていないとき） */
  relax: boolean;
  /** 持ち主の部屋に戻っていく途中の、よその部屋の物（部屋ボタンへ吸い込まれていく） */
  homing?: readonly Homing[];
  /** こぼれたばかりの水たまり（id → 広がりはじめる時刻。物が床に着いてから広がる） */
  spillGrow?: ReadonlyMap<string, number>;
  /** 拭き終わった水たまりが光る（X, Y は水たまりの真ん中。SVG の座標） */
  shines?: readonly Shine[];
}

/** 拭き終わった水たまりの所で、ピカッと光る */
export interface Shine {
  X: number;
  Y: number;
  start: number;
}

/** 持ち主の部屋に戻っていく、よその部屋の物。from は離したときに物が描かれていた所、to は持ち主の部屋のボタン（どちらも SVG の座標） */
export interface Homing {
  item: ItemDef;
  from: { X: number; Y: number };
  to: { X: number; Y: number };
  start: number;
  dur: number;
}

const C = {
  floor: '#ead9bd',
  plank: '#dcc6a3',
  wallL: '#efe0c8',
  wallR: '#f6ead6',
  base: '#c9b08c',
  edge1: '#b89a74',
  edge2: '#a3865f',
  wood: '#8a6a4f',
  woodBack: '#6e523b',
  toy: '#d9826f',
  toyBack: '#b9634f',
  sofa: '#7d8fb3',
  sofaBack: '#6a7ba0',
  cloth: '#ece3d3',
  clothBack: '#d3c4ab',
  bin: '#8a939d',
  cat: '#f0a95c',
  catDark: '#e39b4c',
  bird: '#5b9bd5',
  ink: '#3d342c',
  // 庭
  grass: '#a3c76d',
  grassDark: '#93b960',
  soil: '#8a6a48',
  soilDark: '#74583a',
  fence: '#c09468',
  fenceDark: '#9c7550',
  house: '#eee3d0',
  houseLine: '#d9ccb6',
  footing: '#b9b1a5',
  brick: '#b85c42',
  brickTop: '#c9735a',
  step: '#b8885a',
  stepTop: '#caa073',
  trunk: '#7a5638',
  bag: '#5f8f4e',
  // キッチン
  tile: '#efe6d4',
  tile2: '#e3d6bd',
  backsplash: '#f4f1ea',
  grout: '#d6cdbb',
  cupboard: '#c49a6c',
  cupboardBack: '#a27a50',
  cabinet: '#ece4d6',
  worktop: '#a9b1b5',
  stove: '#2f3236',
  wicker: '#c99a5b',
  rack: '#a8794f',
  // 寝室
  nightstand: '#b98a5e',
  bedFrame: '#9a6e4a',
  sheet: '#f7f3ea',
  duvet: '#8fb3d9',
  duvetIn: '#f4f1ea',
  closet: '#d9c3a0',
  closetBack: '#bfa57f',
  rail: '#9aa1a8',
  hookBoard: '#a87c52',
};

function settleLift(a: Anim | undefined, now: number): number {
  if (!a || a.kind !== 'settle') return 0;
  const u = Math.min(1, (now - a.start) / a.dur);
  return CONFIG.feel.settleLift * (1 - u) * (1 - u);
}

/**
 * しまった直後の動き。少し上から下りてきて（はじめの 35%）、小さく1回弾む。弾むときに少しふくらんで戻る。
 * lift は z に足す高さ、scale は底の真ん中を中心にした大きさの倍率
 */
export function popMotion(a: Anim | undefined, now: number): { lift: number; scale: number } {
  if (!a || a.kind !== 'pop') return { lift: 0, scale: 1 };
  const F = CONFIG.feel;
  const u = Math.min(1, Math.max(0, (now - a.start) / a.dur));
  const land = 0.35;
  if (u < land) {
    const v = u / land;
    return { lift: F.settleLift * (1 - v * v), scale: 1 };
  }
  const v = (u - land) / (1 - land);
  const hop = v < 0.6 ? Math.sin((Math.PI * v) / 0.6) : 0;
  const swell = v < 0.7 ? Math.sin((Math.PI * v) / 0.7) : 0;
  return { lift: F.popBounce * hop, scale: 1 + (F.popScale - 1) * swell };
}

function staticRoom(room: RoomDef): string {
  const { w, d, h } = room.size;
  let s = '';
  s += poly([[w, 0, 0], [w, d, 0], [w, d, -FLOOR_THICK], [w, 0, -FLOOR_THICK]], C.edge1);
  s += poly([[0, d, 0], [w, d, 0], [w, d, -FLOOR_THICK], [0, d, -FLOOR_THICK]], C.edge2);
  if (room.counter) s += kitchenFloor(room);
  else {
    s += poly([[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]], C.floor);
    for (let i = 1; i < w; i++) {
      const [x1, y1] = xy(i, 0, 0);
      const [x2, y2] = xy(i, d, 0);
      s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.plank}" stroke-width="1.5"/>`;
    }
  }
  s += rectX(0, 0, d, 0, h, C.wallL);
  s += rectY(0, 0, w, 0, h, C.wallR);
  if (room.counter) s += backsplash(room.counter);
  s += rectX(0, 0, d, 0, 0.3, C.base);
  s += rectY(0, 0, w, 0, 0.3, shade(C.base, 0.1));
  // 窓
  const wn = room.window;
  s += rectY(0, wn.x0, wn.x1, wn.z0, wn.z1, '#ffffff');
  s += rectY(0, wn.x0 + 0.15, wn.x1 - 0.15, wn.z0 + 0.15, wn.z1 - 0.15, '#bfe0ee');
  const mid = (wn.x0 + wn.x1) / 2;
  s += rectY(0, mid - 0.05, mid + 0.05, wn.z0 + 0.15, wn.z1 - 0.15, '#ffffff');
  return s;
}

/** キッチンの床：クリーム色の市松のタイル（1マスに1枚） */
function kitchenFloor(room: RoomDef): string {
  const { w, d } = room.size;
  const dark: V3[][] = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) if ((i + j) % 2 === 1) dark.push([[i, j, 0], [i + 1, j, 0], [i + 1, j + 1, 0], [i, j + 1, 0]]);
  return poly([[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]], C.tile) + polys(dark, C.tile2);
}

/** カウンターの後ろの壁のタイル（天板から上に 1 マス。小さい四角のタイルと目地） */
function backsplash(c: CounterDef): string {
  const top = c.height + 1.05;
  let s = rectY(0, c.x0, c.x1, c.height, top, C.backsplash);
  const grid: V3[][] = [];
  for (let z = c.height + 0.35; z < top - 0.01; z += 0.35) grid.push([[c.x0, 0, z], [c.x1, 0, z]]);
  for (let x = c.x0 + 0.35; x < c.x1 - 0.01; x += 0.35) grid.push([[x, 0, c.height], [x, 0, top]]);
  s += lines(grid, C.grout, 1);
  return s;
}

/** 0〜1 の、i から決まるばらつき（芝生の草の位置など。いつも同じ） */
function hash01(i: number): number {
  const v = Math.sin((i + 1) * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * 庭の動かない所。地面は芝生（刈った筋）、左の奥は板塀、右の奥は家の外壁（下見板・土台・窓）。
 * 手前の2面は外して描くのは部屋と同じ
 */
function gardenStatic(room: RoomDef): string {
  const { w, d, h } = room.size;
  const od = room.outdoor;
  let s = '';
  s += poly([[w, 0, 0], [w, d, 0], [w, d, -FLOOR_THICK], [w, 0, -FLOOR_THICK]], C.soil);
  s += poly([[0, d, 0], [w, d, 0], [w, d, -FLOOR_THICK], [0, d, -FLOOR_THICK]], C.soilDark);
  s += poly([[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]], C.grass);
  // 刈った筋（1マスおきに少し濃く）
  for (let i = 0; i < w; i += 2) s += poly([[i, 0, 0], [Math.min(w, i + 1), 0, 0], [Math.min(w, i + 1), d, 0], [i, d, 0]], C.grassDark);
  // 草（小さい V の字）
  let tufts = '';
  for (let i = 0; i < Math.round(w * d * 0.9); i++) {
    const [X, Y] = xy(0.3 + hash01(i) * (w - 0.6), 0.3 + hash01(i + 500) * (d - 0.6), 0);
    tufts += `M${(X - 2.5).toFixed(1)} ${(Y - 4).toFixed(1)}L${X} ${Y}L${(X + 2.5).toFixed(1)} ${(Y - 4.5).toFixed(1)}`;
  }
  s += `<path d="${tufts}" stroke="#7ea24f" stroke-width="1.1" fill="none" stroke-linecap="round"/>`;
  // 家の外壁（右の奥）：土台、下見板の線、のき
  s += rectY(0, 0, w, 0, h, C.house);
  let laps = '';
  for (let z = 0.75; z < h - 0.2; z += 0.38) {
    const [x1, y1] = xy(0, 0, z);
    const [x2, y2] = xy(w, 0, z);
    laps += `M${x1} ${y1}L${x2} ${y2}`;
  }
  s += `<path d="${laps}" stroke="${C.houseLine}" stroke-width="1.2" fill="none"/>`;
  s += rectY(0, 0, w, 0, 0.4, C.footing);
  s += rectY(0, 0, w, h - 0.16, h, shade(C.house, -0.35));
  // 窓：白い枠、ガラス、真ん中の桟、ガラスに映る光
  const wn = room.window;
  s += rectY(0, wn.x0, wn.x1, wn.z0, wn.z1, '#ffffff');
  s += rectY(0, wn.x0 + 0.13, wn.x1 - 0.13, wn.z0 + 0.13, wn.z1 - 0.13, '#bfe0ee');
  s += poly([[wn.x0 + 0.35, 0, wn.z1 - 0.2], [wn.x0 + 0.7, 0, wn.z1 - 0.2], [wn.x0 + 0.3, 0, wn.z0 + 0.4], [wn.x0 + 0.15, 0, wn.z0 + 0.4]], '#e4f3f9');
  const mid = (wn.x0 + wn.x1) / 2;
  s += rectY(0, mid - 0.05, mid + 0.05, wn.z0 + 0.13, wn.z1 - 0.13, '#ffffff');
  s += rectY(0, wn.x0 - 0.08, wn.x1 + 0.08, wn.z0 - 0.1, wn.z0, shade(C.house, -0.2));
  // 板塀（左の奥）：縦の板の継ぎ目、横木、上の笠木
  const fh = od?.fenceH ?? 1.8;
  s += rectX(0, 0, d, 0, fh, C.fence);
  let seams = '';
  for (let y = 0.45; y < d; y += 0.45) {
    const [x1, y1] = xy(0, y, 0);
    const [x2, y2] = xy(0, y, fh);
    seams += `M${x1} ${y1}L${x2} ${y2}`;
  }
  s += `<path d="${seams}" stroke="${C.fenceDark}" stroke-width="1.1" fill="none"/>`;
  s += rectX(0, 0, d, fh * 0.3, fh * 0.3 + 0.1, C.fenceDark);
  s += rectX(0, 0, d, fh - 0.12, fh, shade(C.fenceDark, -0.15));
  return s;
}

/** 庭の木。幹と、秋の色の枝葉（丸を重ねる）。風が吹くと、枝葉が幹の上を中心にゆれる */
function treeSvg(room: RoomDef, ui: SceneUi): string {
  const t = room.outdoor?.tree;
  if (!t) return '';
  const S = CONFIG.view.unitPx;
  let s = floorShadow(t.x + 0.1, t.y + 0.1, t.r * 2.2);
  s += tube(t.x, t.y, 0, t.r, t.r * 0.7, t.trunkH, C.trunk, shade(C.trunk, 0.15));
  // 幹の木目（縦の波線）と、左の光
  {
    const rx = t.r * S * 1.2247;
    const [tx, y0] = xy(t.x, t.y, 0.15);
    const y1 = xy(t.x, t.y, t.trunkH * 0.72)[1];
    const at = (k: number, v: number) => (tx + k * rx * (1 - 0.3 * v)).toFixed(1);
    const yy = (v: number) => (y0 + (y1 - y0) * v).toFixed(1);
    let bark = '';
    for (const k of [-0.42, 0.05, 0.48]) bark += `M${at(k, 0)} ${yy(0)}Q${at(k + 0.12, 0.5)} ${yy(0.5)} ${at(k, 1)} ${yy(1)}`;
    s += `<path d="${bark}" stroke="${shade(C.trunk, -0.32)}" stroke-width="1.1" fill="none" stroke-linecap="round" opacity=".75"/>`;
    s += `<path d="M${at(-0.7, 0.05)} ${yy(0.05)}L${at(-0.7, 0.95)} ${yy(0.95)}" stroke="${shade(C.trunk, 0.35)}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".6"/>`;
  }
  const [bx, by] = xy(t.x, t.y, t.trunkH * 0.75);
  s += `<path d="M${bx} ${by}l${(-0.5 * S).toFixed(1)} ${(-0.7 * S).toFixed(1)}M${bx} ${(by + 6).toFixed(1)}l${(0.55 * S).toFixed(1)} ${(-0.6 * S).toFixed(1)}" stroke="${C.trunk}" stroke-width="3.2" stroke-linecap="round" fill="none"/>`;
  const strength = ui.wind ? windStrength(ui.wind, ui.now) : 0;
  const deg = strength * CONFIG.wind.treeSwayDeg * Math.sin(ui.now / 170);
  const [cx, cy] = xy(t.x, t.y, t.trunkH);
  const R = t.crown * S;
  const colors = ['#d9792f', '#e3a33a', '#c9562e', '#e8c050', '#d8642f'];
  let crown = '';
  // 奥の葉（暗い色、少し右下にずらす）
  for (let i = 0; i < 7; i++) {
    const a = (Math.PI * 2 * i) / 7 + 0.1;
    const X = cx + Math.cos(a) * R * 0.55 + R * 0.08;
    const Y = cy + Math.sin(a) * R * 0.38 - R * 0.02;
    const c = shade(colors[i % colors.length] as string, -0.22);
    crown += `<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${(R * 0.45).toFixed(1)}" fill="${c}" stroke="${shade(c, -0.3)}" stroke-width="1"/>`;
  }
  for (let i = 0; i < 9; i++) {
    const a = (Math.PI * 2 * i) / 9 + 0.4;
    const k = i % 3 === 0 ? 0.25 : 0.5;
    const X = cx + Math.cos(a) * R * k * 1.1;
    const Y = cy + Math.sin(a) * R * k * 0.75 - R * 0.1;
    const c = colors[i % colors.length] as string;
    crown += `<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${(R * (0.42 + 0.08 * hash01(i + 40))).toFixed(1)}" fill="${c}" stroke="${shade(c, -0.3)}" stroke-width="1"/>`;
  }
  crown += `<circle cx="${(cx - R * 0.15).toFixed(1)}" cy="${(cy - R * 0.25).toFixed(1)}" r="${(R * 0.4).toFixed(1)}" fill="${colors[3]}" stroke="${shade(colors[3] as string, -0.3)}" stroke-width="1"/>`;
  // 手前の光（左上の明るい葉）と、ふちの葉っぱ、陰の点
  for (let i = 0; i < 5; i++) {
    const c = colors[(i + 1) % colors.length] as string;
    const X = cx - R * (0.42 - i * 0.16) + R * 0.05 * hash01(i + 60);
    const Y = cy - R * (0.5 - Math.abs(i - 2) * 0.06) - R * 0.12 * hash01(i + 70);
    crown += `<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${(R * 0.15).toFixed(1)}" fill="${shade(c, 0.28)}" opacity=".85"/>`;
  }
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * 2 * i) / 16 + 0.2 * hash01(i + 80);
    const X = cx + Math.cos(a) * R * 0.98;
    const Y = cy + Math.sin(a) * R * 0.7 - R * 0.1;
    const c = colors[i % colors.length] as string;
    const deg = ((a * 180) / Math.PI + 90).toFixed(0);
    crown += `<ellipse cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" rx="${(R * 0.1).toFixed(1)}" ry="${(R * 0.055).toFixed(1)}" fill="${c}" stroke="${shade(c, -0.3)}" stroke-width=".7" transform="rotate(${deg} ${X.toFixed(1)} ${Y.toFixed(1)})"/>`;
  }
  for (let i = 0; i < 12; i++) {
    const X = cx + (hash01(i + 100) - 0.45) * R * 1.3;
    const Y = cy + (hash01(i + 120) - 0.3) * R * 0.8;
    crown += `<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="1.3" fill="${shade(C.trunk, -0.2)}" opacity=".35"/>`;
  }
  return s + `<g class="tree"${deg ? ` transform="rotate(${deg.toFixed(2)} ${cx} ${(cy + R * 0.6).toFixed(1)})"` : ''}>${crown}</g>`;
}

/** ポンと弾んでふくらんでいるときの transform（底の真ん中を中心に）。ふくらんでいなければ空 */
function popTransform(pose: Pose, scale: number): string {
  if (scale === 1) return '';
  const [X, Y] = xy(pose.x, pose.y, pose.z);
  return ` transform="translate(${X} ${Y}) scale(${scale.toFixed(3)}) translate(${-X} ${-Y})"`;
}

/** しまってある物 1 つ */
function storedItem(room: RoomDef, ui: SceneUi, id: string, pose: Pose, at: 'shelf' | 'spot' | 'stack' | 'rail'): string {
  const it = itemOf(room, id);
  if (!it) return '';
  const a = ui.anims.get(id);
  const pop = popMotion(a, ui.now);
  const p = { ...pose, z: pose.z + settleLift(a, ui.now) + pop.lift };
  const cls = `item${ui.selected === id ? ' sel' : ''}`;
  return `<g class="${cls}" data-id="${id}" data-at="${at}"${popTransform(p, pop.scale)}>${itemSvg(room, it, p)}</g>`;
}

/** 本棚と、その中の本 */
function bookshelf(room: RoomDef, sh: BookshelfDef, s: RoomState, ui: SceneUi): string {
  const book = room.shapes.book;
  const [a, b] = innerRange(room);
  const front = sh.depth - BOOK_INSET;
  const drag = ui.drag;
  // 寝室のナイトテーブルは、明るい木の色
  const wood = sh.clockSpots ? C.nightstand : C.wood;
  let out = '';
  out += box(0, sh.y0, 0, 0.1, sh.y1 - sh.y0, sh.height, sh.clockSpots ? shade(C.nightstand, -0.2) : C.woodBack);
  out += box(0, sh.y0, 0, sh.depth, sh.side, sh.height, wood);

  sh.levels.forEach((lv, li) => {
    out += box(0, sh.y0, lv.z - sh.board, sh.depth, sh.y1 - sh.y0, sh.board, wood);
    // ドラッグ中の本がこの段に入るなら、差し込んだあとの並びで描く
    const hot = drag && drag.target.kind === 'level' && drag.target.level === li && drag.target.ok ? drag.target : null;
    let ids = (s.levels[li] ?? []).filter((id) => id !== drag?.id);
    if (hot && drag) ids = insertBook(room, { levels: s.levels.map((_, i) => (i === li ? ids : [])), spots: {}, floor: {}, trash: {} }, drag.id, li, hot.index).levels[li] ?? ids;
    const slots = rowSlots(room, ids);
    // 空いているところ（右端）を点線で
    const last = slots[slots.length - 1];
    const free = last ? last.y0 - a : b - a;
    if (free > 0.18) {
      const endY = last ? last.y0 - 0.02 : b;
      out += rectX(front, a + 0.02, endY, lv.z + 0.02, lv.z + book.h * 0.92, 'none', `class="free${hot ? ' hot' : ''}" data-level="${li}"`);
    }
    // 手前（y が大きい方）が前に来るように、奥から描く
    for (const sl of [...slots].reverse()) {
      const pose: Pose = { x: front - book.d / 2, y: (sl.y0 + sl.y1) / 2, z: lv.z, face: 'x', lying: false };
      const it = itemOf(room, sl.id);
      if (drag && sl.id === drag.id) {
        if (it) out += ghostItem(room, it, pose);
        continue;
      }
      out += storedItem(room, ui, sl.id, pose, 'shelf');
    }
  });
  out += box(0, sh.y0, sh.height - sh.board, sh.depth, sh.y1 - sh.y0, sh.board, wood);
  out += box(0, sh.y1 - sh.side, 0, sh.depth, sh.side, sh.height, wood);
  // ナイトテーブルの天板の目覚まし時計
  if (sh.clockSpots)
    for (const sp of spotsOf(room)
      .filter((x) => x.kind === 'clock')
      .sort((p, q) => p.y - q.y))
      out += spotContent(room, s, ui, sp);
  return out;
}

/** 空いている置き場の点線（物の形に合わせる） */
function freeMark(room: RoomDef, sp: Spot, hot: boolean): string {
  const cls = `class="free${hot ? ' hot' : ''}" data-spot="${sp.id}"`;
  if (sp.kind === 'toy') {
    const k = 0.3;
    return poly(
      [
        [sp.x - k, sp.y - k, sp.z + 0.01],
        [sp.x + k, sp.y - k, sp.z + 0.01],
        [sp.x + k, sp.y + k, sp.z + 0.01],
        [sp.x - k, sp.y + k, sp.z + 0.01],
      ],
      'none',
      cls,
    );
  }
  if (sp.kind === 'mug') return flatCircle(sp.x, sp.y, sp.z + 0.01, room.shapes.mug.w / 2, 'none', cls);
  // キッチン：コンロの口・果物かご・調味料ラック（丸い点線）
  if (sp.kind === 'pan') return flatCircle(sp.x, sp.y, sp.z + 0.01, room.shapes.pot.d / 2, 'none', cls);
  if (sp.kind === 'fruit') return flatCircle(sp.x, sp.y, sp.z + 0.01, room.shapes.apple.w / 2, 'none', cls);
  if (sp.kind === 'spice') return flatCircle(sp.x, sp.y, sp.z + 0.01, room.shapes.bottle.w / 2, 'none', cls);
  if (sp.kind === 'plant' || sp.kind === 'bigPot' || sp.kind === 'smallPot') return flatCircle(sp.x, sp.y, sp.z + 0.01, (room.shapes[sp.kind].w / 2) * 0.8, 'none', cls);
  // 寝室：枕（マットレスの上の四角）、ぬいぐるみ・時計（丸）、フック（つるした形の四角）
  if (sp.kind === 'pillow') {
    const [u, v] = [room.shapes.pillow.d / 2, room.shapes.pillow.w / 2];
    return poly(
      [
        [sp.x - u, sp.y - v, sp.z + 0.01],
        [sp.x + u, sp.y - v, sp.z + 0.01],
        [sp.x + u, sp.y + v, sp.z + 0.01],
        [sp.x - u, sp.y + v, sp.z + 0.01],
      ],
      'none',
      cls,
    );
  }
  if (sp.kind === 'plush') return flatCircle(sp.x, sp.y, sp.z + 0.01, 0.2, 'none', cls);
  if (sp.kind === 'clock') return flatCircle(sp.x, sp.y, sp.z + 0.01, 0.16, 'none', cls);
  if (sp.kind === 'bag') return rectX(sp.x + 0.13, sp.y - 0.26, sp.y + 0.26, sp.z - 0.5, sp.z - 0.06, 'none', cls);
  if (sp.kind === 'cloth') {
    const [u, v] = [room.shapes.shirt.w / 2, room.shapes.shirt.d / 2];
    return poly(
      [
        [sp.x - u, sp.y - v, sp.z + 0.01],
        [sp.x + u, sp.y - v, sp.z + 0.01],
        [sp.x + u, sp.y + v, sp.z + 0.01],
        [sp.x - u, sp.y + v, sp.z + 0.01],
      ],
      'none',
      cls,
    );
  }
  const c = room.shapes.cushion;
  return rectX(sp.x + c.d / 2, sp.y - c.w / 2, sp.y + c.w / 2, sp.z + 0.02, sp.z + c.h, 'none', cls);
}

/** 決まった置き場 1 か所（物・空きの点線・差し込む場所の点線） */
function spotContent(room: RoomDef, s: RoomState, ui: SceneUi, sp: Spot): string {
  const drag = ui.drag;
  const held = s.spots[sp.id];
  // つるす置き場（フック）は、物の上の端がフックの高さ
  const pose = (id: string): Pose => ({ x: sp.x, y: sp.y, z: sp.hang ? sp.z - (shapeOf(room, id)?.h ?? 0) : sp.z, face: sp.face, lying: false });
  const hot = !!drag && drag.target.kind === 'spot' && drag.target.spot === sp.id && drag.target.ok;
  if (held && held !== drag?.id) return storedItem(room, ui, held, pose(held), 'spot');
  const dragged = drag ? itemOf(room, drag.id) : undefined;
  return freeMark(room, sp, hot) + (hot && dragged ? ghostItem(room, dragged, pose(dragged.id)) : '');
}

/**
 * マスに区切った棚（おもちゃ棚・服の棚）。奥の板 → 列ごとに（左の板、下から段の板と中身、上の板）→ 右の板。
 * マスの置き場の id は prefix ＋ 番号（下の段の左から）
 */
function cubby(room: RoomDef, s: RoomState, ui: SceneUi, t: ToyShelfDef, prefix: string, color: string, back: string): string {
  const cell = shelfCell(t);
  let out = box(t.x0, 0, 0, t.x1 - t.x0, t.back, t.height, back);
  for (let c = 0; c < t.cols; c++) {
    const px = t.x0 + c * (cell.w + t.side);
    out += box(px, 0, 0, t.side, t.depth, t.height, color);
    const cx = px + t.side;
    for (let r = 0; r < t.rows; r++) {
      out += box(cx, 0, r * (cell.h + t.board), cell.w, t.depth, t.board, color);
      const sp = spotOf(room, `${prefix}${r * t.cols + c + 1}`);
      if (sp) out += spotContent(room, s, ui, sp);
    }
    out += box(cx, 0, t.height - t.board, cell.w, t.depth, t.board, color);
  }
  out += box(t.x1 - t.side, 0, 0, t.side, t.depth, t.height, color);
  return out;
}

/** 壁にかけたマグの棚（背板と2枚の板。横の板はつけない。マグが隠れないように） */
function mugShelf(room: RoomDef, m: MugShelfDef, s: RoomState, ui: SceneUi): string {
  const top = m.z + m.board + m.gap;
  let out = box(m.x0, 0, m.z - 0.15, m.x1 - m.x0, 0.05, m.gap + m.board * 2 + 0.3, C.woodBack);
  out += box(m.x0, 0.05, m.z, m.x1 - m.x0, m.depth - 0.05, m.board, C.wood);
  for (const sp of spotsOf(room)
    .filter((x) => x.kind === 'mug')
    .sort((a, b) => a.x - b.x))
    out += spotContent(room, s, ui, sp);
  out += box(m.x0, 0.05, top, m.x1 - m.x0, m.depth - 0.05, m.board, C.wood);
  return out;
}

/** ソファ。背もたれ → 奥のひじかけ → 座面 → クッション（奥から）→ 手前のひじかけ */
function sofa(room: RoomDef, f: SofaDef, s: RoomState, ui: SceneUi): string {
  let out = box(0, f.y0, 0, f.back, f.y1 - f.y0, f.backH, C.sofaBack);
  out += box(f.back, f.y0, 0, f.depth - f.back, f.arm, f.armH, C.sofa);
  out += box(f.back, f.y0 + f.arm, 0, f.depth - f.back, f.y1 - f.y0 - f.arm * 2, f.seatZ, C.sofa);
  const seats = spotsOf(room)
    .filter((x) => x.kind === 'cushion')
    .sort((a, b) => a.y - b.y);
  // 席の区切り
  for (const sp of seats.slice(1)) {
    const [x1, y1] = xy(f.back, sp.u0, f.seatZ);
    const [x2, y2] = xy(f.depth, sp.u0, f.seatZ);
    out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${shade(C.sofa, -0.25)}" stroke-width="1.2"/>`;
  }
  for (const sp of seats) out += spotContent(room, s, ui, sp);
  out += box(f.back, f.y1 - f.arm, 0, f.depth - f.back, f.arm, f.armH, C.sofa);
  return out;
}

/** 窓の下の板（窓辺）と、その上の植木鉢 */
function windowsill(room: RoomDef, ws: WindowsillDef, s: RoomState, ui: SceneUi): string {
  const w = sillRange(room);
  let out = box(w.x0, 0, w.z - ws.board, w.x1 - w.x0, ws.depth, ws.board, C.base);
  for (const sp of spotsOf(room)
    .filter((x) => x.kind === 'plant')
    .sort((a, b) => a.x - b.x))
    out += spotContent(room, s, ui, sp);
  return out;
}

/** 庭の左の塀ぞいの、レンガの台と、その上の大きい鉢（奥から） */
function brickStand(room: RoomDef, b: BrickStandDef, s: RoomState, ui: SceneUi): string {
  let out = box(0, b.y0, 0, b.depth, b.y1 - b.y0, b.height, C.brick);
  // 前の面のレンガの目地（横1本と、互い違いの縦）
  const [x1, y1] = xy(b.depth, b.y0, b.height / 2);
  const [x2, y2] = xy(b.depth, b.y1, b.height / 2);
  let joints = `M${x1} ${y1}L${x2} ${y2}`;
  for (let y = b.y0 + 0.4, i = 0; y < b.y1 - 0.1; y += 0.4, i++) {
    const [a1, a2] = i % 2 === 0 ? [0, b.height / 2] : [b.height / 2, b.height];
    const [p1, q1] = xy(b.depth, y, a1);
    const [p2, q2] = xy(b.depth, y, a2);
    joints += `M${p1} ${q1}L${p2} ${q2}`;
  }
  out += `<path d="${joints}" stroke="${shade(C.brick, 0.35)}" stroke-width="1.1" fill="none"/>`;
  out += poly([[0, b.y0, b.height], [b.depth, b.y0, b.height], [b.depth, b.y1, b.height], [0, b.y1, b.height]], C.brickTop);
  for (const sp of spotsOf(room)
    .filter((x) => x.kind === 'bigPot')
    .sort((a, c) => a.y - c.y))
    out += spotContent(room, s, ui, sp);
  return out;
}

/** 庭の右の壁ぞいの、2段のひな壇。奥の高い段 → 小さい鉢 → 前の低い段 → 中くらいの鉢 */
function plantStand(room: RoomDef, p: PlantStandDef, s: RoomState, ui: SceneUi): string {
  const plank = (y0: number, y1: number, z: number) => {
    let o = box(p.x0, y0, 0, p.x1 - p.x0, y1 - y0, z, C.step);
    o += poly([[p.x0, y0, z], [p.x1, y0, z], [p.x1, y1, z], [p.x0, y1, z]], C.stepTop);
    // 前の面の板の継ぎ目
    let seams = '';
    for (let zz = 0.22; zz < z - 0.05; zz += 0.22) {
      const [a1, b1] = xy(p.x0, y1, zz);
      const [a2, b2] = xy(p.x1, y1, zz);
      seams += `M${a1} ${b1}L${a2} ${b2}`;
    }
    return o + (seams ? `<path d="${seams}" stroke="${shade(C.step, -0.25)}" stroke-width="1" fill="none"/>` : '');
  };
  const sorted = (k: Spot['kind']) =>
    spotsOf(room)
      .filter((x) => x.furniture === 'plantStand' && x.kind === k)
      .sort((a, c) => a.x - c.x);
  let out = plank(0, p.split, p.topZ);
  for (const sp of sorted('smallPot')) out += spotContent(room, s, ui, sp);
  out += plank(p.split, p.depth, p.lowZ);
  for (const sp of sorted('plant')) out += spotContent(room, s, ui, sp);
  return out;
}

/**
 * 重ねる所（食器棚）1か所。下から順に重ねた物、つまんでいる物が入るなら、いちばん上に点線の物、
 * まだ重ねられるなら、次に乗る所に点線の丸
 */
function stackContent(room: RoomDef, s: RoomState, ui: SceneUi, st: Stack): string {
  const drag = ui.drag;
  const ids = stackIds(s, st.id).filter((id) => id !== drag?.id);
  let out = '';
  // 次に乗る物の底の高さ（いちばん上の物の底に、その物の重ねる高さ nest）と、いちばん上の面の高さ
  let next = st.z;
  let surface = st.z;
  for (const id of ids) {
    const pose = storedPose(room, s, id);
    const sh = shapeOf(room, id);
    if (!pose || !sh) continue;
    out += storedItem(room, ui, id, pose, 'stack');
    next = pose.z + (sh.nest ?? sh.h);
    surface = pose.z + sh.h;
  }
  const hot = !!drag && drag.target.kind === 'stack' && drag.target.stack === st.id && drag.target.ok;
  const dragged = drag ? itemOf(room, drag.id) : undefined;
  if (ids.length < st.cap) {
    const r = (Math.max(0.3, ...room.items.filter((it) => room.shapes[it.shape].kind === st.kind).map((it) => room.shapes[it.shape].w)) / 2) * 0.8;
    out += flatCircle(st.x, st.y, surface + 0.01, r, 'none', `class="free${hot ? ' hot' : ''}" data-stack="${st.id}"`);
  }
  if (hot && dragged) out += ghostItem(room, dragged, { x: st.x, y: st.y, z: next, face: st.face, lying: false });
  return out;
}

/** キッチンの食器棚と、その中の重ねたお皿・お椀（本棚と同じつくり。段ごとに、奥の重ねる所から） */
function cupboard(room: RoomDef, c: CupboardDef, s: RoomState, ui: SceneUi): string {
  let out = box(0, c.y0, 0, 0.1, c.y1 - c.y0, c.height, C.cupboardBack);
  out += box(0, c.y0, 0, c.depth, c.side, c.height, C.cupboard);
  const all = stacksOf(room);
  c.levels.forEach((lv) => {
    out += box(0, c.y0, lv.z - c.board, c.depth, c.y1 - c.y0, c.board, C.cupboard);
    for (const st of all.filter((x) => Math.abs(x.z - lv.z) < 1e-9).sort((a, b) => a.y - b.y)) out += stackContent(room, s, ui, st);
  });
  out += box(0, c.y0, c.height - c.board, c.depth, c.y1 - c.y0, c.board, C.cupboard);
  out += box(0, c.y1 - c.side, 0, c.depth, c.side, c.height, C.cupboard);
  return out;
}

/**
 * キッチンのカウンター。白い戸棚（戸の線とつまみ）、天板、コンロ（黒い板と口の輪、つまみ）と鍋・フライパン、
 * 果物かご（奥と左の内側 → 果物 → 手前と右の外側）
 */
function counter(room: RoomDef, c: CounterDef, s: RoomState, ui: SceneUi): string {
  const body = c.height - c.top;
  let out = box(c.x0, 0, 0, c.x1 - c.x0, c.depth - 0.04, body, C.cabinet);
  // 戸の線とつまみ（前の面）
  const fy = c.depth - 0.04;
  const doorW = (c.x1 - c.x0) / Math.max(1, Math.round((c.x1 - c.x0) / 0.95));
  const seams: V3[][] = [];
  const knobs: V3[][] = [];
  for (let x = c.x0 + doorW; x < c.x1 - 0.05; x += doorW) seams.push([[x, fy + 0.002, 0.12], [x, fy + 0.002, body - 0.1]]);
  for (let x = c.x0; x < c.x1 - 0.05; x += doorW) knobs.push([[x + doorW - 0.15, fy + 0.002, body - 0.35], [x + doorW - 0.15, fy + 0.002, body - 0.55]]);
  out += lines(seams, shade(C.cabinet, -0.25), 1.2);
  out += lines(knobs, '#8a8f94', 2.4);
  out += rectY(fy, c.x0, c.x1, 0, 0.1, shade(C.cabinet, -0.3));
  out += box(c.x0, 0, body, c.x1 - c.x0, c.depth, c.top, C.worktop);
  // コンロ
  const st = c.stove;
  out += box(st.x0 + 0.05, 0.08, c.height, st.x1 - st.x0 - 0.1, c.depth - 0.16, 0.02, C.stove);
  const burners = spotsOf(room)
    .filter((sp) => sp.furniture === 'stove')
    .sort((a, b) => a.x - b.x);
  const knobRow: V3[][] = [];
  for (const sp of burners) {
    out += flatCircle(sp.x, sp.y, c.height + 0.021, 0.27, 'none', `stroke="#5a5e63" stroke-width="1.6"`);
    out += flatCircle(sp.x, sp.y, c.height + 0.021, 0.1, '#4a4e53');
    knobRow.push([[sp.x, c.depth + 0.002, body - 0.12], [sp.x, c.depth + 0.002, body - 0.13]]);
  }
  out += lines(knobRow, '#3d3a38', 4);
  for (const sp of burners) out += spotContent(room, s, ui, sp);
  // 果物かご
  const bk = c.basket;
  const y0 = c.depth / 2 - bk.depth / 2;
  const y1 = c.depth / 2 + bk.depth / 2;
  const z0 = c.height;
  const z1 = c.height + bk.h;
  const inner = shade(C.wicker, -0.25);
  out += poly([[bk.x0, y0, z0 + BASKET_FLOOR], [bk.x1, y0, z0 + BASKET_FLOOR], [bk.x1, y1, z0 + BASKET_FLOOR], [bk.x0, y1, z0 + BASKET_FLOOR]], shade(C.wicker, -0.15));
  out += rectY(y0, bk.x0, bk.x1, z0, z1, inner) + rectX(bk.x0, y0, y1, z0, z1, inner);
  for (const sp of spotsOf(room)
    .filter((x) => x.furniture === 'fruitBasket')
    .sort((a, b) => a.x - b.x))
    out += spotContent(room, s, ui, sp);
  out += rectY(y1, bk.x0, bk.x1, z0, z1, C.wicker) + rectX(bk.x1, y0, y1, z0, z1, shade(C.wicker, -0.08));
  // 編み目（手前の面の横の線）とふち
  const weave: V3[][] = [];
  for (let k = 1; k < 3; k++) weave.push([[bk.x0, y1, z0 + (bk.h * k) / 3], [bk.x1, y1, z0 + (bk.h * k) / 3]]);
  out += lines(weave, shade(C.wicker, -0.3), 1);
  out += lines([[[bk.x0, y0, z1], [bk.x1, y0, z1], [bk.x1, y1, z1], [bk.x0, y1, z1], [bk.x0, y0, z1]]], shade(C.wicker, 0.2), 2);
  return out;
}

/** キッチンの壁にかけた調味料ラック（背板、段ごとに板 → びん → 手前の横の棒、いちばん上の板） */
function spiceRack(room: RoomDef, r: SpiceRackDef, s: RoomState, ui: SceneUi): string {
  const top = r.z + r.rows * (r.board + r.gap);
  let out = box(r.x0, 0, r.z - 0.15, r.x1 - r.x0, 0.05, top + r.board - r.z + 0.3, shade(C.rack, -0.2));
  const all = spotsOf(room).filter((sp) => sp.furniture === 'spiceRack');
  for (let i = 0; i < r.rows; i++) {
    const bz = r.z + i * (r.board + r.gap);
    out += box(r.x0, 0.05, bz, r.x1 - r.x0, r.depth - 0.05, r.board, C.rack);
    for (const sp of all.filter((x) => Math.abs(x.z - (bz + r.board)) < 1e-9).sort((a, b) => a.x - b.x)) out += spotContent(room, s, ui, sp);
    // びんが落ちないための手前の横の棒
    out += lines([[[r.x0, r.depth - 0.03, bz + r.board + 0.16], [r.x1, r.depth - 0.03, bz + r.board + 0.16]]], shade(C.rack, -0.1), 2.2);
  }
  out += box(r.x0, 0.05, top, r.x1 - r.x0, r.depth - 0.05, r.board, C.rack);
  return out;
}


/** 寝室のベッドの、乱れた布団の上の面の輪郭（u は布団の頭のほうの端から足へ 0〜1、v は奥から手前へ 0〜1、高さはマットレスの上から） */
const RUMPLED: [number, number, number][] = [
  [0.06, 0.32, 0.16],
  [0.16, 0.1, 0.22],
  [0.38, 0.04, 0.17],
  [0.6, 0.13, 0.27],
  [0.84, 0.06, 0.15],
  [0.93, 0.3, 0.2],
  [0.86, 0.55, 0.12],
  [0.94, 0.76, 0.18],
  [0.78, 1.04, 0.1],
  [0.52, 1.06, 0.15],
  [0.28, 1.0, 0.2],
  [0.1, 0.86, 0.1],
  [0.02, 0.6, 0.22],
];

/**
 * 寝室のベッド。台 → 頭の板 → マットレス（シーツ）→ 枕 → 布団（整えてある：平らで、ふちが下に垂れる。頭のほうに白い折り返し。
 * 乱れている：くしゃっと寄って、しわとふくらみ、手前に垂れ下がり、めくれた白い裏。シーツが見える）→ ぬいぐるみ → 足の板
 */
function bed(room: RoomDef, b: BedDef, s: RoomState, ui: SceneUi): string {
  const W = b.y1 - b.y0;
  const base = 0.45;
  const L = b.length;
  let out = box(b.head, b.y0, 0, L - b.head, W, base, C.bedFrame);
  out += box(0, b.y0 - 0.04, 0, b.head, W + 0.08, b.headH, C.bedFrame);
  out += rectX(b.head + 0.002, b.y0 + 0.12, b.y1 - 0.12, b.mattressZ + 0.12, b.headH - 0.15, shade(C.bedFrame, 0.18), 'stroke="none"');
  out += box(b.head, b.y0 + 0.03, base, L - b.head - 0.12, W - 0.06, b.mattressZ - base, C.sheet);
  const sorted = (k: Spot['kind']) =>
    spotsOf(room)
      .filter((x) => x.furniture === 'bed' && x.kind === k)
      .sort((p, q) => p.y - q.y);
  for (const sp of sorted('pillow')) out += spotContent(room, s, ui, sp);
  // 布団（整えたときは、少し上から下りてポンと弾む）
  const pop = popMotion(ui.anims.get(BED_ANIM_KEY), ui.now);
  const top = b.mattressZ + DUVET_H + pop.lift;
  const x0 = b.duvetX0;
  const x1 = L - 0.1;
  let duvet = '';
  if (!s.messyBed) {
    duvet += box(x0, b.y0 - 0.02, 0.5, x1 - x0, W + 0.05, top - 0.5, C.duvet);
    // 頭のほうの白い折り返しと、キルトの線
    duvet += poly([[x0, b.y0 - 0.02, top + 0.005], [x0 + 0.38, b.y0 - 0.02, top + 0.005], [x0 + 0.38, b.y1 + 0.03, top + 0.005], [x0, b.y1 + 0.03, top + 0.005]], C.duvetIn, 'stroke="none"');
    duvet += lines(
      [
        [[x0 + 0.38, b.y0 - 0.02, top + 0.006], [x0 + 0.38, b.y1 + 0.03, top + 0.006]],
        ...[0.25, 0.5, 0.75].map((k): V3[] => [[x0 + 0.5, b.y0 + W * k, top + 0.006], [x1 - 0.1, b.y0 + W * k, top + 0.006]]),
      ],
      shade(C.duvet, -0.18),
      1,
    );
  } else {
    const P = (u: number, v: number, h: number): V3 => [x0 + 0.1 + u * (x1 - x0 - 0.2), b.y0 + v * W, b.mattressZ + h + pop.lift];
    const outline = RUMPLED.map(([u, v, h]) => P(u, v, h));
    // 手前に垂れ下がった所（裏の白も少し見える）
    duvet += poly([P(0.26, 1.0, 0.18), P(0.56, 1.06, 0.12), [x0 + 0.1 + 0.6 * (x1 - x0 - 0.2), b.y1 + 0.08, 0.22], [x0 + 0.1 + 0.4 * (x1 - x0 - 0.2), b.y1 + 0.1, 0.12], [x0 + 0.1 + 0.22 * (x1 - x0 - 0.2), b.y1 + 0.07, 0.3]], shade(C.duvet, -0.22), 'stroke="none"');
    duvet += poly(outline, C.duvet, `stroke="${shade(C.duvet, -0.35)}" stroke-width="1"`);
    // ふくらみ（明るい所）
    duvet += polys(
      [
        [P(0.2, 0.25, 0.22), P(0.42, 0.18, 0.24), P(0.5, 0.42, 0.26), P(0.28, 0.5, 0.22)],
        [P(0.55, 0.55, 0.2), P(0.75, 0.48, 0.2), P(0.8, 0.7, 0.18), P(0.6, 0.8, 0.18)],
      ],
      shade(C.duvet, 0.25),
      'stroke="none"',
    );
    // しわ
    duvet += lines(
      [
        [P(0.12, 0.4, 0.2), P(0.3, 0.6, 0.22), P(0.45, 0.62, 0.2)],
        [P(0.5, 0.2, 0.24), P(0.62, 0.38, 0.22), P(0.6, 0.5, 0.2)],
        [P(0.3, 0.85, 0.18), P(0.48, 0.8, 0.16), P(0.58, 0.92, 0.14)],
        [P(0.72, 0.2, 0.2), P(0.85, 0.36, 0.18)],
      ],
      shade(C.duvet, -0.3),
      1.1,
    );
    // めくれた角（白い裏）
    duvet += poly([P(0.74, 0.74, 0.2), P(0.95, 0.77, 0.19), P(0.82, 0.97, 0.12)], C.duvetIn, `stroke="${shade(C.duvetIn, -0.3)}" stroke-width=".9"`);
  }
  const [cx, cy] = [(x0 + x1) / 2, (b.y0 + b.y1) / 2];
  out += `<g class="duvet${s.messyBed ? ' messy' : ''}"${popTransform({ x: cx, y: cy, z: b.mattressZ, face: 'x', lying: false }, pop.scale)}>${duvet}</g>`;
  for (const sp of sorted('plush')) out += spotContent(room, s, ui, sp);
  out += box(L - 0.1, b.y0 - 0.04, 0, 0.1, W + 0.08, b.footH, C.bedFrame);
  return out;
}

/**
 * 寝室のクローゼット（扉なし）。背板 → 奥の側板 → 底板 → 棒 → かけた洋服（奥から。つまんでいる洋服が入るなら、かけたあとの並びで）
 * → 空いている所の点線 → 天板 → 手前の側板
 */
function closet(room: RoomDef, c: ClosetDef, s: RoomState, ui: SceneUi): string {
  const { a, b, pitch } = railRange(c);
  const drag = ui.drag;
  let out = box(c.x0, 0, 0, c.x1 - c.x0, 0.05, c.height, C.closetBack);
  out += box(c.x0, 0, 0, c.side, c.depth, c.height, C.closet);
  out += box(a, 0, 0, b - a, c.depth, c.board, C.closet);
  const ry = c.depth / 2;
  out += lines([[[a, ry, c.railZ + 0.02], [b, ry, c.railZ + 0.02]]], C.rail, 3.2);
  const hot = drag && drag.target.kind === 'rail' && drag.target.ok ? drag.target : null;
  let ids = (s.rail ?? []).filter((id) => id !== drag?.id);
  if (hot && drag) ids = hangGarment(room, { levels: [], spots: {}, floor: {}, trash: {}, rail: ids }, drag.id, hot.index).rail ?? ids;
  const slots = railSlots(room, ids);
  for (const sl of slots) {
    const sh = shapeOf(room, sl.id);
    const it = itemOf(room, sl.id);
    if (!sh || !it) continue;
    const pose: Pose = { x: sl.x, y: ry, z: c.railZ - sh.h, face: 'y', lying: false };
    if (drag && sl.id === drag.id) out += ghostItem(room, it, pose);
    else out += storedItem(room, ui, sl.id, pose, 'rail');
  }
  // 空いているところ（手前の端）を点線で
  const used = a + pitch * slots.length;
  if (b - used > pitch * 0.5) out += rectY(c.depth - 0.04, used + 0.04, b - 0.04, c.railZ - 1.0, c.railZ - 0.08, 'none', `class="free${hot ? ' hot' : ''}" data-rail="1"`);
  out += box(c.x0, 0, c.height - c.board, c.x1 - c.x0, c.depth, c.board, C.closet);
  out += box(c.x1 - c.side, 0, 0, c.side, c.depth, c.height, C.closet);
  return out;
}

/** 寝室の左の壁のフック（横の板と、壁から出た木の釘）と、つるしたかばん・帽子（奥から） */
function hooksSvg(room: RoomDef, h: HooksDef, s: RoomState, ui: SceneUi): string {
  let out = box(0, h.y0, h.z - 0.1, 0.06, h.y1 - h.y0, 0.24, C.hookBoard);
  const spots = spotsOf(room)
    .filter((x) => x.furniture === 'hooks')
    .sort((p, q) => p.y - q.y);
  out += lines(
    spots.map((sp): V3[] => [
      [0.06, sp.y, h.z - 0.02],
      [HOOK_OUT + 0.1, sp.y, h.z + 0.04],
    ]),
    shade(C.hookBoard, -0.3),
    3,
  );
  for (const sp of spots) out += spotContent(room, s, ui, sp);
  return out;
}

/** 猫の顔の描き込み：頭の光、ほおのしま、ひげ（(hx, hy) は顔の真ん中） */
function catFace(hx: number, hy: number, dark: string, line: string): string {
  return (
    `<ellipse cx="${hx - 3}" cy="${hy - 7}" rx="5" ry="2" fill="#fff" opacity=".3"/>` +
    `<path d="M${hx - 13.2} ${hy - 1} l4 1 M${hx - 13} ${hy + 2} l3.4 .4 M${hx + 13.2} ${hy - 1} l-4 1 M${hx + 13} ${hy + 2} l-3.4 .4" stroke="${dark}" stroke-width="1.3" stroke-linecap="round"/>` +
    `<path d="M${hx - 5} ${hy + 4.6} l-11 -2.2 M${hx - 5} ${hy + 6.2} l-11 1.4 M${hx + 5} ${hy + 4.6} l11 -2.2 M${hx + 5} ${hy + 6.2} l11 1.4" stroke="${line}" stroke-width=".6" stroke-linecap="round" opacity=".7"/>`
  );
}

/**
 * 猫。画面の上の平らな絵で描く（左を向いた、丸い体のしま猫）。(x, y, z) は体の下の真ん中。
 * 大きさは CONFIG.cat.size（1 のときに CAT_BODY の箱に入る大きさで描いて、縮める）。
 * 休んでいるときは目を閉じて丸くなり、散らかしに来ているときは目を開けて、しっぽをふる。
 * なでられたら（pet）、目を細めて、ほっぺが赤くなる（ハートは labels で、いちばん上に描く）。
 * 絵は src/view/targets.ts の CAT_PICTURE の四角に収める（タップで猫にさわったかを、その四角で決めるので）
 */
function catSvg(p: P3 & { paw: boolean; pet?: number | null }, resting: boolean, now: number): string {
  const [X, Y] = xy(p.x, p.y, p.z);
  const k = CONFIG.cat.size;
  const dark = C.catDark;
  const line = shade(C.cat, -0.42);
  const sway = resting ? 0 : Math.sin(now / 260) * 5;
  const o = `stroke="${line}" stroke-width="1.3" stroke-linejoin="round"`;
  let s = '';
  // しっぽ（体の後ろ）
  s += resting
    ? `<path d="M24 -4 C40 -2 40 10 22 9 C8 8 -6 9 -14 6" fill="none" stroke="${line}" stroke-width="8.6" stroke-linecap="round"/>` +
      `<path d="M24 -4 C40 -2 40 10 22 9 C8 8 -6 9 -14 6" fill="none" stroke="${C.cat}" stroke-width="6" stroke-linecap="round"/>`
    : `<path d="M22 -10 C34 -14 ${30 + sway} -34 ${24 + sway} -42" fill="none" stroke="${line}" stroke-width="8.6" stroke-linecap="round"/>` +
      `<path d="M22 -10 C34 -14 ${30 + sway} -34 ${24 + sway} -42" fill="none" stroke="${C.cat}" stroke-width="6" stroke-linecap="round"/>` +
      `<path d="M${29 + sway * 0.8} -30 L${26 + sway} -40" fill="none" stroke="${dark}" stroke-width="6" stroke-linecap="round"/>`;
  // 体（まるいパン）と、背中のしま
  s += `<path d="M-24 0 C-30 -18 -12 -30 6 -29 C24 -28 33 -16 30 -3 C28 6 -18 7 -24 0 Z" fill="${C.cat}" ${o}/>`;
  s += `<path d="M2 -28 q3 6 0 11 M11 -27 q3 6 0 11 M20 -24 q2.5 5 0 9" fill="none" stroke="${dark}" stroke-width="2.6" stroke-linecap="round"/>`;
  // 光と影：背中に光（左上から）、おなか側に影。胸の白い毛
  s += `<path d="M-23 -3 C-8 2 18 1 30 -5 C29 4 -17 7 -23 -3 Z" fill="${shade(C.cat, -0.25)}" opacity=".55"/>`;
  s += `<ellipse cx="3" cy="-24.5" rx="12" ry="3" fill="#fff" opacity=".3" transform="rotate(-6 3 -24.5)"/>`;
  s += `<ellipse cx="-17" cy="${resting ? -5 : -9}" rx="6.5" ry="5.5" fill="#fff6ea"/>`;
  // 前足（白い足先）。「ちょい」のときは片方をのばす
  s += `<ellipse cx="-17" cy="2" rx="5" ry="3" fill="#fff6ea" ${o}/>`;
  s += `<path d="M-19 1.4 v1.8 M-16 1.2 v1.8" stroke="${line}" stroke-width=".7" stroke-linecap="round"/>`;
  s += p.paw
    ? `<path d="M-14 -8 L-38 6" fill="none" stroke="${line}" stroke-width="7.6" stroke-linecap="round"/>` +
      `<path d="M-14 -8 L-38 6" fill="none" stroke="${C.cat}" stroke-width="5" stroke-linecap="round"/>` +
      `<circle cx="-39" cy="6.5" r="3.6" fill="#fff6ea" ${o}/>`
    : `<ellipse cx="-7" cy="4" rx="5" ry="3" fill="#fff6ea" ${o}/><path d="M-9 3.4 v1.8 M-6 3.2 v1.8" stroke="${line}" stroke-width=".7" stroke-linecap="round"/>`;
  // 頭：耳（内側はピンク）、顔、しま、口のまわりの白
  const hx = -26;
  const hy = resting ? -18 : -26;
  s += `<path d="M${hx - 12} ${hy - 5} L${hx - 10} ${hy - 20} L${hx - 2} ${hy - 10} Z M${hx + 3} ${hy - 10} L${hx + 11} ${hy - 19} L${hx + 12} ${hy - 4} Z" fill="${C.cat}" ${o}/>`;
  s += `<path d="M${hx - 9.5} ${hy - 8} L${hx - 9} ${hy - 15} L${hx - 5} ${hy - 10} Z M${hx + 5} ${hy - 10} L${hx + 9} ${hy - 14} L${hx + 9.5} ${hy - 7} Z" fill="#f2b8a8"/>`;
  s += `<ellipse cx="${hx}" cy="${hy}" rx="13.5" ry="11.5" fill="${C.cat}" ${o}/>`;
  s += `<path d="M${hx - 3} ${hy - 11} l1 4 M${hx} ${hy - 11.5} l0 4.5 M${hx + 3} ${hy - 11} l-1 4" fill="none" stroke="${dark}" stroke-width="1.8" stroke-linecap="round"/>`;
  s += `<ellipse cx="${hx}" cy="${hy + 5}" rx="6.5" ry="4.2" fill="#fff6ea"/>`;
  s += catFace(hx, hy, dark, line);
  const petted = !resting && p.pet !== undefined && p.pet !== null;
  s += resting
    ? `<path d="M${hx - 8} ${hy - 1} q2.5 2.2 5 0 M${hx + 3} ${hy - 1} q2.5 2.2 5 0" fill="none" stroke="${C.ink}" stroke-width="1.4" stroke-linecap="round"/>`
    : petted
      ? `<path d="M${hx - 8} ${hy} q2.5 -2.6 5 0 M${hx + 3} ${hy} q2.5 -2.6 5 0" fill="none" stroke="${C.ink}" stroke-width="1.5" stroke-linecap="round"/>` +
        `<ellipse cx="${hx - 8}" cy="${hy + 3.5}" rx="2.6" ry="1.5" fill="#f4a7a7" opacity=".85"/><ellipse cx="${hx + 8}" cy="${hy + 3.5}" rx="2.6" ry="1.5" fill="#f4a7a7" opacity=".85"/>`
      : [hx - 5, hx + 5]
          .map(
            (ex) =>
              `<ellipse cx="${ex}" cy="${hy - 1}" rx="2.5" ry="3" fill="#d9a62e" stroke="${C.ink}" stroke-width=".7"/>` +
              `<ellipse cx="${ex}" cy="${hy - 0.8}" rx="1.1" ry="2.4" fill="${C.ink}"/>` +
              `<circle cx="${ex + 0.8}" cy="${hy - 2.2}" r=".85" fill="#fff"/>`,
          )
          .join('');
  s += `<path d="M${hx - 1.6} ${hy + 3} L${hx + 1.6} ${hy + 3} L${hx} ${hy + 4.8} Z" fill="#e58a8a"/>`;
  s += `<path d="M${hx - 3} ${hy + 6} q1.5 1.5 3 0 q1.5 1.5 3 0" fill="none" stroke="${line}" stroke-width=".9" stroke-linecap="round"/>`;
  return `<g class="cat" transform="translate(${X} ${Y}) scale(${k})">${s}</g>`;
}

/** 猫を、いまの様子で描く：散らかしに来ている／休んでいる（丸くなって寝る）／部屋がきれいなので休んでいる場所でくつろぐ */
function catAt(room: RoomDef, c: P3 & { paw: boolean; pet?: number | null }, ui: SceneUi): string {
  const resting = c.z < 1e-6 && Math.abs(c.x - room.catRest.x) < 1e-6 && Math.abs(c.y - room.catRest.y) < 1e-6;
  return resting && ui.relax ? relaxCatSvg(c, ui.now) : catSvg(c, resting, ui.now);
}

/**
 * CSS で動かす物の、動きの長さと始まり。描き直すたびに動きが最初に戻らないように、いまの時刻（now）からずらして始める
 * （部屋は、何かが変わったときだけ描き直すので、動きは CSS にまかせる）。lag は、ほかの物とずらす分（ms）
 */
function cssLoop(ms: number, now: number, lag = 0): string {
  return `style="animation-duration:${ms}ms;animation-delay:-${Math.round((now + lag) % ms)}ms"`;
}

/**
 * くつろいでいる猫（部屋がきれいなあいだ、休む場所で）。おなかを見せてごろんとした「へそ天」で、足を上げて、
 * 目を細めている。しっぽがゆっくりゆれて、「Zz」が浮かぶ（どちらも CSS で動かす。src/style.css の .cat-sway・.cat-zz）。
 * 大きさと置く所は、休んでいる猫と同じ（丸くなった猫とだいたい同じ広さに収める）。丸くなった猫とは逆に、顔を右に向ける
 */
function relaxCatSvg(p: P3, now: number): string {
  const [X, Y] = xy(p.x, p.y, p.z);
  const k = CONFIG.cat.size;
  const dark = C.catDark;
  const line = shade(C.cat, -0.42);
  const white = '#fff6ea';
  const o = `stroke="${line}" stroke-width="1.3" stroke-linejoin="round"`;
  /** 太い線（ふちどりつき）。足やしっぽ */
  const limb = (d: string, w: number) =>
    `<path d="${d}" fill="none" stroke="${line}" stroke-width="${w + 2.6}" stroke-linecap="round"/>` + `<path d="${d}" fill="none" stroke="${C.cat}" stroke-width="${w}" stroke-linecap="round"/>`;
  const tailMs = CONFIG.cat.relaxTailMs;
  const zzMs = CONFIG.cat.relaxZzMs;
  let s = '';
  // しっぽ（体の後ろ。床にのばして、根もとを中心にゆっくりゆれる）
  s +=
    `<g transform="translate(25 -5)"><g class="cat-sway" ${cssLoop(tailMs, now)}>` +
    limb('M0 0 C9 1 17 -2 20 -10', 6) +
    `<path d="M17.5 -4.5 L20 -10" fill="none" stroke="${dark}" stroke-width="6" stroke-linecap="round"/>` +
    '</g></g>';
  // 後ろ足（上にのばす。白い足先）
  s += limb('M13 -19 L15 -31', 5.4) + limb('M21 -16 L25 -27', 5.4);
  s += `<ellipse cx="15.3" cy="-32" rx="3.6" ry="3" fill="${white}" ${o}/><ellipse cx="25.4" cy="-28" rx="3.6" ry="3" fill="${white}" ${o}/>`;
  // 体（あおむけ）。床についている背中のしまと、白いおなか
  s += `<path d="M-22 -2 C-26 -16 -10 -26 6 -26 C22 -26 31 -16 29 -4 C27 5 -16 6 -22 -2 Z" fill="${C.cat}" ${o}/>`;
  s += `<path d="M-5 4 q1.5 -4 -.5 -7 M5 4.5 q1.5 -4 -.5 -7 M15 3.5 q1.5 -3.5 -.5 -6" fill="none" stroke="${dark}" stroke-width="2.4" stroke-linecap="round"/>`;
  s += `<path d="M-21 -4 C-8 1 18 0 28 -6 C27 3 -15 6 -21 -4 Z" fill="${shade(C.cat, -0.25)}" opacity=".55"/>`;
  s += `<ellipse cx="5" cy="-14" rx="14" ry="8.5" fill="${white}"/>`;
  s += `<ellipse cx="2" cy="-17" rx="7" ry="2.6" fill="#fff" opacity=".7"/>`;
  // 前足（胸の前で、くの字に曲げる）
  s += limb('M-9 -18 q-1 -8 4 -10', 4.6) + limb('M-2 -21 q1 -7 6 -8', 4.6);
  s += `<circle cx="-4.6" cy="-28.4" r="3" fill="${white}" ${o}/><circle cx="4.2" cy="-29.2" r="3" fill="${white}" ${o}/>`;
  // 頭（少し上を向けて、かたむける）：耳・顔・しま・口のまわりの白・細めた目・ほっぺ・口
  const hx = -25;
  const hy = -13;
  s += `<g transform="rotate(-18 ${hx} ${hy})">`;
  s += `<path d="M${hx - 12} ${hy - 5} L${hx - 10} ${hy - 20} L${hx - 2} ${hy - 10} Z M${hx + 3} ${hy - 10} L${hx + 11} ${hy - 19} L${hx + 12} ${hy - 4} Z" fill="${C.cat}" ${o}/>`;
  s += `<path d="M${hx - 9.5} ${hy - 8} L${hx - 9} ${hy - 15} L${hx - 5} ${hy - 10} Z M${hx + 5} ${hy - 10} L${hx + 9} ${hy - 14} L${hx + 9.5} ${hy - 7} Z" fill="#f2b8a8"/>`;
  s += `<ellipse cx="${hx}" cy="${hy}" rx="13.5" ry="11.5" fill="${C.cat}" ${o}/>`;
  s += `<path d="M${hx - 3} ${hy - 11} l1 4 M${hx} ${hy - 11.5} l0 4.5 M${hx + 3} ${hy - 11} l-1 4" fill="none" stroke="${dark}" stroke-width="1.8" stroke-linecap="round"/>`;
  s += `<ellipse cx="${hx}" cy="${hy + 5}" rx="6.5" ry="4.2" fill="${white}"/>`;
  s += catFace(hx, hy, dark, line);
  s += `<path d="M${hx - 8} ${hy} q2.5 -2.6 5 0 M${hx + 3} ${hy} q2.5 -2.6 5 0" fill="none" stroke="${C.ink}" stroke-width="1.5" stroke-linecap="round"/>`;
  s += `<ellipse cx="${hx - 8}" cy="${hy + 3.5}" rx="2.6" ry="1.5" fill="#f4a7a7" opacity=".75"/><ellipse cx="${hx + 8}" cy="${hy + 3.5}" rx="2.6" ry="1.5" fill="#f4a7a7" opacity=".75"/>`;
  s += `<path d="M${hx - 1.6} ${hy + 3} L${hx + 1.6} ${hy + 3} L${hx} ${hy + 4.8} Z" fill="#e58a8a"/>`;
  s += `<path d="M${hx - 3} ${hy + 6} q1.5 1.8 3 0 q1.5 1.8 3 0" fill="none" stroke="${line}" stroke-width=".9" stroke-linecap="round"/>`;
  s += '</g>';
  // 「Zz」（頭の上に、2つずつ少しずらして浮かぶ。下で、反転しない所に置く）
  // 文字（text）ではなく線で描く（Chromium では、動かす text は毎フレーム SVG 全体の layout が走って重いので）
  const zz = (x: number, y: number, size: number, lag: number) => {
    const w = +(size * 0.5).toFixed(1);
    return `<g transform="translate(${x} ${y})"><g class="cat-zz" ${cssLoop(zzMs, now, lag)}><path d="M0 ${-w} H${w} L0 0 H${w}" fill="none" stroke="${C.ink}" stroke-opacity=".7" stroke-width="${+(size * 0.16).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;
  };
  // 猫は左右を反転して、顔を右に向ける（ゴミ箱は、休む場所の左手前にあることが多くて、顔が隠れるので）。Zz は反転しない
  const zzs = zz(-hx + 2, hy - 24, 10, 0) + zz(-hx + 9, hy - 32, 13, zzMs / 2);
  return `<g class="cat relax" transform="translate(${X} ${Y}) scale(${k})"><g transform="scale(-1 1)">${s}</g>${zzs}</g>`;
}

/**
 * 鳥。小さいので、画面の上の平らな絵で描く（飛ぶ向きで左右を反転）。羽をぱたぱた動かす。
 * 絵は src/view/targets.ts の BIRD_PICTURE の四角に収める（タップで鳥にさわったかを、その四角で決めるので）
 */
function birdSvg(b: P3 & { right: boolean; alpha: number }, now: number): string {
  const [X, Y] = xy(b.x, b.y, b.z);
  const flap = Math.sin(now / 45);
  const sx = b.right ? 1 : -1;
  const line = shade(C.bird, -0.4);
  const o = `stroke="${line}" stroke-width="1" stroke-linejoin="round"`;
  return (
    `<g class="bird" opacity="${b.alpha.toFixed(2)}" transform="translate(${X} ${Y}) scale(${sx} 1)">` +
    // しっぽ
    `<path d="M-10 -1 L-22 -7 L-19 -1.5 L-23 3 Z" fill="${shade(C.bird, -0.2)}" ${o}/>` +
    // 体（しずくの形）と、白いおなか
    `<path d="M-13 0 C-10 -10 8 -13 15 -5 C17 2 8 8 -2 7 C-8 6 -12 4 -13 0 Z" fill="${C.bird}" ${o}/>` +
    `<path d="M-6 5 C0 8 9 6 13 0 C10 -1 2 1 -6 5 Z" fill="#eef5fb"/>` +
    `<ellipse cx="0" cy="-6.5" rx="6" ry="1.8" fill="#fff" opacity=".35"/>` +
    `<path d="M-12 -1 L-20 -4.5 M-12 .5 L-21 1" stroke="${line}" stroke-width=".7" fill="none"/>` +
    // 頭、ほっぺ、目、くちばし
    `<circle cx="11" cy="-7" r="6.6" fill="${C.bird}" ${o}/>` +
    `<path d="M5.2 -9.6 A6.6 6.6 0 0 1 16.8 -10.2 Q11 -11.6 5.2 -9.6 Z" fill="${shade(C.bird, -0.25)}"/>` +
    `<path d="M7.5 -11.2 q2.5 -1.6 5 -1.2" stroke="#fff" stroke-width=".9" stroke-linecap="round" fill="none" opacity=".6"/>` +
    `<ellipse cx="10.5" cy="-4" rx="2.2" ry="1.4" fill="#f4a7a7" opacity=".8"/>` +
    `<circle cx="13" cy="-8.5" r="1.5" fill="${C.ink}"/><circle cx="13.5" cy="-9" r=".5" fill="#fff"/>` +
    `<path d="M16.8 -8.6 L22 -6.6 L16.8 -4.8 Z" fill="#f0a040" stroke="${shade('#f0a040', -0.3)}" stroke-width=".8" stroke-linejoin="round"/>` +
    // 羽（肩を中心に上下にふる）
    `<g transform="rotate(${(-flap * 38).toFixed(1)} 2 -4)"><path d="M3 -4 C-3 -14 -13 -13 -17 -8 C-13 -7 -14 -4 -10 -3 C-7 -1 -2 -1 3 -4 Z" fill="${shade(C.bird, -0.12)}" ${o}/>` +
    `<path d="M-13 -7.5 L-6 -5.5 M-11 -4 L-4 -3.5 M-8 -10 L-2 -6.5" stroke="${line}" stroke-width=".8" fill="none"/>` +
    `<path d="M1 -6 C-3 -11 -9 -11.5 -12 -9.5" stroke="#fff" stroke-width=".9" fill="none" opacity=".45" stroke-linecap="round"/></g>` +
    '</g>'
  );
}

/** ゴミが入ったあと、ゴミ箱がゆれる角度（度）。ゆれていなければ 0 */
export function binWobble(bump: number | null, now: number): number {
  if (bump === null) return 0;
  const u = (now - bump) / CONFIG.feel.binWobbleMs;
  if (u < 0 || u >= 1) return 0;
  return CONFIG.feel.binWobbleDeg * Math.sin(u * Math.PI * 3) * (1 - u);
}

function binSvg(room: RoomDef, hot: boolean, deg: number): string {
  const S = CONFIG.view.unitPx;
  const { x, y, r, h } = room.bin;
  const [X, Y] = xy(x, y, 0);
  const rx = r * S * 1.2247;
  const ry = r * S * 0.7071;
  const H = h * S;
  // ゆれるときは、底の真ん中を軸にかたむける
  const rot = deg ? ` transform="rotate(${deg.toFixed(2)} ${X} ${Y})"` : '';
  if (room.bin.bag) {
    // 落ち葉の袋：自立する布の袋。折り返した口、縦のしわ、左右の持ち手、前の葉っぱのマーク、口からのぞく落ち葉
    const line = shade(C.bag, -0.35);
    const cuff = H * 0.16;
    const folds = [-0.6, -0.2, 0.25, 0.62]
      .map((k) => `M${(X + rx * k).toFixed(1)} ${(Y - H + cuff + 2).toFixed(1)}L${(X + rx * k * 0.95).toFixed(1)} ${(Y - 3).toFixed(1)}`)
      .join('');
    const handle = (sx: number) =>
      `<path d="M${(X + sx * rx * 0.98).toFixed(1)} ${(Y - H + cuff * 0.9).toFixed(1)}c${(sx * 9).toFixed(1)} -2 ${(sx * 9).toFixed(1)} -16 ${(sx * 1).toFixed(1)} -16" stroke="${shade(C.bag, -0.2)}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    const [mx, my] = [X - rx * 0.05, Y - H * 0.45];
    const mark =
      `<path d="M${mx} ${(my + 8).toFixed(1)}Q${(mx - 8).toFixed(1)} ${my.toFixed(1)} ${mx} ${(my - 8).toFixed(1)}Q${(mx + 8).toFixed(1)} ${my.toFixed(1)} ${mx} ${(my + 8).toFixed(1)}Z" fill="#e9f1df" opacity=".9"/>` +
      `<path d="M${mx} ${(my + 10).toFixed(1)}L${mx} ${(my - 5).toFixed(1)}" stroke="${C.bag}" stroke-width="1.2"/>`;
    const peek = ['#e3922f', '#d8642f', '#e8b83a', '#b8442e', '#e3922f']
      .map((c, i) => {
        const px = X + rx * (-0.55 + i * 0.27);
        const py = Y - H - ry * (i % 2 === 0 ? 0.15 : 0.45) - 2;
        return `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="5.5" ry="3" fill="${c}" stroke="${shade(c, -0.35)}" stroke-width=".8" transform="rotate(${(i * 37) % 70 - 35} ${px.toFixed(1)} ${py.toFixed(1)})"/>`;
      })
      .join('');
    return (
      `<g class="bin bag${hot ? ' hot' : ''}"${rot}>` +
      handle(-1) +
      handle(1) +
      `<path d="M${X - rx} ${Y - H}L${X - rx} ${Y}A${rx} ${ry} 0 0 0 ${X + rx} ${Y}L${X + rx} ${Y - H}Z" fill="${C.bag}" stroke="${line}" stroke-width="1"/>` +
      `<path d="${folds}" stroke="${shade(C.bag, -0.15)}" stroke-width="1.3" fill="none" stroke-linecap="round"/>` +
      `<path d="M${X - rx} ${Y - H}L${X - rx} ${Y - H + cuff}A${rx} ${ry} 0 0 0 ${X + rx} ${Y - H + cuff}L${X + rx} ${Y - H}Z" fill="${shade(C.bag, 0.18)}" stroke="${line}" stroke-width="1"/>` +
      mark +
      `<ellipse class="rim" cx="${X}" cy="${Y - H}" rx="${rx}" ry="${ry}" fill="${shade(C.bag, 0.3)}" stroke="${line}" stroke-width="1"/>` +
      `<ellipse cx="${X}" cy="${Y - H}" rx="${rx * 0.86}" ry="${ry * 0.8}" fill="#6a4a2e"/>` +
      peek +
      '</g>'
    );
  }
  return (
    `<g class="bin${hot ? ' hot' : ''}"${rot}>` +
    `<rect x="${X - rx}" y="${Y - H}" width="${rx * 2}" height="${H}" fill="${C.bin}"/>` +
    `<ellipse cx="${X}" cy="${Y}" rx="${rx}" ry="${ry}" fill="${C.bin}"/>` +
    `<ellipse class="rim" cx="${X}" cy="${Y - H}" rx="${rx}" ry="${ry}" fill="#b5bcc4"/>` +
    `<ellipse cx="${X}" cy="${Y - H}" rx="${rx * 0.8}" ry="${ry * 0.8}" fill="#5d656e"/>` +
    '</g>'
  );
}

/** 描く物 1 つ。box は重なり順を決めるための箱、layer は箱が重なってしまったときの順（大きいほど手前） */
export interface Drawable {
  box: Box;
  layer: number;
  svg: string;
}

const COS30 = Math.cos(Math.PI / 6);

function screenRect(b: Box): [number, number, number, number] {
  const S = CONFIG.view.unitPx;
  return [(b.x0 - b.y1) * S * COS30, (b.x1 - b.y0) * S * COS30, (b.x0 + b.y0) * S * 0.5 - b.z1 * S, (b.x1 + b.y1) * S * 0.5 - b.z0 * S];
}

/** a を b より先に（奥に）描くか。x・y・z のどれかで離れていれば、小さい方・低い方が奥。離れていなければ layer で決める */
function drawBefore(a: Drawable, b: Drawable): boolean | null {
  const e = 1e-6;
  const A = a.box;
  const B = b.box;
  if (A.x1 <= B.x0 + e) return true;
  if (B.x1 <= A.x0 + e) return false;
  if (A.y1 <= B.y0 + e) return true;
  if (B.y1 <= A.y0 + e) return false;
  if (A.z1 <= B.z0 + e) return true;
  if (B.z1 <= A.z0 + e) return false;
  return a.layer === b.layer ? null : a.layer < b.layer;
}

/** 奥から手前の順に並べる（画面の上で重なる物どうしだけ比べる） */
export function sortDrawables<T extends Drawable>(ds: readonly T[]): T[] {
  const n = ds.length;
  const rects = ds.map((d) => screenRect(d.box));
  const next: number[][] = ds.map(() => []);
  const indeg = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = rects[i] as [number, number, number, number];
      const b = rects[j] as [number, number, number, number];
      if (a[1] <= b[0] || b[1] <= a[0] || a[3] <= b[2] || b[3] <= a[2]) continue;
      const r = drawBefore(ds[i] as T, ds[j] as T);
      if (r === null) continue;
      const [from, to] = r ? [i, j] : [j, i];
      (next[from] as number[]).push(to);
      indeg[to] = (indeg[to] ?? 0) + 1;
    }
  }
  const key = (i: number) => {
    const d = ds[i] as T;
    return d.layer * 1000 + d.box.x0 + d.box.y0 + d.box.z0;
  };
  const done = new Array<boolean>(n).fill(false);
  const out: T[] = [];
  for (let k = 0; k < n; k++) {
    // 先に描くべき物が残っていない物のうち、いちばん奥の物。順番がぐるっと回ってしまったら、残りのいちばん奥の物
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (pick < 0 || key(i) < key(pick))) pick = i;
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || key(i) < key(pick))) pick = i;
    done[pick] = true;
    out.push(ds[pick] as T);
    for (const j of next[pick] as number[]) indeg[j] = (indeg[j] ?? 0) - 1;
  }
  return out;
}

function floorItems(room: RoomDef, s: RoomState, ui: SceneUi): Drawable[] {
  const out: Drawable[] = [];
  const dragId = ui.drag?.id ?? null;
  for (const [id, p] of Object.entries(s.floor)) {
    if (id === dragId) continue;
    const cls = `item${ui.selected === id ? ' sel' : ''}`;
    const anim = ui.anims.get(id);
    const falling = anim?.kind === 'fall' && ui.now < anim.start + anim.dur ? anim : null;
    // たたんだ直後は、ポンと弾む
    const pop = popMotion(anim, ui.now);
    const lift = settleLift(anim, ui.now) + pop.lift + (ui.selected === id ? 0.15 : 0);
    // 落ちている途中：落ちる前の向きのまま、床（か山の上）へ（落ちきったら床の向き）
    let pose: Pose = { ...floorPose(room, s, id, p), z: p.z + lift };
    if (falling) {
      const u = Math.max(0, (ui.now - falling.start) / falling.dur);
      const f = falling.from;
      pose = { x: f.x + (p.x - f.x) * u, y: f.y + (p.y - f.y) * u, z: p.z + (f.z - p.z) * (1 - u * u), face: f.face, lying: f.lying, ...(f.spread ? { spread: true } : {}) };
    }
    // 影は床にじかに置いた物だけ（山の上の物の影は、下の物にかからないように描かない）
    const ground = p.z < 0.02;
    const t = s.trash[id];
    if (t) {
      const shadow = t.kind === 'paper' && ground ? floorShadow(pose.x, pose.y, t.r) : '';
      out.push({
        box: boxAt(pose.x, pose.y, pose.z, trashExtent(t, p.turn)),
        layer: 1,
        svg: shadow + `<g class="${cls}" data-id="${id}" data-at="floor">${trashSvg(t, pose.x, pose.y, pose.z, p.turn)}</g>`,
      });
      continue;
    }
    const it = itemOf(room, id);
    if (!it) continue;
    const ext = extentOf(room.shapes[it.shape], pose);
    const shadow = ground ? floorShadow(pose.x, pose.y, Math.max(ext[0], ext[1]) * 0.42) : '';
    out.push({
      box: boxAt(pose.x, pose.y, pose.z, ext),
      layer: 1,
      svg: shadow + `<g class="${cls}" data-id="${id}" data-at="floor"${popTransform(pose, pop.scale)}>${itemSvg(room, it, pose)}</g>`,
    });
  }
  return out;
}

function scene(room: RoomDef, s: RoomState, ui: SceneUi): Drawable[] {
  const b = room.bookshelf;
  const t = room.toyShelf;
  const m = room.mugShelf;
  const f = room.sofa;
  const ws = room.windowsill;
  const k = room.clothShelf;
  const bin = room.bin;
  const binHot = ui.drag?.target.kind === 'bin' && ui.drag.target.ok;
  const c = ui.cat;
  // 家具は、その部屋にある物だけ（並びは変えない。重なり順の決め方が、この並びにもよるので）
  const ds: Drawable[] = [];
  if (ws) {
    const sill = sillRange(room);
    const plantTop = Math.max(sill.z, ...spotsOf(room).filter((sp) => sp.kind === 'plant').map((sp) => sp.z1));
    ds.push({ box: { x0: sill.x0, y0: 0, z0: sill.z - ws.board, x1: sill.x1, y1: ws.depth, z1: plantTop }, layer: 0, svg: windowsill(room, ws, s, ui) });
  }
  if (k) ds.push({ box: { x0: k.x0, y0: 0, z0: 0, x1: k.x1, y1: k.depth, z1: k.height }, layer: 0, svg: cubby(room, s, ui, k, 'cloth', C.cloth, C.clothBack) });
  if (b) ds.push({ box: { x0: 0, y0: b.y0, z0: 0, x1: b.depth, y1: b.y1, z1: b.height }, layer: 0, svg: bookshelf(room, b, s, ui) });
  if (t) ds.push({ box: { x0: t.x0, y0: 0, z0: 0, x1: t.x1, y1: t.depth, z1: t.height }, layer: 0, svg: cubby(room, s, ui, t, 'toy', C.toy, C.toyBack) });
  if (m) ds.push({ box: { x0: m.x0, y0: 0, z0: m.z - 0.15, x1: m.x1, y1: m.depth, z1: m.z + m.board * 2 + m.gap + 0.15 }, layer: 0, svg: mugShelf(room, m, s, ui) });
  if (f) ds.push({ box: { x0: 0, y0: f.y0, z0: 0, x1: f.depth, y1: f.y1, z1: f.backH }, layer: 0, svg: sofa(room, f, s, ui) });
  const br = room.brickStand;
  if (br) ds.push({ box: { x0: 0, y0: br.y0, z0: 0, x1: br.depth, y1: br.y1, z1: br.height + room.shapes.bigPot.h }, layer: 0, svg: brickStand(room, br, s, ui) });
  const ps = room.plantStand;
  if (ps) ds.push({ box: { x0: ps.x0, y0: 0, z0: 0, x1: ps.x1, y1: ps.depth, z1: ps.topZ + room.shapes.smallPot.h }, layer: 0, svg: plantStand(room, ps, s, ui) });
  // キッチン
  const cb = room.cupboard;
  if (cb) ds.push({ box: { x0: 0, y0: cb.y0, z0: 0, x1: cb.depth, y1: cb.y1, z1: cb.height }, layer: 0, svg: cupboard(room, cb, s, ui) });
  const co = room.counter;
  if (co) ds.push({ box: { x0: co.x0, y0: 0, z0: 0, x1: co.x1, y1: co.depth, z1: co.height + BURNER_H + room.shapes.pot.h }, layer: 0, svg: counter(room, co, s, ui) });
  const sr = room.spiceRack;
  if (sr) ds.push({ box: { x0: sr.x0, y0: 0, z0: sr.z - 0.15, x1: sr.x1, y1: sr.depth, z1: sr.z + sr.rows * (sr.board + sr.gap) + sr.board + 0.15 }, layer: 0, svg: spiceRack(room, sr, s, ui) });
  // 寝室
  const bed0 = room.bed;
  if (bed0) ds.push({ box: { x0: 0, y0: bed0.y0 - 0.04, z0: 0, x1: bed0.length, y1: bed0.y1 + 0.1, z1: bed0.headH }, layer: 0, svg: bed(room, bed0, s, ui) });
  const cl = room.closet;
  if (cl) ds.push({ box: { x0: cl.x0, y0: 0, z0: 0, x1: cl.x1, y1: cl.depth, z1: cl.height }, layer: 0, svg: closet(room, cl, s, ui) });
  const hk = room.hooks;
  if (hk) {
    const bagH = Math.max(0, ...room.items.filter((it) => room.shapes[it.shape].kind === 'bag').map((it) => room.shapes[it.shape].h));
    ds.push({ box: { x0: 0, y0: hk.y0, z0: hk.z - bagH - 0.1, x1: HOOK_OUT * 2, y1: hk.y1, z1: hk.z + 0.15 }, layer: 0, svg: hooksSvg(room, hk, s, ui) });
  }
  ds.push(
    { box: { x0: bin.x - bin.r, y0: bin.y - bin.r, z0: 0, x1: bin.x + bin.r, y1: bin.y + bin.r, z1: bin.h }, layer: 0, svg: binSvg(room, binHot, binWobble(ui.binBump, ui.now)) },
    ...floorItems(room, s, ui),
    {
      box: { x0: c.x + CAT_BODY.x0, y0: c.y + CAT_BODY.y0, z0: c.z, x1: c.x + CAT_BODY.x1, y1: c.y + CAT_BODY.y1, z1: c.z + CAT_BODY.h },
      layer: 2,
      svg: catAt(room, c, ui),
    },
  );
  const bd = ui.bird;
  if (bd) ds.push({ box: { x0: bd.x - 0.2, y0: bd.y - 0.2, z0: bd.z, x1: bd.x + 0.2, y1: bd.y + 0.2, z1: bd.z + 0.3 }, layer: 2, svg: birdSvg(bd, ui.now) });
  return ds;
}

/** 水たまりの色。fill は液体、edge はふち、alpha は全体の濃さ、shine は光の濃さ */
const LIQUID = {
  water: { fill: '#b4ddf4', edge: '#80bfe4', alpha: 0.8, shine: 0.85 },
  soy: { fill: '#5b3519', edge: '#3b210d', alpha: 0.88, shine: 0.45 },
} as const;

/**
 * 床の水たまり（こぼれた水・しょうゆ）。濡れている小さいマスを、マスより少し大きい楕円にして重ねる（ふちが丸く、液体らしく見える）。
 * 家具や物より先に描く（物が水たまりの上に乗って見える）。こぼれたばかりの水たまりは、真ん中から広がる
 */
function spillsSvg(s: RoomState, ui: SceneUi): string {
  if (!s.spills) return '';
  const S = CONFIG.view.unitPx;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  let out = '';
  for (const [id, sp] of Object.entries(s.spills)) {
    const born = ui.spillGrow?.get(id);
    const u = born === undefined ? 1 : Math.min(1, (ui.now - born) / CONFIG.spill.growMs);
    if (u <= 0) continue;
    const col = LIQUID[sp.liquid];
    const rx = r1(sp.c * S * 1.2247 * 0.8);
    const ry = r1(sp.c * S * 0.7071 * 0.8);
    let d = '';
    for (let k = 0; k < sp.wet.length; k++) {
      if (sp.wet.charCodeAt(k) !== 49) continue;
      const p = cellCenter(sp, k);
      const [X, Y] = project(p.x, p.y, 0);
      d += `M${r1(X - rx)} ${r1(Y)}a${rx} ${ry} 0 1 0 ${r1(rx * 2)} 0a${rx} ${ry} 0 1 0 ${r1(-rx * 2)} 0`;
    }
    // 光：水たまりの真ん中の少し奥に、細長い光を2つ（そこがまだ濡れているときだけ）
    const half = (sp.n * sp.c) / 2;
    const [cx, cy] = [sp.x + half, sp.y + half];
    const wetAt = (x: number, y: number) => {
      const i = Math.floor((x - sp.x) / sp.c);
      const j = Math.floor((y - sp.y) / sp.c);
      return i >= 0 && j >= 0 && i < sp.n && j < sp.n && sp.wet.charCodeAt(j * sp.n + i) === 49;
    };
    let shine = '';
    for (const [dx, dy, w] of [
      [-0.22, -0.05, 0.2],
      [0.02, -0.2, 0.09],
    ] as const) {
      if (!wetAt(cx + dx - w * 0.6, cy + dy) || !wetAt(cx + dx + w * 0.6, cy + dy)) continue;
      const [X, Y] = project(cx + dx, cy + dy, 0);
      shine += `<ellipse cx="${r1(X)}" cy="${r1(Y)}" rx="${r1(w * S)}" ry="${r1(w * S * 0.28)}" fill="#fff" opacity="${col.shine}"/>`;
    }
    const e = 1 - (1 - u) * (1 - u);
    const [GX, GY] = project(cx, cy, 0);
    const grow = u < 1 ? ` transform="translate(${r1(GX)} ${r1(GY)}) scale(${(0.25 + 0.75 * e).toFixed(3)}) translate(${r1(-GX)} ${r1(-GY)})"` : '';
    out += `<g class="spill" opacity="${(col.alpha * Math.min(1, u * 2)).toFixed(2)}"${grow}><path d="${d}" fill="${col.edge}" stroke="${col.edge}" stroke-width="2.6"/><path d="${d}" fill="${col.fill}"/>${shine}</g>`;
  }
  return out;
}

/** 拭き終わった水たまりの所で、ピカッと光る（星が3つ、少しずつずれて） */
function shinesSvg(ui: SceneUi): string {
  let out = '';
  for (const sh of ui.shines ?? []) {
    const u = (ui.now - sh.start) / CONFIG.spill.shineMs;
    if (u < 0 || u > 1) continue;
    for (const [dx, dy, size, lag] of [
      [0, -4, 11, 0],
      [-16, 4, 7, 0.15],
      [15, 6, 8, 0.25],
    ] as const) {
      const v = (u - lag) / (1 - lag);
      if (v <= 0 || v >= 1) continue;
      const r = size * Math.sin(Math.PI * v);
      const X = sh.X + dx;
      const Y = sh.Y + dy;
      out += `<path class="spark" d="M${X} ${Y - r} L${X + r * 0.3} ${Y - r * 0.3} L${X + r} ${Y} L${X + r * 0.3} ${Y + r * 0.3} L${X} ${Y + r} L${X - r * 0.3} ${Y + r * 0.3} L${X - r} ${Y} L${X - r * 0.3} ${Y - r * 0.3} Z"/>`;
    }
  }
  return out;
}

/** 床の影（家具や物より先に描く） */
function shadows(room: RoomDef, ui: SceneUi): string {
  let out = floorShadow(room.bin.x, room.bin.y, room.bin.r * 1.1);
  if (ui.cat.z < 0.05) out += floorShadow(ui.cat.x - 0.1 * CONFIG.cat.size, ui.cat.y + 0.1 * CONFIG.cat.size, 0.72 * CONFIG.cat.size);
  if (ui.bird) out += `<g opacity="${(ui.bird.alpha * 0.8).toFixed(2)}">${floorShadow(ui.bird.x, ui.bird.y, 0.22)}</g>`;
  return out;
}

/**
 * なでた猫の頭の上に浮かぶハート（なでてから pet ms）。ふくらんで出て、上へ浮かびながら消える（CONFIG.cat.heartMs）。
 * 文字ではなく線で描く
 */
function heartSvg(c: P3, pet: number): string {
  const u = pet / CONFIG.cat.heartMs;
  if (u < 0 || u >= 1) return '';
  const k = CONFIG.cat.size;
  const [X, Y] = xy(c.x, c.y, c.z);
  // 頭（catSvg の hx, hy = -26, -26）の上
  const hx = X - 26 * k;
  const hy = Y - 50 * k - 16 * u;
  const grow = Math.min(1, u / 0.18);
  const scale = 0.6 + 0.5 * grow - 0.1 * Math.max(0, (u - 0.18) / 0.82);
  const alpha = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4;
  return (
    `<g class="heart" opacity="${alpha.toFixed(2)}" transform="translate(${hx.toFixed(1)} ${hy.toFixed(1)}) scale(${scale.toFixed(3)})">` +
    `<path d="M0 6 C-8 0 -9 -5 -5.5 -7.5 C-3 -9 0 -7.5 0 -5 C0 -7.5 3 -9 5.5 -7.5 C9 -5 8 0 0 6 Z" fill="#f07b93" stroke="#c4506a" stroke-width="1.2" stroke-linejoin="round"/>` +
    `<path d="M-5 -4.5 q1 -1.6 2.6 -1.4" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.2" stroke-linecap="round"/>` +
    '</g>'
  );
}

/** 「ちょい」「ちゅん」「ひゅう」。ほかの物に隠れないように、いちばん上に描く */
function labels(room: RoomDef, ui: SceneUi): string {
  let out = '';
  const t = room.outdoor?.tree;
  if (ui.wind && t && ui.now >= ui.wind.start && ui.now < ui.wind.start + 1100) {
    // 木の枝葉の右（家の外壁の上）に出す。枝葉の上だと、色が近くて読みにくいので
    const [cx, cy] = xy(t.x, t.y, t.trunkH);
    const R = t.crown * CONFIG.view.unitPx;
    out += `<text x="${(cx + R * 1.3).toFixed(1)}" y="${(cy - R * 0.55).toFixed(1)}" class="chui" text-anchor="start">ひゅう</text>`;
  }
  if (ui.cat.paw) {
    const [tx, ty] = xy(ui.cat.x, ui.cat.y, ui.cat.z + CAT_H + 0.6);
    out += `<text x="${tx}" y="${ty}" class="chui" text-anchor="middle">ちょい</text>`;
  }
  if (ui.cat.pet !== undefined && ui.cat.pet !== null) out += heartSvg(ui.cat, ui.cat.pet);
  if (ui.bird?.peep) {
    const [tx, ty] = xy(ui.bird.x, ui.bird.y, ui.bird.z + 0.9);
    out += `<text x="${tx}" y="${ty}" class="chui" text-anchor="middle">ちゅん</text>`;
  }
  return out;
}

function dragSvg(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const d = ui.drag;
  if (!d) return '';
  const lift = d.lift;
  const t = s.trash[d.id];
  let inner = '';
  if (t) inner = trashSvg(t, 0, 0, 0, false);
  else {
    const it = itemOf(room, d.id);
    const spread = isSpread(s, d.id) ? { spread: true } : {};
    if (it) inner = itemSvg(room, it, { x: 0, y: 0, z: 0, face: it.shape === 'book' || it.shape === 'cushion' ? 'x' : 'y', lying: false, ...spread });
  }
  return `<g class="dragging" transform="translate(${d.X.toFixed(1)} ${(d.Y - lift).toFixed(1)})">${inner}</g>`;
}

function sparkles(room: RoomDef, ui: SceneUi): string {
  if (ui.cleanAt === null) return '';
  const u = (ui.now - ui.cleanAt) / 1400;
  if (u < 0 || u > 1) return '';
  const b = room.bookshelf;
  const t = room.toyShelf;
  const m = room.mugShelf;
  const f = room.sofa;
  const ws = room.windowsill;
  const cs = room.clothShelf;
  // 光らせる所（その部屋にある家具の前）
  const spots: [number, number, number][] = [];
  if (b) spots.push([b.depth, b.y0 + 1.0, Math.min(4.0, b.height * 0.75)], [b.depth, b.y1 - 1.2, Math.min(1.8, b.height * 0.4)]);
  if (t) spots.push([(t.x0 + t.x1) / 2, t.depth, t.height * 0.7]);
  if (m) spots.push([(m.x0 + m.x1) / 2, m.depth, m.z + m.gap]);
  if (f) spots.push([f.depth, (f.y0 + f.y1) / 2, f.backH]);
  spots.push([(room.window.x0 + room.window.x1) / 2, ws?.depth ?? 0.1, room.window.z0 + 0.5]);
  if (cs) spots.push([(cs.x0 + cs.x1) / 2, cs.depth, cs.height * 0.7]);
  const br = room.brickStand;
  if (br) spots.push([br.depth, (br.y0 + br.y1) / 2, br.height + 1.0]);
  const ps = room.plantStand;
  if (ps) spots.push([(ps.x0 + ps.x1) / 2, ps.depth, ps.topZ]);
  const cb = room.cupboard;
  if (cb) spots.push([cb.depth, cb.y0 + 0.8, cb.height * 0.8], [cb.depth, cb.y1 - 0.8, cb.height * 0.35]);
  const co = room.counter;
  if (co) spots.push([(co.stove.x0 + co.stove.x1) / 2, co.depth, co.height + 0.4], [(co.basket.x0 + co.basket.x1) / 2, co.depth, co.height + 0.3]);
  const sr = room.spiceRack;
  if (sr) spots.push([(sr.x0 + sr.x1) / 2, sr.depth, sr.z + sr.gap]);
  const bd = room.bed;
  if (bd) spots.push([(bd.duvetX0 + bd.length) / 2, bd.y1, bd.mattressZ + 0.4]);
  const cl = room.closet;
  if (cl) spots.push([(cl.x0 + cl.x1) / 2, cl.depth, cl.railZ - 0.6]);
  const k = Math.sin(Math.PI * u);
  return spots
    .map(([x, y, z], i) => {
      const [X, Y] = project(x, y, z);
      const r = (6 + (i % 2) * 3) * k;
      return `<path class="spark" d="M${X} ${Y - r} L${X + r * 0.3} ${Y - r * 0.3} L${X + r} ${Y} L${X + r * 0.3} ${Y + r * 0.3} L${X} ${Y + r} L${X - r * 0.3} ${Y + r * 0.3} L${X - r} ${Y} L${X - r * 0.3} ${Y - r * 0.3} Z"/>`;
    })
    .join('');
}

/** 風（庭）：流れていく風の線と、枝から離れて舞っている落ち葉。舞っている物はほかの物より上にあるので、上に描く */
function windSvg(room: RoomDef, ui: SceneUi): string {
  const plan = ui.wind;
  if (!plan) return '';
  const strength = windStrength(plan, ui.now);
  let out = '';
  if (strength > 0) {
    const S = CONFIG.view.unitPx;
    const { w, d } = room.size;
    let lines = '';
    for (let i = 0; i < 4; i++) {
      // 左の奥から右の手前へ流れる。1本ずつずらす
      const u = ((ui.now - plan.start) / 1600 + i * 0.27) % 1;
      const [X, Y] = xy(w * (0.15 + u * 0.7), d * (0.25 + 0.15 * i), 1.4 + 0.5 * (i % 2));
      const L = (0.9 + 0.3 * (i % 2)) * S;
      lines += `M${(X - L).toFixed(1)} ${Y}q${(L * 0.5).toFixed(1)} -8 ${L.toFixed(1)} 0t${L.toFixed(1)} 0`;
    }
    out += `<path class="wind" d="${lines}" stroke="#ffffff" stroke-width="2.2" fill="none" stroke-linecap="round" opacity="${(0.75 * strength).toFixed(2)}"/>`;
  }
  for (const st of plan.steps) {
    const p = leafInAir(st, ui.now, CONFIG.wind.sway);
    if (p) out += `<g class="airleaf">${trashSvg(st.trash, p.x, p.y, p.z, st.to.turn, p.flip)}</g>`;
  }
  return out;
}

/**
 * ゴミ箱に吸い込まれていくゴミ。離した所からゴミ箱の口まで弧をえがいて飛んで、口に入りながら小さく・薄くなる。
 * 飛んでいるあいだはほかの物より上にあるので、いちばん上に描く
 */
function tossSvg(room: RoomDef, ui: SceneUi): string {
  if (ui.tosses.length === 0) return '';
  const bin = room.bin;
  const [mx, my] = xy(bin.x, bin.y, bin.h);
  let out = '';
  for (const t of ui.tosses) {
    const u = (ui.now - t.start) / t.dur;
    if (u < 0 || u >= 1) continue;
    const e = 1 - (1 - u) * (1 - u); // はじめ速く、口の近くでゆっくり
    const arc = Math.sin(Math.PI * u) * Math.min(60, 18 + Math.abs(t.from.X - mx) * 0.25);
    const X = t.from.X + (mx - t.from.X) * e;
    const Y = t.from.Y + (my - t.from.Y) * e - arc;
    const scale = 1 - 0.5 * e;
    const alpha = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
    out += `<g class="dragging" opacity="${alpha.toFixed(2)}" transform="translate(${X.toFixed(1)} ${Y.toFixed(1)}) scale(${scale.toFixed(3)})">${trashSvg(t.trash, 0, 0, 0, false)}</g>`;
  }
  return out;
}

/**
 * 持ち主の部屋に戻っていく、よその部屋の物。離した所から部屋ボタンのほうへ、少し弧をえがいて飛んで、小さく・薄くなる。
 * 部屋ボタンは部屋の絵の外（上）にあるので、絵のはしで見えなくなる
 */
function homingSvg(room: RoomDef, ui: SceneUi): string {
  let out = '';
  for (const h of ui.homing ?? []) {
    const u = (ui.now - h.start) / h.dur;
    if (u < 0 || u >= 1) continue;
    const e = u * u * (3 - 2 * u);
    const arc = Math.sin(Math.PI * u) * 24;
    const X = h.from.X + (h.to.X - h.from.X) * e;
    const Y = h.from.Y + (h.to.Y - h.from.Y) * e - arc;
    const scale = 1 - 0.6 * e;
    const alpha = u < 0.75 ? 1 : 1 - (u - 0.75) / 0.25;
    const face = h.item.shape === 'book' || h.item.shape === 'cushion' ? 'x' : 'y';
    out += `<g class="dragging" opacity="${alpha.toFixed(2)}" transform="translate(${X.toFixed(1)} ${Y.toFixed(1)}) scale(${scale.toFixed(3)})">${itemSvg(room, h.item, { x: 0, y: 0, z: 0, face, lying: false })}</g>`;
  }
  return out;
}

export function renderScene(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const svg =
    `<g class="static">${room.outdoor ? gardenStatic(room) + treeSvg(room, ui) : staticRoom(room)}${spillsSvg(s, ui)}${shadows(room, ui)}</g>` +
    sortDrawables(scene(room, s, ui))
      .map((d) => d.svg)
      .join('') +
    windSvg(room, ui) +
    sparkles(room, ui) +
    shinesSvg(ui) +
    labels(room, ui) +
    tossSvg(room, ui) +
    homingSvg(room, ui) +
    dragSvg(room, s, ui);
  return CONFIG.look.sticker ? sticker(svg) : svg;
}
