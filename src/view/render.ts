import { CONFIG } from '../config';
import { bookOf, innerRange, insertBook, slotsOf, type Slot } from '../state/room';
import type { P3 } from '../state/cat';
import type { BookDef, Category, FloorPos, RoomDef, RoomState } from '../types';
import { FLOOR_THICK } from './layout';
import { ball, box, floorShadow, ghostBox, poly, rectX, rectY, shade, xy } from './iso-svg';
import type { Target } from './targets';

/** 部屋を SVG の文字列にする。状態は変えない */

export type Anim =
  /** 棚から床に落ちている途中。from は落ちる前の、立てた本の箱の角 */
  | { kind: 'fall'; from: readonly [number, number, number]; start: number; dur: number }
  /** しまった・置いた直後に、少し上から吸い付くように下りる */
  | { kind: 'settle'; start: number; dur: number };

export interface SceneUi {
  now: number;
  drag: { id: string; X: number; Y: number; target: Target } | null;
  selected: string | null;
  cat: P3 & { paw: boolean };
  anims: ReadonlyMap<string, Anim>;
  /** 部屋がきれいになった時刻（きらっと光らせる） */
  cleanAt: number | null;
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
  rug: '#c7d6c1',
  rugEdge: '#a9bfa2',
  paper: '#f6f3ec',
  bin: '#8a939d',
  cat: '#f0a95c',
  catDark: '#e39b4c',
  ink: '#3d342c',
  tag: '#fff8e6',
};

const BOOK_INSET = 0.06;

function catOf(room: RoomDef, id: string): Category | undefined {
  return room.categories.find((c) => c.id === id);
}

/** マーク（点・葉っぱ）を、SVG の座標 X, Y を中心に描く */
function mark(kind: Category['mark'], X: number, Y: number, size: number, color: string): string {
  if (kind === 'dot') return `<circle cx="${X}" cy="${Y}" r="${size}" fill="${color}"/>`;
  return `<ellipse cx="${X}" cy="${Y}" rx="${size * 1.5}" ry="${size * 0.8}" fill="${color}" transform="rotate(-35 ${X} ${Y})"/>`;
}

/** 立てた本（棚の中・ドラッグ中・落ちている途中） */
function standingBook(room: RoomDef, b: BookDef, x: number, y: number, z: number, extra = ''): string {
  const c = catOf(room, b.category);
  const [mx, my] = xy(x + b.depth, y + b.t / 2, z + b.h * 0.8);
  return box(x, y, z, b.depth, b.t, b.h, b.color, extra) + (c ? mark(c.mark, mx, my, 2.3, 'rgba(255,255,255,.85)') : '');
}

/** 寝かせた本（床の上） */
function lyingBook(room: RoomDef, b: BookDef, p: FloorPos, z: number): string {
  const [dx, dy] = p.turn ? [b.depth, b.h] : [b.h, b.depth];
  const c = catOf(room, b.category);
  const [mx, my] = xy(p.x, p.y, z + b.t);
  return (
    floorShadow(p.x, p.y, Math.max(dx, dy) * 0.42) +
    box(p.x - dx / 2, p.y - dy / 2, z, dx, dy, b.t, b.color) +
    (c ? mark(c.mark, mx, my, 3.2, 'rgba(255,255,255,.85)') : '')
  );
}

function settleLift(a: Anim | undefined, now: number): number {
  if (!a || a.kind !== 'settle') return 0;
  const u = Math.min(1, (now - a.start) / a.dur);
  return CONFIG.feel.settleLift * (1 - u) * (1 - u);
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
  s += box(wn.x0 - 0.1, 0, wn.z0 - 0.15, wn.x1 - wn.x0 + 0.2, 0.45, 0.15, C.base);
  // ラグ
  const r = room.rug;
  s += poly([[r.x0, r.y0, 0.01], [r.x1, r.y0, 0.01], [r.x1, r.y1, 0.01], [r.x0, r.y1, 0.01]], C.rugEdge);
  s += poly([[r.x0 + 0.2, r.y0 + 0.2, 0.02], [r.x1 - 0.2, r.y0 + 0.2, 0.02], [r.x1 - 0.2, r.y1 - 0.2, 0.02], [r.x0 + 0.2, r.y1 - 0.2, 0.02]], C.rug);
  return s;
}

/** 本棚と、その中の本 */
function shelf(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const sh = room.shelf;
  const [a, b] = innerRange(room);
  const front = sh.depth - BOOK_INSET;
  const drag = ui.drag;
  let out = '';
  out += box(0, sh.y0, 0, 0.1, sh.y1 - sh.y0, sh.height, C.woodBack);
  out += box(0, sh.y0, 0, sh.depth, sh.side, sh.height, C.wood);
  const tags: string[] = [];

  sh.levels.forEach((lv, li) => {
    out += box(0, sh.y0, lv.z - sh.board, sh.depth, sh.y1 - sh.y0, sh.board, C.wood);
    // ドラッグ中の本がこの段に入るなら、差し込んだあとの並びで描く
    const hot = drag && drag.target.kind === 'level' && drag.target.level === li && drag.target.ok ? drag.target : null;
    let ids = (s.levels[li] ?? []).filter((id) => id !== drag?.id);
    if (hot && drag) ids = insertBook({ levels: s.levels.map((_, i) => (i === li ? ids : [])), floor: {}, trash: {} }, drag.id, li, hot.index).levels[li] ?? ids;
    const slots: Slot[] = slotsOf(room, ids);
    // 手前（y が大きい方）が前に来るように、奥から描く
    const free = slots.length ? (slots[slots.length - 1] as Slot).y0 - a : b - a;
    const catBooks = room.books.filter((bk) => bk.category === lv.category);
    const freeH = Math.max(...catBooks.map((bk) => bk.h), 0.8) * 0.92;
    if (free > 0.18) {
      const endY = slots.length ? (slots[slots.length - 1] as Slot).y0 - 0.02 : b;
      out += rectX(front, a + 0.02, endY, lv.z + 0.02, lv.z + freeH, 'none', `class="free${hot ? ' hot' : ''}" data-level="${li}" data-cat="${lv.category}"`);
    }
    for (const sl of [...slots].reverse()) {
      const bk = bookOf(room, sl.id);
      if (!bk) continue;
      if (drag && sl.id === drag.id) {
        out += ghostBox(front - bk.depth, sl.y0, lv.z, bk.depth, bk.t, bk.h, 'ghost');
        continue;
      }
      const lift = settleLift(ui.anims.get(sl.id), ui.now);
      const cls = `item${ui.selected === sl.id ? ' sel' : ''}`;
      out += `<g class="${cls}" data-id="${sl.id}" data-at="shelf" data-level="${li}" data-cat="${bk.category}">${standingBook(room, bk, front - bk.depth, sl.y0, lv.z + lift)}</g>`;
    }
    // 段の札（何の種類の段か）
    const c = catOf(room, lv.category);
    if (c) {
      const ceil = (sh.levels[li + 1]?.z ?? sh.height) - sh.board;
      const ty0 = b - 0.5;
      const ty1 = b - 0.08;
      const tz1 = ceil - 0.02;
      const tz0 = tz1 - 0.3;
      const [mx, my] = xy(sh.depth + 0.01, (ty0 + ty1) / 2, (tz0 + tz1) / 2);
      tags.push(rectX(sh.depth + 0.01, ty0, ty1, tz0, tz1, C.tag, `stroke="${shade(C.wood, -0.2)}" stroke-width="1"`) + mark(c.mark, mx, my, 3, shade(C.wood, -0.3)));
    }
  });
  out += box(0, sh.y0, sh.height - sh.board, sh.depth, sh.y1 - sh.y0, sh.board, C.wood);
  out += box(0, sh.y1 - sh.side, 0, sh.depth, sh.side, sh.height, C.wood);
  out += tags.join('');
  return out;
}

function catSvg(p: P3 & { paw: boolean }): string {
  const { x, y, z } = p;
  let s = z < 0.05 ? floorShadow(x, y, 0.75) : '';
  s += box(x - 0.65, y - 0.37, z, 1.3, 0.75, 0.65, C.cat);
  s += box(x + 0.45, y - 0.27, z + 0.45, 0.2, 0.2, 0.8, C.catDark);
  s += box(x - 0.95, y + 0.23, z + 0.2, 0.7, 0.7, 0.65, C.cat);
  s += box(x - 0.9, y + 0.28, z + 0.85, 0.16, 0.16, 0.22, C.catDark);
  s += box(x - 0.5, y + 0.68, z + 0.85, 0.16, 0.16, 0.22, C.catDark);
  s += rectY(y + 0.931, x - 0.85, x - 0.74, z + 0.5, z + 0.62, C.ink);
  s += rectY(y + 0.931, x - 0.5, x - 0.39, z + 0.5, z + 0.62, C.ink);
  if (p.paw) s += box(x + 0.6, y + 0.05, z - 0.1, 0.55, 0.22, 0.16, C.cat);
  return s;
}

/** 「ちょい」（猫が本を落とした直後）。ほかの物に隠れないように、いちばん上に描く */
function catLabel(p: P3 & { paw: boolean }): string {
  if (!p.paw) return '';
  const [tx, ty] = xy(p.x, p.y, p.z + 1.8);
  return `<text x="${tx}" y="${ty}" class="chui" text-anchor="middle">ちょい</text>`;
}

function binSvg(room: RoomDef, hot: boolean): string {
  const S = CONFIG.view.unitPx;
  const { x, y, r, h } = room.bin;
  const [X, Y] = xy(x, y, 0);
  const rx = r * S * 1.2247;
  const ry = r * S * 0.7071;
  const H = h * S;
  return (
    floorShadow(x, y, r * 1.1) +
    `<g class="bin${hot ? ' hot' : ''}">` +
    `<rect x="${X - rx}" y="${Y - H}" width="${rx * 2}" height="${H}" fill="${C.bin}"/>` +
    `<ellipse cx="${X}" cy="${Y}" rx="${rx}" ry="${ry}" fill="${C.bin}"/>` +
    `<ellipse class="rim" cx="${X}" cy="${Y - H}" rx="${rx}" ry="${ry}" fill="#b5bcc4"/>` +
    `<ellipse cx="${X}" cy="${Y - H}" rx="${rx * 0.8}" ry="${ry * 0.8}" fill="#5d656e"/>` +
    '</g>'
  );
}

interface FloorThing {
  key: number;
  svg: string;
}

function floorThings(room: RoomDef, s: RoomState, ui: SceneUi): FloorThing[] {
  const things: FloorThing[] = [];
  const dragId = ui.drag?.id ?? null;
  for (const [id, p] of Object.entries(s.floor)) {
    if (id === dragId) continue;
    const cls = `item${ui.selected === id ? ' sel' : ''}`;
    const anim = ui.anims.get(id);
    const t = s.trash[id];
    if (t) {
      const lift = settleLift(anim, ui.now) + (ui.selected === id ? 0.15 : 0);
      things.push({ key: p.x + p.y, svg: floorShadow(p.x, p.y, t.r) + `<g class="${cls}" data-id="${id}" data-at="floor" data-cat="trash">${ball(p.x, p.y, lift, t.r, C.paper)}</g>` });
      continue;
    }
    const b = bookOf(room, id);
    if (!b) continue;
    if (anim?.kind === 'fall' && ui.now < anim.start + anim.dur) {
      // 立てたまま、棚から床へ落ちていく（落ちきったら寝かせる）
      const u = Math.max(0, (ui.now - anim.start) / anim.dur);
      const [fx, fy, fz] = anim.from;
      const tx = p.x - b.depth / 2;
      const ty = p.y - b.t / 2;
      const bx = fx + (tx - fx) * u;
      const by = fy + (ty - fy) * u;
      const bz = fz * (1 - u * u);
      things.push({ key: bx + by, svg: `<g class="${cls}" data-id="${id}" data-at="floor" data-cat="${b.category}">${standingBook(room, b, bx, by, bz)}</g>` });
      continue;
    }
    const lift = settleLift(anim, ui.now) + (ui.selected === id ? 0.15 : 0);
    things.push({ key: p.x + p.y, svg: `<g class="${cls}" data-id="${id}" data-at="floor" data-cat="${b.category}">${lyingBook(room, b, p, lift)}</g>` });
  }
  const binHot = ui.drag?.target.kind === 'bin' && ui.drag.target.ok;
  things.push({ key: room.bin.x + room.bin.y, svg: binSvg(room, binHot) });
  things.push({ key: ui.cat.x + ui.cat.y + (ui.cat.z > 0.5 ? -0.5 : 0), svg: catSvg(ui.cat) });
  return things.sort((a, b) => a.key - b.key);
}

function dragSvg(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const d = ui.drag;
  if (!d) return '';
  const lift = CONFIG.feel.dragLiftPx;
  const t = s.trash[d.id];
  let inner = '';
  if (t) inner = ball(0, 0, 0, t.r, C.paper);
  else {
    const b = bookOf(room, d.id);
    if (b) inner = standingBook(room, b, -b.depth / 2, -b.t / 2, 0);
  }
  return `<g class="dragging" transform="translate(${d.X.toFixed(1)} ${(d.Y - lift).toFixed(1)})">${inner}</g>`;
}

function sparkles(room: RoomDef, ui: SceneUi): string {
  if (ui.cleanAt === null) return '';
  const u = (ui.now - ui.cleanAt) / 1400;
  if (u < 0 || u > 1) return '';
  const sh = room.shelf;
  const spots: [number, number, number][] = [
    [sh.depth, sh.y0 + 1.0, 4.0],
    [sh.depth, sh.y1 - 1.2, 2.6],
    [sh.depth, sh.y0 + 2.4, 1.2],
    [5.5, 0, 3.6],
  ];
  const k = Math.sin(Math.PI * u);
  return spots
    .map(([x, y, z], i) => {
      const [X, Y] = xy(x, y, z);
      const r = (6 + (i % 2) * 3) * k;
      return `<path class="spark" d="M${X} ${Y - r} L${X + r * 0.3} ${Y - r * 0.3} L${X + r} ${Y} L${X + r * 0.3} ${Y + r * 0.3} L${X} ${Y + r} L${X - r * 0.3} ${Y + r * 0.3} L${X - r} ${Y} L${X - r * 0.3} ${Y - r * 0.3} Z"/>`;
    })
    .join('');
}

export function renderScene(room: RoomDef, s: RoomState, ui: SceneUi): string {
  const things = floorThings(room, s, ui);
  return (
    `<g class="static">${staticRoom(room)}</g>` +
    shelf(room, s, ui) +
    things.map((t) => t.svg).join('') +
    sparkles(room, ui) +
    catLabel(ui.cat) +
    dragSvg(room, s, ui)
  );
}
