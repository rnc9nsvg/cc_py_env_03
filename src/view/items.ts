import { CONFIG } from '../config';
import { CAN_H, extentOf, trashExtent } from '../state/room';
import type { ItemDef, Pose, RoomDef, TrashDef } from '../types';
import { ball, box, cylinder, flatCircle, ghostBox, poly, rectX, rectY, shade, xy } from './iso-svg';

/** 物（本・おもちゃ・マグ・クッション・植木鉢・服）とゴミの形を、SVG の文字列にする */

const PAGE = '#f7f1e3';
const PAPER = '#f6f3ec';

/** 置き方に合わせた箱の左奥下の角と大きさ */
function corner(room: RoomDef, it: ItemDef, pose: Pose) {
  const [dx, dy, dz] = extentOf(room.shapes[it.shape], pose);
  return { x0: pose.x - dx / 2, y0: pose.y - dy / 2, z0: pose.z, dx, dy, dz };
}

function book(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  let s = box(x0, y0, z0, dx, dy, dz, it.color);
  if (!pose.lying) {
    // 背の帯（上と下に1本ずつ）
    const band = 'rgba(255,255,255,.55)';
    for (const [a, b] of [
      [0.76, 0.81],
      [0.16, 0.2],
    ] as const) {
      s +=
        pose.face === 'x'
          ? rectX(x0 + dx, y0 + 0.05, y0 + dy - 0.05, z0 + dz * a, z0 + dz * b, band)
          : rectY(y0 + dy, x0 + 0.05, x0 + dx - 0.05, z0 + dz * a, z0 + dz * b, band);
    }
  } else {
    // 寝かせた本は、横にページの白い帯
    s +=
      pose.face === 'y'
        ? rectY(y0 + dy, x0 + 0.05, x0 + dx - 0.08, z0 + 0.05, z0 + dz - 0.05, PAGE)
        : rectX(x0 + dx, y0 + 0.05, y0 + dy - 0.08, z0 + 0.05, z0 + dz - 0.05, PAGE);
  }
  return s;
}

function sphere(x: number, y: number, z: number, r: number, color: string): string {
  const S = CONFIG.view.unitPx;
  const [X, Y] = xy(x, y, z + r);
  const R = Math.round(r * S * 10) / 10;
  return (
    `<circle cx="${X}" cy="${Y}" r="${R}" fill="${color}" stroke="${shade(color, -0.25)}" stroke-width="1"/>` +
    `<path d="M${X - R} ${Y} Q${X} ${Y + R * 0.7} ${X + R} ${Y}" stroke="#fff" stroke-width="${(R * 0.22).toFixed(1)}" fill="none" opacity=".8"/>` +
    `<circle cx="${(X - R * 0.35).toFixed(1)}" cy="${(Y - R * 0.4).toFixed(1)}" r="${(R * 0.22).toFixed(1)}" fill="#fff" opacity=".55"/>`
  );
}

function block(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  const Z = z0 + dz;
  const k = 0.12;
  return (
    box(x0, y0, z0, dx, dy, dz, it.color) +
    `<polygon points="${[
      [x0 + k, y0 + k],
      [x0 + dx - k, y0 + k],
      [x0 + dx - k, y0 + dy - k],
      [x0 + k, y0 + dy - k],
    ]
      .map(([a, b]) => xy(a as number, b as number, Z).join(','))
      .join(' ')}" fill="${shade(it.color, 0.45)}"/>`
  );
}

function car(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  const alongX = pose.face === 'y';
  const wheel = '#3d3a38';
  const wr = 0.13;
  const lift = 0.08;
  let s = '';
  // タイヤ（車体の下）
  for (const a of [0.18, 0.82]) {
    for (const b of [0, 1]) {
      const [wx, wy] = alongX ? [x0 + dx * a - wr / 2, y0 + b * (dy - 0.06)] : [x0 + b * (dx - 0.06), y0 + dy * a - wr / 2];
      s += box(wx, wy, z0, alongX ? wr : 0.06, alongX ? 0.06 : wr, wr, wheel);
    }
  }
  const bodyH = (dz - lift) * 0.5;
  s += box(x0, y0, z0 + lift, dx, dy, bodyH, it.color);
  // 屋根（車体の真ん中より少し後ろ）
  const [cx, cy, cdx, cdy] = alongX ? [x0 + dx * 0.3, y0 + 0.04, dx * 0.45, dy - 0.08] : [x0 + 0.04, y0 + dy * 0.3, dx - 0.08, dy * 0.45];
  const cz = z0 + lift + bodyH;
  s += box(cx, cy, cz, cdx, cdy, dz - lift - bodyH, shade(it.color, 0.15));
  const glass = '#cfe6f0';
  s += alongX
    ? rectY(cy + cdy, cx + 0.05, cx + cdx - 0.05, cz + 0.03, z0 + dz - 0.04, glass)
    : rectX(cx + cdx, cy + 0.05, cy + cdy - 0.05, cz + 0.03, z0 + dz - 0.04, glass);
  return s;
}

function mug(room: RoomDef, it: ItemDef, pose: Pose): string {
  const sh = room.shapes[it.shape];
  const r = (sh.w / 2) * 0.9;
  const { x, y, z } = pose;
  // 取っ手は手前の右か左（見える側）
  const handle =
    pose.face === 'y'
      ? box(x + r - 0.02, y - 0.03, z + sh.h * 0.22, 0.12, 0.06, sh.h * 0.55, shade(it.color, -0.08))
      : box(x - 0.03, y + r - 0.02, z + sh.h * 0.22, 0.06, 0.12, sh.h * 0.55, shade(it.color, -0.08));
  return (
    cylinder(x, y, z, r, sh.h, it.color, shade(it.color, 0.15), `stroke="${shade(it.color, -0.3)}" stroke-width=".8"`) +
    flatCircle(x, y, z + sh.h, r * 0.78, shade(it.color, -0.35)) +
    handle
  );
}

function cushion(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  const S = CONFIG.view.unitPx;
  // ボタン：立てているときは前の面、寝かせているときは上の面の真ん中
  const [bx, by] = pose.lying
    ? xy(x0 + dx / 2, y0 + dy / 2, z0 + dz)
    : pose.face === 'x'
      ? xy(x0 + dx, y0 + dy / 2, z0 + dz / 2)
      : xy(x0 + dx / 2, y0 + dy, z0 + dz / 2);
  return box(x0, y0, z0, dx, dy, dz, it.color) + `<circle cx="${bx}" cy="${by}" r="${(0.05 * S).toFixed(1)}" fill="${shade(it.color, -0.3)}"/>`;
}

const SOIL = '#6b4a32';
const LEAVES = ['#5c9a4f', '#6aa85a', '#7cb866'];

/** 植木鉢：鉢（円柱）と土、こんもりした葉っぱ */
function plant(room: RoomDef, it: ItemDef, pose: Pose): string {
  const S = CONFIG.view.unitPx;
  const sh = room.shapes[it.shape];
  const r = (sh.w / 2) * 0.8;
  const ph = sh.h * 0.42;
  const { x, y, z } = pose;
  let s = cylinder(x, y, z, r, ph, it.color, shade(it.color, 0.15), `stroke="${shade(it.color, -0.3)}" stroke-width=".8"`);
  s += flatCircle(x, y, z + ph, r * 0.8, SOIL);
  // 葉っぱ：奥から手前の順に、丸を3つ重ねる（いちばん上の丸の上の端が、物の高さ）
  const top = sh.h - ph;
  const k = sh.w;
  const blobs: [number, number, number, number][] = [
    [k * 0.2, -k * 0.16, top * 0.42, k * 0.3],
    [-k * 0.2, k * 0.14, top * 0.38, k * 0.3],
    [0, 0, top - k * 0.34, k * 0.34],
  ];
  blobs.forEach(([dx, dy, dz, rr], i) => {
    const [X, Y] = xy(x + dx, y + dy, z + ph + dz);
    const c = LEAVES[i % LEAVES.length] as string;
    s += `<circle cx="${X}" cy="${Y}" r="${(rr * S).toFixed(1)}" fill="${c}" stroke="${shade(c, -0.3)}" stroke-width="1"/>`;
  });
  const [hx, hy] = xy(x - 0.04, y - 0.04, z + ph + top - k * 0.2);
  s += `<circle cx="${hx}" cy="${hy}" r="${(0.04 * S).toFixed(1)}" fill="#fff" opacity=".35"/>`;
  return s;
}

/** 箱の上の面の、u（横幅の向き）・v（奥から手前の向き）で決めた点 */
function onTop(x0: number, y0: number, z: number, face: 'x' | 'y') {
  return (u: number, v: number): [number, number, number] => (face === 'y' ? [x0 + u, y0 + v, z] : [x0 + v, y0 + u, z]);
}

/** たたんだTシャツ：平らな箱と、えり、そでをたたんだ線 */
function shirt(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  const [W, D] = pose.face === 'y' ? [dx, dy] : [dy, dx];
  const P = onTop(x0, y0, z0 + dz, pose.face);
  const dark = shade(it.color, -0.22);
  const line = (u: number) => {
    const [a, b] = [xy(...P(u, 0.03)), xy(...P(u, D - 0.03))];
    return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${dark}" stroke-width="1"/>`;
  };
  return (
    box(x0, y0, z0, dx, dy, dz, it.color) +
    line(W * 0.27) +
    line(W * 0.73) +
    poly([P(W / 2 - 0.09, 0), P(W / 2 + 0.09, 0), P(W / 2 + 0.05, 0.08), P(W / 2 - 0.05, 0.08)], dark)
  );
}

/** 丸めたくつした：小さな箱と、はき口の白い帯 */
function socks(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  const [W, D] = pose.face === 'y' ? [dx, dy] : [dy, dx];
  const P = onTop(x0, y0, z0 + dz, pose.face);
  const band = 'rgba(255,255,255,.7)';
  const [u0, u1] = [W * 0.62, W * 0.78];
  return (
    box(x0, y0, z0, dx, dy, dz, it.color) +
    poly([P(u0, 0), P(u1, 0), P(u1, D), P(u0, D)], band) +
    (pose.face === 'y' ? rectY(y0 + dy, x0 + u0, x0 + u1, z0, z0 + dz, band) : rectX(x0 + dx, y0 + u0, y0 + u1, z0, z0 + dz, band))
  );
}

/** 物を描く。pose の (x, y, z) は底の真ん中 */
export function itemSvg(room: RoomDef, it: ItemDef, pose: Pose): string {
  switch (it.shape) {
    case 'book':
      return book(room, it, pose);
    case 'ball':
      return sphere(pose.x, pose.y, pose.z, room.shapes.ball.w / 2, it.color);
    case 'block':
      return block(room, it, pose);
    case 'car':
      return car(room, it, pose);
    case 'mug':
      return mug(room, it, pose);
    case 'cushion':
      return cushion(room, it, pose);
    case 'plant':
      return plant(room, it, pose);
    case 'shirt':
      return shirt(room, it, pose);
    case 'socks':
      return socks(room, it, pose);
  }
}

/** 点線の箱（物を差し込む・置く場所） */
export function ghostItem(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  return ghostBox(x0, y0, z0, dx, dy, dz, 'ghost');
}

const LEAF = ['#8cb35a', '#b8c45a', '#e0a040', '#d9774a'];
const CAN = ['#d9534f', '#c9ccd1', '#5aa36b', '#4f81bd', '#e8c35a'];
const BOTTLE_LABEL = ['#4f81bd', '#d9534f', '#6aa364', '#f0a33a'];
const SNACK = ['#f0a33a', '#e8c35a', '#9b6fc0', '#e46f8f', '#4bacc6'];

const pick = (a: readonly string[], tint: number) => a[Math.min(a.length - 1, Math.floor(tint * a.length))] as string;

/**
 * 長い向き（turn なら y、そうでなければ x）にそった箱。u0 は長さ L のゴミの端からの位置、len は長さ、w は幅、h は高さ、z は底の高さ。
 * 長い向きの小さい方から順に描くと、手前の箱が奥の箱を隠す
 */
function seg(x: number, y: number, z: number, turn: boolean, L: number, u0: number, len: number, w: number, h: number, color: string): string {
  const a = -L / 2 + u0;
  return turn ? box(x - w / 2, y + a, z, w, len, h, color) : box(x + a, y - w / 2, z, len, w, h, color);
}

/** ゴミ（紙くず・空き缶・ペットボトル・お菓子の袋・小枝・葉っぱ）。(x, y, z) は底の真ん中 */
export function trashSvg(t: TrashDef, x: number, y: number, z: number, turn: boolean): string {
  if (t.kind === 'paper') return ball(x, y, z, t.r, PAPER);
  const [dx, dy, dz] = trashExtent(t, turn);
  const L = t.r * 2;
  if (t.kind === 'can') {
    // 立てた空き缶：胴と、銀色のふた、プルタブ
    const c = pick(CAN, t.tint);
    const r = t.r * 0.95;
    return (
      cylinder(x, y, z, r, CAN_H, c, '#d9dde2', `stroke="${shade(c, -0.3)}" stroke-width=".8"`) +
      flatCircle(x, y, z + CAN_H, r * 0.72, '#c3c8cf') +
      flatCircle(x + r * 0.3, y - r * 0.3, z + CAN_H, r * 0.2, '#8e959e')
    );
  }
  if (t.kind === 'bottle') {
    // 寝かせたペットボトル：胴（ラベルの帯）、首、ふた
    const w = turn ? dx : dy;
    const [neck, cap] = [0.12, 0.07];
    const body = L - neck - cap;
    return (
      seg(x, y, z, turn, L, 0, body, w, dz, '#cfe8f0') +
      seg(x, y, z, turn, L, body * 0.3, body * 0.4, w, dz, pick(BOTTLE_LABEL, t.tint)) +
      seg(x, y, z + (dz - 0.12) / 2, turn, L, body, neck, 0.12, 0.12, '#bfe0ea') +
      seg(x, y, z + (dz - 0.13) / 2, turn, L, body + neck, cap, 0.13, 0.13, '#f4f1ea')
    );
  }
  if (t.kind === 'snack') {
    // お菓子の袋：平たい袋と、両はしのギザギザの部分、上の面の丸いマーク
    const c = pick(SNACK, t.tint);
    const w = turn ? dx : dy;
    const end = 0.06;
    const edge = shade(c, -0.2);
    const [mx, my] = xy(x, y, z + dz);
    return (
      seg(x, y, z, turn, L, 0, end, w, dz * 0.5, edge) +
      seg(x, y, z, turn, L, end, L - end * 2, w * 0.94, dz, c) +
      seg(x, y, z, turn, L, L - end, end, w, dz * 0.5, edge) +
      `<ellipse cx="${mx}" cy="${my}" rx="${(w * 0.28 * CONFIG.view.unitPx).toFixed(1)}" ry="${(w * 0.16 * CONFIG.view.unitPx).toFixed(1)}" fill="#fff" opacity=".85"/>`
    );
  }
  if (t.kind === 'twig') {
    const c = shade('#8a6a45', (t.tint - 0.5) * 0.3);
    // 細い枝と、横に出た小さな枝
    return (
      box(x - dx / 2, y - dy / 2, z, dx, dy, dz, c) +
      (turn ? box(x - 0.03, y - L * 0.1, z + 0.02, 0.24, 0.07, 0.06, c) : box(x + L * 0.05, y - 0.03, z + 0.02, 0.07, 0.24, 0.06, c))
    );
  }
  // 葉っぱ：床に寝た、先のとがった形と葉脈
  const color = pick(LEAF, t.tint);
  const half = t.r;
  const W = (turn ? dx : dy) / 2;
  const zz = z + 0.02;
  const P = (u: number, v: number) => (turn ? xy(x + v, y + u, zz) : xy(x + u, y + v, zz));
  // 2次ベジェの制御点は、ふくらみの2倍の位置に置く
  const [a, b, c, d] = [P(-half, 0), P(0, W * 2), P(half, 0), P(0, -W * 2)];
  return (
    `<path d="M${a[0]} ${a[1]} Q${b[0]} ${b[1]} ${c[0]} ${c[1]} Q${d[0]} ${d[1]} ${a[0]} ${a[1]} Z" fill="${color}" stroke="${shade(color, -0.3)}" stroke-width="1"/>` +
    `<line x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}" stroke="${shade(color, -0.3)}" stroke-width="1"/>`
  );
}
