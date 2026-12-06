import { CONFIG } from '../config';
import { CAT_H, itemOf, sillRange, spotOf, spotsOf, toyCell } from '../data/room';
import { project } from '../iso/project';
import type { P3 } from '../state/cat';
import { BOOK_INSET, boxAt, CAT_BODY, extentOf, floorPose, innerRange, insertBook, rowSlots, trashExtent, type Box } from '../state/room';
import type { Pose, RoomDef, RoomState, Spot, TrashDef } from '../types';
import { FLOOR_THICK } from './layout';
import { box, flatCircle, floorShadow, poly, rectX, rectY, shade, xy } from './iso-svg';
import { ghostItem, itemSvg, trashSvg } from './items';
import type { Target } from './targets';

/** 部屋を SVG の文字列にする。状態は変えない */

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
  cat: P3 & { paw: boolean };
  bird: (P3 & { right: boolean; alpha: number; peep: boolean }) | null;
  anims: ReadonlyMap<string, Anim>;
  /** 部屋がきれいになった時刻（きらっと光らせる） */
  cleanAt: number | null;
  /** ゴミ箱に吸い込まれている途中のゴミ */
  tosses: readonly Toss[];
  /** 最後にゴミがゴミ箱に入った時刻（ゴミ箱をゆらす） */
  binBump: number | null;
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
  wicker: '#c9a46a',
  bin: '#8a939d',
  cat: '#f0a95c',
  catDark: '#e39b4c',
  bird: '#5b9bd5',
  ink: '#3d342c',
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
  s += poly([[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0]], C.floor);
  for (let i = 1; i < w; i++) {
    const [x1, y1] = xy(i, 0, 0);
    const [x2, y2] = xy(i, d, 0);
    s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.plank}" stroke-width="1.5"/>`;
  }
  s += rectX(0, 0, d, 0, h, C.wallL);
  s += rectY(0, 0, w, 0, h, C.wallR);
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

/** しまってある物 1 つ */
function storedItem(room: RoomDef, ui: SceneUi, id: string, pose: Pose, at: 'shelf' | 'spot'): string {
  const it = itemOf(room, id);
  if (!it) return '';
  const a = ui.anims.get(id);
  const pop = popMotion(a, ui.now);
  const z = pose.z + settleLift(a, ui.now) + pop.lift;
  const cls = `item${ui.selected === id ? ' sel' : ''}`;
  let tf = '';
  if (pop.scale !== 1) {
    const [X, Y] = xy(pose.x, pose.y, z);
    const k = pop.scale.toFixed(3);
    tf = ` transform="translate(${X} ${Y}) scale(${k}) translate(${-X} ${-Y})"`;
  }
  return `<g class="${cls}" data-id="${id}" data-at="${at}"${tf}>${itemSvg(room, it, { ...pose, z })}</g>`;
}

/** 本棚と、その中の本 */
function bookshelf(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const sh = room.bookshelf;
  const book = room.shapes.book;
  const [a, b] = innerRange(room);
  const front = sh.depth - BOOK_INSET;
  const drag = ui.drag;
  let out = '';
  out += box(0, sh.y0, 0, 0.1, sh.y1 - sh.y0, sh.height, C.woodBack);
  out += box(0, sh.y0, 0, sh.depth, sh.side, sh.height, C.wood);

  sh.levels.forEach((lv, li) => {
    out += box(0, sh.y0, lv.z - sh.board, sh.depth, sh.y1 - sh.y0, sh.board, C.wood);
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
  out += box(0, sh.y0, sh.height - sh.board, sh.depth, sh.y1 - sh.y0, sh.board, C.wood);
  out += box(0, sh.y1 - sh.side, 0, sh.depth, sh.side, sh.height, C.wood);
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
  if (sp.kind === 'plant') return flatCircle(sp.x, sp.y, sp.z + 0.01, (room.shapes.plant.w / 2) * 0.8, 'none', cls);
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
  const pose: Pose = { x: sp.x, y: sp.y, z: sp.z, face: sp.face, lying: false };
  const hot = !!drag && drag.target.kind === 'spot' && drag.target.spot === sp.id && drag.target.ok;
  if (held && held !== drag?.id) return storedItem(room, ui, held, pose, 'spot');
  const dragged = drag ? itemOf(room, drag.id) : undefined;
  return freeMark(room, sp, hot) + (hot && dragged ? ghostItem(room, dragged, pose) : '');
}

/** おもちゃ棚。奥の板 → 列ごとに（左の板、下から段の板と中身、上の板）→ 右の板 */
function toyShelf(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const t = room.toyShelf;
  const cell = toyCell(room);
  let out = box(t.x0, 0, 0, t.x1 - t.x0, t.back, t.height, C.toyBack);
  for (let c = 0; c < t.cols; c++) {
    const px = t.x0 + c * (cell.w + t.side);
    out += box(px, 0, 0, t.side, t.depth, t.height, C.toy);
    const cx = px + t.side;
    for (let r = 0; r < t.rows; r++) {
      out += box(cx, 0, r * (cell.h + t.board), cell.w, t.depth, t.board, C.toy);
      const sp = spotOf(room, `toy${r * t.cols + c + 1}`);
      if (sp) out += spotContent(room, s, ui, sp);
    }
    out += box(cx, 0, t.height - t.board, cell.w, t.depth, t.board, C.toy);
  }
  out += box(t.x1 - t.side, 0, 0, t.side, t.depth, t.height, C.toy);
  return out;
}

/** 壁にかけたマグの棚（背板と2枚の板。横の板はつけない。マグが隠れないように） */
function mugShelf(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const m = room.mugShelf;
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
function sofa(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const f = room.sofa;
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
function windowsill(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const ws = room.windowsill;
  const w = sillRange(room);
  let out = box(w.x0, 0, w.z - ws.board, w.x1 - w.x0, ws.depth, ws.board, C.base);
  for (const sp of spotsOf(room)
    .filter((x) => x.kind === 'plant')
    .sort((a, b) => a.x - b.x))
    out += spotContent(room, s, ui, sp);
  return out;
}

/**
 * 洗濯かご。底 → 奥と左の壁 → 中の服（左から）→ 右と前の網（縁と細い棒）。
 * 前と右を網にして、中の服が見えるようにする
 */
function basket(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const { x0, x1, depth: d, height: h, wall: t } = room.basket;
  const bar = 0.045;
  let out = box(x0, 0, 0, x1 - x0, d, t, C.wicker);
  out += box(x0, 0, 0, x1 - x0, t, h, C.wicker);
  out += box(x0, 0, 0, t, d, h, C.wicker);
  for (const sp of spotsOf(room)
    .filter((x) => x.kind === 'cloth')
    .sort((a, b) => a.x - b.x))
    out += spotContent(room, s, ui, sp);
  // 右の網（奥から手前へ）
  for (let y = t + 0.2; y < d - t - 0.05; y += 0.24) out += box(x1 - t, y, t, t, bar, h - t, C.wicker);
  out += box(x1 - t, 0, h * 0.5 - 0.02, t, d, 0.04, C.wicker);
  out += box(x1 - t, 0, h - 0.05, t, d, 0.05, C.wicker);
  // 前の網（左から右へ）
  for (let x = x0 + 0.2; x < x1 - t - 0.05; x += 0.26) out += box(x, d - t, t, bar, t, h - t, C.wicker);
  out += box(x1 - t, d - t, 0, t, t, h, C.wicker);
  out += box(x0, d - t, h * 0.5 - 0.02, x1 - x0, t, 0.04, C.wicker);
  out += box(x0, d - t, h - 0.05, x1 - x0, t, 0.05, C.wicker);
  return out;
}

/**
 * 猫。画面の上の平らな絵で描く（左を向いた、丸い体のしま猫）。(x, y, z) は体の下の真ん中。
 * 大きさは CONFIG.cat.size（1 のときに CAT_BODY の箱に入る大きさで描いて、縮める）。
 * 休んでいるときは目を閉じて丸くなり、散らかしに来ているときは目を開けて、しっぽをふる
 */
function catSvg(p: P3 & { paw: boolean }, resting: boolean, now: number): string {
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
  // 前足（白い足先）。「ちょい」のときは片方をのばす
  s += `<ellipse cx="-17" cy="2" rx="5" ry="3" fill="#fff6ea" ${o}/>`;
  s += p.paw
    ? `<path d="M-14 -8 L-38 6" fill="none" stroke="${line}" stroke-width="7.6" stroke-linecap="round"/>` +
      `<path d="M-14 -8 L-38 6" fill="none" stroke="${C.cat}" stroke-width="5" stroke-linecap="round"/>` +
      `<circle cx="-39" cy="6.5" r="3.6" fill="#fff6ea" ${o}/>`
    : `<ellipse cx="-7" cy="4" rx="5" ry="3" fill="#fff6ea" ${o}/>`;
  // 頭：耳（内側はピンク）、顔、しま、口のまわりの白
  const hx = -26;
  const hy = resting ? -18 : -26;
  s += `<path d="M${hx - 12} ${hy - 5} L${hx - 10} ${hy - 20} L${hx - 2} ${hy - 10} Z M${hx + 3} ${hy - 10} L${hx + 11} ${hy - 19} L${hx + 12} ${hy - 4} Z" fill="${C.cat}" ${o}/>`;
  s += `<path d="M${hx - 9.5} ${hy - 8} L${hx - 9} ${hy - 15} L${hx - 5} ${hy - 10} Z M${hx + 5} ${hy - 10} L${hx + 9} ${hy - 14} L${hx + 9.5} ${hy - 7} Z" fill="#f2b8a8"/>`;
  s += `<ellipse cx="${hx}" cy="${hy}" rx="13.5" ry="11.5" fill="${C.cat}" ${o}/>`;
  s += `<path d="M${hx - 3} ${hy - 11} l1 4 M${hx} ${hy - 11.5} l0 4.5 M${hx + 3} ${hy - 11} l-1 4" fill="none" stroke="${dark}" stroke-width="1.8" stroke-linecap="round"/>`;
  s += `<ellipse cx="${hx}" cy="${hy + 5}" rx="6.5" ry="4.2" fill="#fff6ea"/>`;
  s += resting
    ? `<path d="M${hx - 8} ${hy - 1} q2.5 2.2 5 0 M${hx + 3} ${hy - 1} q2.5 2.2 5 0" fill="none" stroke="${C.ink}" stroke-width="1.4" stroke-linecap="round"/>`
    : `<ellipse cx="${hx - 5}" cy="${hy - 1}" rx="1.9" ry="2.6" fill="${C.ink}"/><ellipse cx="${hx + 5}" cy="${hy - 1}" rx="1.9" ry="2.6" fill="${C.ink}"/>` +
      `<circle cx="${hx - 4.4}" cy="${hy - 2}" r=".7" fill="#fff"/><circle cx="${hx + 5.6}" cy="${hy - 2}" r=".7" fill="#fff"/>`;
  s += `<path d="M${hx - 1.6} ${hy + 3} L${hx + 1.6} ${hy + 3} L${hx} ${hy + 4.8} Z" fill="#e58a8a"/>`;
  s += `<path d="M${hx - 3} ${hy + 6} q1.5 1.5 3 0 q1.5 1.5 3 0" fill="none" stroke="${line}" stroke-width=".9" stroke-linecap="round"/>`;
  return `<g class="cat" transform="translate(${X} ${Y}) scale(${k})">${s}</g>`;
}

/** 鳥。小さいので、画面の上の平らな絵で描く（飛ぶ向きで左右を反転）。羽をぱたぱた動かす */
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
    // 頭、ほっぺ、目、くちばし
    `<circle cx="11" cy="-7" r="6.6" fill="${C.bird}" ${o}/>` +
    `<ellipse cx="10.5" cy="-4" rx="2.2" ry="1.4" fill="#f4a7a7" opacity=".8"/>` +
    `<circle cx="13" cy="-8.5" r="1.5" fill="${C.ink}"/><circle cx="13.5" cy="-9" r=".5" fill="#fff"/>` +
    `<path d="M16.8 -8.6 L22 -6.6 L16.8 -4.8 Z" fill="#f0a040" stroke="${shade('#f0a040', -0.3)}" stroke-width=".8" stroke-linejoin="round"/>` +
    // 羽（肩を中心に上下にふる）
    `<g transform="rotate(${(-flap * 38).toFixed(1)} 2 -4)"><path d="M3 -4 C-3 -14 -13 -13 -17 -8 C-13 -7 -14 -4 -10 -3 C-7 -1 -2 -1 3 -4 Z" fill="${shade(C.bird, -0.12)}" ${o}/>` +
    `<path d="M-13 -7.5 L-6 -5.5 M-11 -4 L-4 -3.5" stroke="${line}" stroke-width=".8" fill="none"/></g>` +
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
    const lift = settleLift(anim, ui.now) + (ui.selected === id ? 0.15 : 0);
    // 落ちている途中：落ちる前の向きのまま、床（か山の上）へ（落ちきったら床の向き）
    let pose: Pose = { ...floorPose(room, id, p), z: p.z + lift };
    if (falling) {
      const u = Math.max(0, (ui.now - falling.start) / falling.dur);
      const f = falling.from;
      pose = { x: f.x + (p.x - f.x) * u, y: f.y + (p.y - f.y) * u, z: p.z + (f.z - p.z) * (1 - u * u), face: f.face, lying: f.lying };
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
    out.push({ box: boxAt(pose.x, pose.y, pose.z, ext), layer: 1, svg: shadow + `<g class="${cls}" data-id="${id}" data-at="floor">${itemSvg(room, it, pose)}</g>` });
  }
  return out;
}

function scene(room: RoomDef, s: RoomState, ui: SceneUi): Drawable[] {
  const b = room.bookshelf;
  const t = room.toyShelf;
  const m = room.mugShelf;
  const f = room.sofa;
  const ws = room.windowsill;
  const sill = sillRange(room);
  const plantTop = Math.max(sill.z, ...spotsOf(room).filter((sp) => sp.kind === 'plant').map((sp) => sp.z1));
  const k = room.basket;
  const bin = room.bin;
  const binHot = ui.drag?.target.kind === 'bin' && ui.drag.target.ok;
  const c = ui.cat;
  const ds: Drawable[] = [
    { box: { x0: sill.x0, y0: 0, z0: sill.z - ws.board, x1: sill.x1, y1: ws.depth, z1: plantTop }, layer: 0, svg: windowsill(room, s, ui) },
    { box: { x0: k.x0, y0: 0, z0: 0, x1: k.x1, y1: k.depth, z1: k.height }, layer: 0, svg: basket(room, s, ui) },
    { box: { x0: 0, y0: b.y0, z0: 0, x1: b.depth, y1: b.y1, z1: b.height }, layer: 0, svg: bookshelf(room, s, ui) },
    { box: { x0: t.x0, y0: 0, z0: 0, x1: t.x1, y1: t.depth, z1: t.height }, layer: 0, svg: toyShelf(room, s, ui) },
    { box: { x0: m.x0, y0: 0, z0: m.z - 0.15, x1: m.x1, y1: m.depth, z1: m.z + m.board * 2 + m.gap + 0.15 }, layer: 0, svg: mugShelf(room, s, ui) },
    { box: { x0: 0, y0: f.y0, z0: 0, x1: f.depth, y1: f.y1, z1: f.backH }, layer: 0, svg: sofa(room, s, ui) },
    { box: { x0: bin.x - bin.r, y0: bin.y - bin.r, z0: 0, x1: bin.x + bin.r, y1: bin.y + bin.r, z1: bin.h }, layer: 0, svg: binSvg(room, binHot, binWobble(ui.binBump, ui.now)) },
    ...floorItems(room, s, ui),
    {
      box: { x0: c.x + CAT_BODY.x0, y0: c.y + CAT_BODY.y0, z0: c.z, x1: c.x + CAT_BODY.x1, y1: c.y + CAT_BODY.y1, z1: c.z + CAT_BODY.h },
      layer: 2,
      svg: catSvg(c, c.z < 1e-6 && Math.abs(c.x - room.catRest.x) < 1e-6 && Math.abs(c.y - room.catRest.y) < 1e-6, ui.now),
    },
  ];
  const bd = ui.bird;
  if (bd) ds.push({ box: { x0: bd.x - 0.2, y0: bd.y - 0.2, z0: bd.z, x1: bd.x + 0.2, y1: bd.y + 0.2, z1: bd.z + 0.3 }, layer: 2, svg: birdSvg(bd, ui.now) });
  return ds;
}

/** 床の影（家具や物より先に描く） */
function shadows(room: RoomDef, ui: SceneUi): string {
  let out = floorShadow(room.bin.x, room.bin.y, room.bin.r * 1.1);
  if (ui.cat.z < 0.05) out += floorShadow(ui.cat.x - 0.1 * CONFIG.cat.size, ui.cat.y + 0.1 * CONFIG.cat.size, 0.72 * CONFIG.cat.size);
  if (ui.bird) out += `<g opacity="${(ui.bird.alpha * 0.8).toFixed(2)}">${floorShadow(ui.bird.x, ui.bird.y, 0.22)}</g>`;
  return out;
}

/** 「ちょい」「ちゅん」。ほかの物に隠れないように、いちばん上に描く */
function labels(ui: SceneUi): string {
  let out = '';
  if (ui.cat.paw) {
    const [tx, ty] = xy(ui.cat.x, ui.cat.y, ui.cat.z + CAT_H + 0.6);
    out += `<text x="${tx}" y="${ty}" class="chui" text-anchor="middle">ちょい</text>`;
  }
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
    if (it) inner = itemSvg(room, it, { x: 0, y: 0, z: 0, face: it.shape === 'book' || it.shape === 'cushion' ? 'x' : 'y', lying: false });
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
  const spots: [number, number, number][] = [
    [b.depth, b.y0 + 1.0, 4.0],
    [b.depth, b.y1 - 1.2, 1.8],
    [(t.x0 + t.x1) / 2, t.depth, t.height * 0.7],
    [(m.x0 + m.x1) / 2, m.depth, m.z + m.gap],
    [f.depth, (f.y0 + f.y1) / 2, f.backH],
    [(room.window.x0 + room.window.x1) / 2, room.windowsill.depth, room.window.z0 + 0.5],
    [(room.basket.x0 + room.basket.x1) / 2, room.basket.depth, room.basket.height + 0.2],
  ];
  const k = Math.sin(Math.PI * u);
  return spots
    .map(([x, y, z], i) => {
      const [X, Y] = project(x, y, z);
      const r = (6 + (i % 2) * 3) * k;
      return `<path class="spark" d="M${X} ${Y - r} L${X + r * 0.3} ${Y - r * 0.3} L${X + r} ${Y} L${X + r * 0.3} ${Y + r * 0.3} L${X} ${Y + r} L${X - r * 0.3} ${Y + r * 0.3} L${X - r} ${Y} L${X - r * 0.3} ${Y - r * 0.3} Z"/>`;
    })
    .join('');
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

export function renderScene(room: RoomDef, s: RoomState, ui: SceneUi): string {
  return (
    `<g class="static">${staticRoom(room)}${shadows(room, ui)}</g>` +
    sortDrawables(scene(room, s, ui))
      .map((d) => d.svg)
      .join('') +
    sparkles(room, ui) +
    labels(ui) +
    tossSvg(room, ui) +
    dragSvg(room, s, ui)
  );
}
