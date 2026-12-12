import { CONFIG } from '../config';
import { extentOf, trashExtent } from '../state/room';
import type { ItemDef, Pose, RoomDef, TrashDef } from '../types';
import { box, circleOn, flatCircle, ghostBox, lines, pillow, plane, poly, polys, rectX, rectY, roundRect, shade, slab, tube, xy, type V3 } from './iso-svg';

/** 物（本・おもちゃ・マグ・クッション・植木鉢・服・庭の大きい鉢と小さい鉢・キッチンの食器と鍋と果物と調味料・寝室の枕とぬいぐるみと洋服と時計とかばんと帽子）とゴミの形を、SVG の文字列にする。形は、物の大きさの箱からはみ出さないように描く（つかむ判定は箱で計算するので） */

const PAGE = '#f7f1e3';
const PAPER = '#f6f3ec';
const NO_LINE = 'stroke="none"';

/** 置き方に合わせた箱の左奥下の角と大きさ */
function corner(room: RoomDef, it: ItemDef, pose: Pose) {
  const [dx, dy, dz] = extentOf(room.shapes[it.shape], pose);
  return { x0: pose.x - dx / 2, y0: pose.y - dy / 2, z0: pose.z, dx, dy, dz };
}

/** 本の表紙の厚みと、表紙がページよりはみ出す長さ */
const COVER = 0.04;
const OVER = 0.035;

/**
 * 本。立てた本（棚）は、背（帯2本）と、上から見えるページ。
 * 寝かせた本（床）は、上が表紙で、横の2面にページの切り口（表紙にはさまれたクリーム色と線）が見える
 */
function book(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  const [x1, y1, z1] = [x0 + dx, y0 + dy, z0 + dz];
  let s = box(x0, y0, z0, dx, dy, dz, it.color);
  if (!pose.lying) {
    // 上から見えるページ（左右の表紙のあいだ）と、背の帯（上と下に1本ずつ）
    const top: V3[] =
      pose.face === 'x'
        ? [
            [x0 + 0.02, y0 + COVER, z1],
            [x1 - 0.06, y0 + COVER, z1],
            [x1 - 0.06, y1 - COVER, z1],
            [x0 + 0.02, y1 - COVER, z1],
          ]
        : [
            [x0 + COVER, y0 + 0.02, z1],
            [x1 - COVER, y0 + 0.02, z1],
            [x1 - COVER, y1 - 0.06, z1],
            [x0 + COVER, y1 - 0.06, z1],
          ];
    s += poly(top, shade(PAGE, -0.04), NO_LINE);
    const bands = ([[0.76, 0.81], [0.15, 0.2]] as const).map(([a, b]): V3[] =>
      pose.face === 'x'
        ? [
            [x1, y0 + 0.05, z0 + dz * a],
            [x1, y1 - 0.05, z0 + dz * a],
            [x1, y1 - 0.05, z0 + dz * b],
            [x1, y0 + 0.05, z0 + dz * b],
          ]
        : [
            [x0 + 0.05, y1, z0 + dz * a],
            [x1 - 0.05, y1, z0 + dz * a],
            [x1 - 0.05, y1, z0 + dz * b],
            [x0 + 0.05, y1, z0 + dz * b],
          ],
    );
    return s + polys(bands, 'rgba(255,255,255,.6)', NO_LINE);
  }
  // 寝かせた本：背は奥（face が 'y' なら y0 側、'x' なら x0 側）。手前の2面にページを出す
  const [pa, pb] = [z0 + COVER, z1 - COVER];
  const [zm1, zm2] = [pa + (pb - pa) / 3, pa + ((pb - pa) * 2) / 3];
  const xSide = pose.face === 'y' ? [y0 + COVER, y1 - OVER] : [y0 + OVER, y1 - OVER];
  const ySide = pose.face === 'y' ? [x0 + OVER, x1 - OVER] : [x0 + COVER, x1 - OVER];
  const [ya, yb] = xSide as [number, number];
  const [xa, xb] = ySide as [number, number];
  s += rectX(x1, ya, yb, pa, pb, shade(PAGE, -0.08), NO_LINE);
  s += rectY(y1, xa, xb, pa, pb, shade(PAGE, -0.16), NO_LINE);
  // ページの線
  s += lines(
    [
      [
        [x1, ya, zm1],
        [x1, yb, zm1],
      ],
      [
        [x1, ya, zm2],
        [x1, yb, zm2],
      ],
      [
        [xa, y1, zm1],
        [xb, y1, zm1],
      ],
      [
        [xa, y1, zm2],
        [xb, y1, zm2],
      ],
    ],
    'rgba(150,130,100,.45)',
    0.7,
  );
  // 表紙の題名の札
  const L = pose.face === 'y' ? dx : dy;
  const W = pose.face === 'y' ? dy : dx;
  const P = pose.face === 'y' ? plane([x0, y0, z1], [1, 0, 0], [0, 1, 0]) : plane([x0, y0, z1], [0, 1, 0], [1, 0, 0]);
  s += poly([P(L * 0.25, W * 0.3), P(L * 0.75, W * 0.3), P(L * 0.75, W * 0.52), P(L * 0.25, W * 0.52)], shade(it.color, 0.55), NO_LINE);
  return s;
}

function sphere(x: number, y: number, z: number, r: number, color: string): string {
  const S = CONFIG.view.unitPx;
  const [X, Y] = xy(x, y, z + r);
  const R = Math.round(r * S * 10) / 10;
  return (
    `<circle cx="${X}" cy="${Y}" r="${R}" fill="${color}"/>` +
    `<path d="M${X - R} ${Y} Q${X} ${Y + R * 0.7} ${X + R} ${Y}" stroke="#fff" stroke-width="${(R * 0.22).toFixed(1)}" fill="none" opacity=".8"/>` +
    `<circle cx="${(X - R * 0.35).toFixed(1)}" cy="${(Y - R * 0.4).toFixed(1)}" r="${(R * 0.22).toFixed(1)}" fill="#fff" opacity=".55" ${NO_LINE}/>`
  );
}

/** 積み木：箱と、上の面のふち、横の面の △ と ○ */
function block(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  const [x1, y1, z1] = [x0 + dx, y0 + dy, z0 + dz];
  const k = 0.1;
  const mark = shade(it.color, 0.6);
  const onX = plane([x1, y0, z0], [0, 1, 0], [0, 0, 1]);
  const onY = plane([x0, y1, z0], [1, 0, 0], [0, 0, 1]);
  return (
    box(x0, y0, z0, dx, dy, dz, it.color) +
    poly(
      [
        [x0 + k, y0 + k, z1],
        [x1 - k, y0 + k, z1],
        [x1 - k, y1 - k, z1],
        [x0 + k, y1 - k, z1],
      ],
      shade(it.color, 0.35),
      NO_LINE,
    ) +
    polys([[onX(dy * 0.5, dz * 0.78), onX(dy * 0.78, dz * 0.24), onX(dy * 0.22, dz * 0.24)], circleOn(onY, dx / 2, dz / 2, Math.min(dx, dz) * 0.27, 14)], mark, NO_LINE)
  );
}

/** ミニカー：車体と屋根、窓、丸いタイヤ、ライト */
function car(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  const alongX = pose.face === 'y';
  const lift = 0.07;
  const bodyH = (dz - lift) * 0.5;
  let s = box(x0, y0, z0 + lift, dx, dy, bodyH, it.color);
  // 屋根（車体の真ん中より少し後ろ）
  const [cx, cy, cdx, cdy] = alongX ? [x0 + dx * 0.28, y0 + 0.04, dx * 0.45, dy - 0.08] : [x0 + 0.04, y0 + dy * 0.28, dx - 0.08, dy * 0.45];
  const cz = z0 + lift + bodyH;
  s += box(cx, cy, cz, cdx, cdy, dz - lift - bodyH, shade(it.color, 0.15));
  const glass = '#cfe6f0';
  s += alongX
    ? rectY(cy + cdy, cx + 0.05, cx + cdx - 0.05, cz + 0.03, z0 + dz - 0.04, glass, NO_LINE)
    : rectX(cx + cdx, cy + 0.05, cy + cdy - 0.05, cz + 0.03, z0 + dz - 0.04, glass, NO_LINE);
  // タイヤ（手前の横の面）とライト（前の面）
  const L = alongX ? dx : dy;
  const side = alongX ? plane([x0, y0 + dy + 0.005, z0], [1, 0, 0], [0, 0, 1]) : plane([x0 + dx + 0.005, y0, z0], [0, 1, 0], [0, 0, 1]);
  const wr = 0.1;
  s += polys([circleOn(side, L * 0.22, wr, wr, 10), circleOn(side, L * 0.78, wr, wr, 10)], '#3d3a38');
  const front = alongX ? plane([x0 + dx, y0, z0 + lift], [0, 1, 0], [0, 0, 1]) : plane([x0, y0 + dy, z0 + lift], [1, 0, 0], [0, 0, 1]);
  const W = alongX ? dy : dx;
  s += polys(
    [
      [front(W * 0.12, bodyH * 0.45), front(W * 0.3, bodyH * 0.45), front(W * 0.3, bodyH * 0.75), front(W * 0.12, bodyH * 0.75)],
      [front(W * 0.7, bodyH * 0.45), front(W * 0.88, bodyH * 0.45), front(W * 0.88, bodyH * 0.75), front(W * 0.7, bodyH * 0.75)],
    ],
    '#ffe08a',
    NO_LINE,
  );
  return s;
}

/** マグ：円柱、明るいふちと中、輪っかの取っ手（見える側。縁取りをして目立たせる） */
function mug(room: RoomDef, it: ItemDef, pose: Pose): string {
  const sh = room.shapes[it.shape];
  const r = (sh.w / 2) * 0.72;
  const { x, y, z } = pose;
  const h = sh.h;
  const S = CONFIG.view.unitPx;
  // 取っ手：face が 'y' なら x の大きい側（右手前）、'x' なら y の大きい側（左手前）
  const P = pose.face === 'y' ? plane([x, y, z], [1, 0, 0], [0, 0, 1]) : plane([x, y, z], [0, 1, 0], [0, 0, 1]);
  const [a, b, c, d] = [P(r * 0.85, h * 0.8), P(r + 0.2, h * 0.88), P(r + 0.2, h * 0.14), P(r * 0.85, h * 0.24)].map((p) => xy(p[0], p[1], p[2])) as [[number, number], [number, number], [number, number], [number, number]];
  const dPath = `M${a[0]} ${a[1]}C${b[0]} ${b[1]} ${c[0]} ${c[1]} ${d[0]} ${d[1]}`;
  const w = 0.075 * S;
  const handle =
    `<path d="${dPath}" fill="none" stroke="${shade(it.color, -0.5)}" stroke-width="${(w + 1.6).toFixed(1)}" stroke-linecap="round"/>` +
    `<path d="${dPath}" fill="none" stroke="${shade(it.color, -0.08)}" stroke-width="${w.toFixed(1)}" stroke-linecap="round"/>`;
  return (
    tube(x, y, z, r, r, h, it.color, shade(it.color, 0.5), `stroke="${shade(it.color, -0.45)}" stroke-width=".8"`) +
    flatCircle(x, y, z + h, r * 0.76, shade(it.color, -0.45), NO_LINE) +
    handle
  );
}

/** クッション：ふくらんだ四角（四隅が少しとがる）、ふちの縫い目、真ん中のくぼみ */
function cushion(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  // 表の面（見えている面）の向き：寝かせたら上、立てたら face の向き
  const n: 'x' | 'y' | 'z' = pose.lying ? 'z' : pose.face;
  const at = (depth: number, inset: number) => {
    // depth は奥（0）から表（1）まで、inset は縁からの縮め方（割合）
    if (n === 'z') return { P: plane([x0 + dx * inset, y0 + dy * inset, z0 + dz * depth], [1, 0, 0], [0, 1, 0]), w: dx * (1 - 2 * inset), h: dy * (1 - 2 * inset) };
    if (n === 'x') return { P: plane([x0 + dx * depth, y0 + dy * inset, z0 + dz * inset], [0, 1, 0], [0, 0, 1]), w: dy * (1 - 2 * inset), h: dz * (1 - 2 * inset) };
    return { P: plane([x0 + dx * inset, y0 + dy * depth, z0 + dz * inset], [1, 0, 0], [0, 0, 1]), w: dx * (1 - 2 * inset), h: dz * (1 - 2 * inset) };
  };
  const shape = (depth: number, inset: number, bow: number) => {
    const f = at(depth, inset);
    return pillow(f.P, f.w, f.h, Math.min(f.w, f.h) * bow);
  };
  // 縫い目（いちばん広い所）は真ん中より少し表側、表はまんなかがふくらむ
  const back = shape(0, 0.05, 0.1);
  const seam = shape(0.62, 0, 0.12);
  const dome = shape(1, 0.15, 0.06);
  const face = at(1, 0);
  const [cx, cy, cz] = face.P(face.w / 2, face.h / 2);
  const [X, Y] = xy(cx, cy, cz);
  const S = CONFIG.view.unitPx;
  // 光が当たっている所（表の、真ん中より少し上）
  const hi = at(1, 0.3);
  return (
    slab(seam, back, shade(it.color, -0.32), shade(it.color, -0.06)) +
    poly(dome, it.color, NO_LINE) +
    poly(circleOn(hi.P, hi.w * 0.42, hi.h * 0.62, Math.min(hi.w, hi.h) * 0.28, 12), shade(it.color, 0.22), NO_LINE) +
    poly(seam, 'none', `stroke="${shade(it.color, -0.38)}" stroke-width="1.4"`) +
    `<circle cx="${X}" cy="${Y}" r="${(0.04 * S).toFixed(1)}" fill="${shade(it.color, -0.4)}" stroke="${shade(it.color, 0.3)}" stroke-width=".8"/>`
  );
}

const SOIL = '#6b4a32';
const LEAVES = ['#5c9a4f', '#6aa85a', '#7cb866'];

/** 植木鉢：下が細い鉢と、ふち、土、こんもりした葉っぱ */
function plant(room: RoomDef, it: ItemDef, pose: Pose): string {
  const S = CONFIG.view.unitPx;
  const sh = room.shapes[it.shape];
  const r = (sh.w / 2) * 0.8;
  const ph = sh.h * 0.42;
  const { x, y, z } = pose;
  let s = tube(x, y, z, r * 0.72, r * 0.92, ph - 0.07, it.color, it.color);
  // ふち（少し太い帯）
  s += tube(x, y, z + ph - 0.07, r, r, 0.07, shade(it.color, 0.1), shade(it.color, 0.2));
  s += flatCircle(x, y, z + ph, r * 0.8, SOIL, NO_LINE);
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
    const r = rr * S;
    s += `<circle cx="${X}" cy="${Y}" r="${r.toFixed(1)}" fill="${c}" stroke="${shade(c, -0.3)}" stroke-width="1"/>`;
    // 葉の描き込み：ふちからのぞく葉先と、左上の光
    for (const deg of [-160, -120, -75, -30, 10]) {
      const a = (deg * Math.PI) / 180;
      const lx = X + Math.cos(a) * r * 0.86;
      const ly = Y + Math.sin(a) * r * 0.86;
      s += `<ellipse cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" rx="${(r * 0.3).toFixed(1)}" ry="${(r * 0.15).toFixed(1)}" fill="${shade(c, 0.08)}" stroke="${shade(c, -0.3)}" stroke-width=".7" transform="rotate(${deg + 90} ${lx.toFixed(1)} ${ly.toFixed(1)})"/>`;
    }
    s += `<circle cx="${(X - r * 0.3).toFixed(1)}" cy="${(Y - r * 0.35).toFixed(1)}" r="${(r * 0.42).toFixed(1)}" fill="${shade(c, 0.2)}" opacity=".75" ${NO_LINE}/>`;
  });
  const [hx, hy] = xy(x - 0.04, y - 0.04, z + ph + top - k * 0.2);
  s += `<circle cx="${hx}" cy="${hy}" r="${(0.04 * S).toFixed(1)}" fill="#fff" opacity=".35" ${NO_LINE}/>`;
  return s;
}

/** 植木鉢の鉢（下が細い鉢と、ふちと、土）。上の面の高さを返す */
function pot(x: number, y: number, z: number, r: number, ph: number, color: string): { svg: string; top: number } {
  let s = tube(x, y, z, r * 0.72, r * 0.92, ph - 0.07, color, color);
  s += tube(x, y, z + ph - 0.07, r, r, 0.07, shade(color, 0.1), shade(color, 0.2));
  s += flatCircle(x, y, z + ph, r * 0.8, SOIL, NO_LINE);
  return { svg: s, top: z + ph };
}

/** 先のとがった細長い葉（画面の上の平らな絵）。(X, Y) が根もと、len が長さ（px）、deg は上からのかたむき */
function bladeLeaf(X: number, Y: number, len: number, wid: number, deg: number, color: string): string {
  const a = (deg * Math.PI) / 180;
  const [ux, uy] = [Math.sin(a), -Math.cos(a)];
  const [nx, ny] = [-uy, ux];
  const P = (t: number, w: number) => `${(X + ux * len * t + nx * w).toFixed(1)} ${(Y + uy * len * t + ny * w).toFixed(1)}`;
  return (
    `<path d="M${P(0, -wid / 2)} Q${P(0.55, -wid * 0.75)} ${P(1, 0)} Q${P(0.55, wid * 0.75)} ${P(0, wid / 2)} Z" fill="${color}" stroke="${shade(color, -0.35)}" stroke-width="1" stroke-linejoin="round"/>` +
    `<path d="M${P(0, -wid / 2)} Q${P(0.55, -wid * 0.75)} ${P(1, 0)} L${P(0, 0)} Z" fill="${shade(color, 0.16)}" stroke="none"/>` +
    `<path d="M${P(0.08, 0)} L${P(0.85, 0)}" stroke="${shade(color, 0.3)}" stroke-width=".9" fill="none" stroke-linecap="round"/>`
  );
}

/**
 * 大きい鉢（庭）：背の高い鉢と、上へまっすぐのびる細長い葉（観葉植物）。
 * 葉は物の大きさの箱（幅 w・高さ h）の中に収まるように描く
 */
function bigPot(room: RoomDef, it: ItemDef, pose: Pose): string {
  const S = CONFIG.view.unitPx;
  const sh = room.shapes[it.shape];
  const r = (sh.w / 2) * 0.86;
  const { svg, top } = pot(pose.x, pose.y, pose.z, r, sh.h * 0.36, it.color);
  const [X, Y] = xy(pose.x, pose.y, top);
  const tall = (pose.z + sh.h - top) * S;
  const leaves: [number, number, string][] = [
    [-26, 0.78, '#4f8a45'],
    [24, 0.8, '#4f8a45'],
    [-12, 0.95, '#5d9c50'],
    [11, 0.92, '#5d9c50'],
    [0, 1, '#6aab5a'],
  ];
  return svg + leaves.map(([deg, k, c]) => bladeLeaf(X + deg * 0.12, Y, tall * k, r * S * 0.42, deg, c)).join('');
}

/** 小さい鉢（庭）：小さな素焼きの鉢と、丸い葉、花びら5枚の花（花の色が物の色） */
function smallPot(room: RoomDef, it: ItemDef, pose: Pose): string {
  const S = CONFIG.view.unitPx;
  const sh = room.shapes[it.shape];
  const r = (sh.w / 2) * 0.9;
  const { svg, top } = pot(pose.x, pose.y, pose.z, r, sh.h * 0.46, '#c8734f');
  let s = svg;
  const [X, Y] = xy(pose.x, pose.y, top);
  const k = r * S;
  // 葉（左右に2枚）
  s += `<ellipse cx="${(X - k * 0.55).toFixed(1)}" cy="${(Y - k * 0.35).toFixed(1)}" rx="${(k * 0.55).toFixed(1)}" ry="${(k * 0.3).toFixed(1)}" fill="${LEAVES[1]}" stroke="${shade(LEAVES[1] as string, -0.3)}" stroke-width=".9" transform="rotate(-25 ${(X - k * 0.55).toFixed(1)} ${(Y - k * 0.35).toFixed(1)})"/>`;
  s += `<ellipse cx="${(X + k * 0.55).toFixed(1)}" cy="${(Y - k * 0.4).toFixed(1)}" rx="${(k * 0.55).toFixed(1)}" ry="${(k * 0.3).toFixed(1)}" fill="${LEAVES[0]}" stroke="${shade(LEAVES[0] as string, -0.3)}" stroke-width=".9" transform="rotate(25 ${(X + k * 0.55).toFixed(1)} ${(Y - k * 0.4).toFixed(1)})"/>`;
  // 花：いちばん上の端が、物の高さ
  const pr = k * 0.36;
  const [fx, fy] = [X, xy(pose.x, pose.y, pose.z + sh.h)[1] + pr * 2];
  s += `<path d="M${X} ${(Y - k * 0.2).toFixed(1)} L${fx} ${fy.toFixed(1)}" stroke="${LEAVES[0]}" stroke-width="1.6"/>`;
  for (let i = 0; i < 5; i++) {
    const a = (Math.PI * 2 * i) / 5 - Math.PI / 2;
    s += `<circle cx="${(fx + Math.cos(a) * pr).toFixed(1)}" cy="${(fy + Math.sin(a) * pr * 0.85).toFixed(1)}" r="${pr.toFixed(1)}" fill="${it.color}" stroke="${shade(it.color, -0.3)}" stroke-width=".8"/>`;
  }
  s += `<circle cx="${fx}" cy="${fy.toFixed(1)}" r="${(pr * 0.6).toFixed(1)}" fill="#f6d44a" stroke="#c9a52e" stroke-width=".7"/>`;
  return s;
}

/** 箱の上の面の、u（横幅の向き）・v（奥から手前の向き）で決めた点 */
function onTop(x0: number, y0: number, z: number, face: 'x' | 'y') {
  return (u: number, v: number): [number, number, number] => (face === 'y' ? [x0 + u, y0 + v, z] : [x0 + v, y0 + u, z]);
}

/** 平らに置いた布：少し下の面（厚みの色）を描いてから、上の面を描く。上の面の高さは z1 */
function flat(outline: (z: number) => V3[], z1: number, color: string): string {
  return poly(outline(z1 - 0.045), shade(color, -0.3)) + poly(outline(z1), color);
}

/** 水平な面（高さ z）の上の点。u は物の横幅の向き、v は奥行きの向き（onTop と同じ向き） */
function topPlane(x0: number, y0: number, z: number, face: 'x' | 'y') {
  return face === 'y' ? plane([x0, y0, z], [1, 0, 0], [0, 1, 0]) : plane([x0, y0, z], [0, 1, 0], [1, 0, 0]);
}

/**
 * たたんだ服の、角の丸い箱。側面には、たたんで重なった布の線を引く。
 * 上の面に描くもののために、上の面の点（P）・横幅（W）・奥行き（D）・上の面の高さ（z1）を返す
 */
function foldedBody(room: RoomDef, it: ItemDef, pose: Pose, round: number, layers: number[]) {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  const sh = room.shapes[it.shape];
  const [W, D] = [sh.w, sh.d];
  const z1 = z0 + dz;
  const r = Math.min(W, D) * round;
  const top = roundRect(topPlane(x0, y0, z1, pose.face), W, D, r);
  const bottom = roundRect(topPlane(x0, y0, z0, pose.face), W, D, r);
  const [x1, y1] = [x0 + dx, y0 + dy];
  const k = r * 0.6;
  const folds = layers.map((t): V3[] => {
    const z = z0 + dz * t;
    return [
      [x0 + k, y1, z],
      [x1 - k * 0.3, y1, z],
      [x1, y1 - k * 0.3, z],
      [x1, y0 + k, z],
    ];
  });
  const svg = slab(top, bottom, shade(it.color, -0.28), it.color) + lines(folds, shade(it.color, -0.45), 1);
  return { svg, P: topPlane(x0, y0, z1, pose.face), W, D, z1 };
}

/** Tシャツ（広げてある）：平らに置いた T の字の形と、えり、胸のワンポイント、すそと袖の線、しわ */
function shirtSpread(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dz } = corner(room, it, pose);
  const sp = room.shapes[it.shape].spread;
  const [W, D] = sp ? [sp.w, sp.d] : [room.shapes[it.shape].w, room.shapes[it.shape].d];
  const neck = Array.from({ length: 9 }, (_, i): [number, number] => {
    const t = (Math.PI * i) / 8;
    return [W * (0.5 + 0.11 * Math.cos(t)), D * 0.12 * Math.sin(t)];
  });
  const T: [number, number][] = [
    [W * 0.3, 0],
    ...neck.reverse(),
    [W * 0.7, 0],
    [W * 0.93, D * 0.1],
    [W, D * 0.32],
    [W * 0.84, D * 0.4],
    [W * 0.76, D * 0.3],
    [W * 0.77, D],
    [W * 0.23, D],
    [W * 0.24, D * 0.3],
    [W * 0.16, D * 0.4],
    [0, D * 0.32],
    [W * 0.07, D * 0.1],
  ];
  const outline = (z: number) => T.map(([u, v]) => onTop(x0, y0, z, pose.face)(u, v));
  const P = onTop(x0, y0, z0 + dz, pose.face);
  const rib = neck.map(([u, v]) => P(u, v));
  const dark = shade(it.color, -0.22);
  return (
    flat(outline, z0 + dz, it.color) +
    lines([rib], shade(it.color, -0.35), 2) +
    // すその線・袖口の線
    lines(
      [
        [P(W * 0.235, D * 0.93), P(W * 0.765, D * 0.93)],
        [P(W * 0.955, D * 0.24), P(W * 0.86, D * 0.35)],
        [P(W * 0.045, D * 0.24), P(W * 0.14, D * 0.35)],
      ],
      dark,
      1,
    ) +
    // しわ（広げっぱなしの感じ）
    lines(
      [
        [P(W * 0.3, D * 0.55), P(W * 0.42, D * 0.62), P(W * 0.5, D * 0.6)],
        [P(W * 0.56, D * 0.74), P(W * 0.66, D * 0.8)],
      ],
      dark,
      0.9,
    ) +
    poly(circleOn((a, b) => P(a, b), W / 2, D * 0.36, W * 0.06, 12), 'rgba(255,255,255,.8)', NO_LINE)
  );
}

/** Tシャツ（たたんである）：四角く重なった布と、上の面のえり・袖をたたんだ線・胸のワンポイント */
function shirtFolded(room: RoomDef, it: ItemDef, pose: Pose): string {
  const b = foldedBody(room, it, pose, 0.12, [0.36, 0.68]);
  const { P, W, D } = b;
  const neck = Array.from({ length: 9 }, (_, i): V3 => {
    const t = (Math.PI * i) / 8;
    return P(W * (0.5 + 0.2 * Math.cos(t)), D * 0.2 * Math.sin(t) + 0.01);
  });
  const dark = shade(it.color, -0.3);
  return (
    b.svg +
    lines([neck], shade(it.color, -0.38), 2) +
    lines(
      [
        [P(W * 0.2, D * 0.12), P(W * 0.2, D * 0.94)],
        [P(W * 0.8, D * 0.12), P(W * 0.8, D * 0.94)],
      ],
      dark,
      1,
    ) +
    poly(circleOn((a, c) => P(a, c), W / 2, D * 0.52, W * 0.07, 12), 'rgba(255,255,255,.8)', NO_LINE)
  );
}

/** くつした1本：L の字の形と、はき口の白いリブ、かかととつま先の色ちがい。u0・v0 から W×D の中に描く */
function sock(it: ItemDef, P0: (u: number, v: number, z: number) => V3, u0: number, v0: number, W: number, D: number, z1: number): string {
  const at = (z: number) => (u: number, v: number) => P0(u0 + u, v0 + v, z);
  const L: [number, number][] = [
    [0.02 * W, 0],
    [0.46 * W, 0],
    [0.46 * W, 0.42 * D],
    [0.84 * W, 0.42 * D],
    [0.96 * W, 0.5 * D],
    [W, 0.7 * D],
    [0.96 * W, 0.92 * D],
    [0.82 * W, D],
    [0.16 * W, D],
    [0.03 * W, 0.9 * D],
    [0, 0.7 * D],
  ];
  const outline = (z: number) => L.map(([u, v]) => at(z)(u, v));
  const P = at(z1);
  const dark = shade(it.color, -0.25);
  return (
    flat(outline, z1, it.color) +
    poly([P(0.02 * W, 0), P(0.46 * W, 0), P(0.46 * W, 0.22 * D), P(0.02 * W, 0.22 * D)], 'rgba(255,255,255,.85)', NO_LINE) +
    polys(
      [
        [P(0.84 * W, 0.42 * D), P(0.96 * W, 0.5 * D), P(W, 0.7 * D), P(0.96 * W, 0.92 * D), P(0.82 * W, D), P(0.76 * W, D), P(0.76 * W, 0.42 * D)],
        [P(0.16 * W, D), P(0.03 * W, 0.9 * D), P(0, 0.7 * D), P(0.18 * W, 0.7 * D), P(0.22 * W, D)],
      ],
      dark,
      NO_LINE,
    )
  );
}

/** くつした（広げてある）：1足（2本）を、少しずらして並べて置く */
function socksSpread(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dz } = corner(room, it, pose);
  const sp = room.shapes[it.shape].spread;
  const [W, D] = sp ? [sp.w, sp.d] : [room.shapes[it.shape].w, room.shapes[it.shape].d];
  const P0 = (u: number, v: number, z: number) => onTop(x0, y0, z, pose.face)(u, v);
  const z1 = z0 + dz;
  // 奥の1本 → 手前の1本の順に描く
  return sock(it, P0, 0, 0, W * 0.5, D * 0.88, z1) + sock(it, P0, W * 0.48, D * 0.12, W * 0.5, D * 0.88, z1);
}

/** くつした（たたんである）：2本を重ねて丸めた、ころんとした形と、はき口の白いリブ、つま先の色ちがい */
function socksFolded(room: RoomDef, it: ItemDef, pose: Pose): string {
  const b = foldedBody(room, it, pose, 0.48, [0.5]);
  const { P, W, D } = b;
  // はき口のリブは、まっすぐな所（丸い両はしの内側）に。つま先は、丸いはしの真ん中
  const r = Math.min(W, D) * 0.48;
  const cuff = [P(W - r - 0.07, D * 0.1), P(W - r, D * 0.1), P(W - r, D * 0.9), P(W - r - 0.07, D * 0.9)];
  return b.svg + poly(cuff, 'rgba(255,255,255,.85)', NO_LINE) + poly(circleOn(P, r, D / 2, r * 0.7, 12), shade(it.color, -0.25), NO_LINE);
}

/** 立てた円柱の横の帯（z0〜z1。上の面は描かない）。びんのラベルなど */
function band(x: number, y: number, z0: number, z1: number, r: number, fill: string): string {
  const S = CONFIG.view.unitPx;
  const [X, Y0] = xy(x, y, z0);
  const Y1 = xy(x, y, z1)[1];
  const rx = (r * S * 1.2247).toFixed(1);
  const ry = (r * S * 0.7071).toFixed(1);
  const L = (X - r * S * 1.2247).toFixed(1);
  const R = (X + r * S * 1.2247).toFixed(1);
  return `<path d="M${L} ${Y0}A${rx} ${ry} 0 0 0 ${R} ${Y0}L${R} ${Y1}A${rx} ${ry} 0 0 1 ${L} ${Y1}Z" fill="${fill}" ${NO_LINE}/>`;
}

/** 横に倒した向きの面（u は pose の face に合わせた横幅の向き、縦は z）。u・v は pose の真ん中からの長さ */
function sidePlane(pose: Pose) {
  return pose.face === 'y' ? plane([pose.x, pose.y, pose.z], [1, 0, 0], [0, 0, 1]) : plane([pose.x, pose.y, pose.z], [0, 1, 0], [0, 0, 1]);
}

/** 水平な面（高さ z）の上で、u は横幅の向き、v は奥行きの向き。pose の真ん中から */
function flatPlane(pose: Pose, z: number) {
  return pose.face === 'y' ? plane([pose.x, pose.y, z], [1, 0, 0], [0, 1, 0]) : plane([pose.x, pose.y, z], [0, 1, 0], [1, 0, 0]);
}

/** お皿：薄い円盤。横の帯（物の色）、ふちの色の輪、白っぽい面と、まんなかの少しくぼんだ所。重ねると、横の帯が縞になる */
function plate(room: RoomDef, it: ItemDef, pose: Pose): string {
  const sh = room.shapes[it.shape];
  const r = (Math.min(sh.w, sh.d) / 2) * 0.97;
  const { x, y, z } = pose;
  const top = z + sh.h;
  return (
    tube(x, y, z, r * 0.78, r, sh.h, shade(it.color, 0.2), shade(it.color, 0.15), `stroke="${shade(it.color, -0.35)}" stroke-width=".8"`) +
    flatCircle(x, y, top, r * 0.86, shade(it.color, 0.86), NO_LINE) +
    flatCircle(x, y, top, r * 0.56, shade(it.color, 0.78), NO_LINE) +
    flatCircle(x, y, top, r * 0.56, 'none', `stroke="${shade(it.color, 0.45)}" stroke-width=".9"`)
  );
}

/** お椀：下がすぼまった器と、低い高台（こうだい）、白い内側、外側の白い線。重ねると、下のお椀のふちが帯になって見える */
function bowl(room: RoomDef, it: ItemDef, pose: Pose): string {
  const S = CONFIG.view.unitPx;
  const sh = room.shapes[it.shape];
  const r = (Math.min(sh.w, sh.d) / 2) * 0.98;
  const { x, y, z } = pose;
  const foot = 0.035;
  const top = z + sh.h;
  // 外側の白い線（器の下半分の、高さ 55% のところ）
  const k = 0.55;
  const rr = r * 0.52 + (r - r * 0.52) * k;
  const [X, Y] = xy(x, y, z + foot + (sh.h - foot) * k);
  const line = `<path d="M${(X - rr * S * 1.2247).toFixed(1)} ${Y}A${(rr * S * 1.2247).toFixed(1)} ${(rr * S * 0.7071).toFixed(1)} 0 0 0 ${(X + rr * S * 1.2247).toFixed(1)} ${Y}" fill="none" stroke="#fffaf0" stroke-width="1.3" opacity=".85"/>`;
  return (
    tube(x, y, z, r * 0.42, r * 0.42, foot, shade(it.color, -0.2), shade(it.color, -0.2)) +
    tube(x, y, z + foot, r * 0.52, r, sh.h - foot, it.color, shade(it.color, 0.25), `stroke="${shade(it.color, -0.4)}" stroke-width=".8"`) +
    line +
    flatCircle(x, y, top, r * 0.86, '#efe7d6', NO_LINE) +
    flatCircle(x, y, top - sh.h * 0.18, r * 0.5, '#e2d6bf', NO_LINE)
  );
}

/** 鍋：両手鍋。胴、ふた（少し山になった形とつまみ）、左右の取っ手 */
function cookPot(room: RoomDef, it: ItemDef, pose: Pose): string {
  const sh = room.shapes[it.shape];
  const r = (sh.d / 2) * 0.96;
  const { x, y, z } = pose;
  const bodyH = sh.h * 0.7;
  const P = sidePlane(pose);
  const reach = sh.w / 2 - 0.02;
  const hz = bodyH * 0.8;
  // 取っ手：奥の取っ手は胴より先に、手前の取っ手は胴のあとに描く（胴に隠れないように）
  const handle = (sign: number) => lines([[P(sign * r * 0.8, hz), P(sign * reach, hz + 0.02)]], '#3d3a38', 0.07 * CONFIG.view.unitPx);
  const lidC = '#c9ced3';
  return (
    handle(-1) +
    tube(x, y, z, r * 0.97, r, bodyH, it.color, shade(it.color, 0.2), `stroke="${shade(it.color, -0.4)}" stroke-width=".8"`) +
    handle(1) +
    tube(x, y, z + bodyH, r * 1.02, r * 0.55, sh.h - bodyH - 0.06, lidC, shade(lidC, 0.25), `stroke="${shade(lidC, -0.45)}" stroke-width=".8"`) +
    tube(x, y, z + sh.h - 0.06, 0.05, 0.05, 0.06, '#3d3a38', '#5a5653')
  );
}

/** フライパン：黒い浅い丸と、内側、木の長い柄（横幅の向きの、右手前へ） */
function pan(room: RoomDef, it: ItemDef, pose: Pose): string {
  const sh = room.shapes[it.shape];
  const r = (sh.d / 2) * 0.96;
  const along = sh.w / 2;
  // 丸の真ん中は、箱の左の端から r のところ（柄は右へ）
  const cu = -along + r + 0.01;
  const P = sidePlane(pose);
  const c = P(cu, 0);
  const bodyH = sh.h * 0.62;
  const S = CONFIG.view.unitPx;
  const grip = lines([[P(cu + r * 0.92, bodyH * 0.8), P(along - 0.03, sh.h - 0.03)]], '#3d3a38', 0.075 * S);
  const wood = lines([[P(cu + r + 0.16, bodyH * 0.92 + 0.01), P(along - 0.04, sh.h - 0.035)]], '#9a6a44', 0.06 * S);
  return (
    tube(c[0], c[1], c[2], r * 0.86, r, bodyH, it.color, shade(it.color, 0.15), `stroke="${shade(it.color, -0.5)}" stroke-width=".8"`) +
    flatCircle(c[0], c[1], c[2] + bodyH, r * 0.86, shade(it.color, -0.25), NO_LINE) +
    flatCircle(c[0] - 0.05, c[1] - 0.05, c[2] + bodyH, r * 0.35, 'rgba(255,255,255,.12)', NO_LINE) +
    grip +
    wood
  );
}

/** りんご：丸い実と、上のくぼみ、軸、葉っぱ、光 */
function apple(room: RoomDef, it: ItemDef, pose: Pose): string {
  const S = CONFIG.view.unitPx;
  const sh = room.shapes[it.shape];
  const r = (Math.min(sh.w, sh.d) / 2) * 0.95;
  const R = r * S;
  const [X, Yb] = xy(pose.x, pose.y, pose.z);
  const cy = Yb - R * 0.98;
  const topY = xy(pose.x, pose.y, pose.z + sh.h)[1];
  return (
    `<path d="M${X} ${(cy - R * 0.72).toFixed(1)}C${(X - R * 0.5).toFixed(1)} ${(cy - R * 1.05).toFixed(1)} ${(X - R * 1.12).toFixed(1)} ${(cy - R * 0.6).toFixed(1)} ${(X - R * 1.02).toFixed(1)} ${(cy + R * 0.1).toFixed(1)}C${(X - R * 0.92).toFixed(1)} ${(cy + R * 0.85).toFixed(1)} ${(X - R * 0.3).toFixed(1)} ${(cy + R * 1.02).toFixed(1)} ${X} ${(cy + R * 0.92).toFixed(1)}C${(X + R * 0.3).toFixed(1)} ${(cy + R * 1.02).toFixed(1)} ${(X + R * 0.92).toFixed(1)} ${(cy + R * 0.85).toFixed(1)} ${(X + R * 1.02).toFixed(1)} ${(cy + R * 0.1).toFixed(1)}C${(X + R * 1.12).toFixed(1)} ${(cy - R * 0.6).toFixed(1)} ${(X + R * 0.5).toFixed(1)} ${(cy - R * 1.05).toFixed(1)} ${X} ${(cy - R * 0.72).toFixed(1)}Z" fill="${it.color}"/>` +
    `<ellipse cx="${(X - R * 0.42).toFixed(1)}" cy="${(cy - R * 0.25).toFixed(1)}" rx="${(R * 0.2).toFixed(1)}" ry="${(R * 0.32).toFixed(1)}" fill="#fff" opacity=".45" ${NO_LINE}/>` +
    `<path d="M${X} ${(cy - R * 0.62).toFixed(1)}L${(X + R * 0.12).toFixed(1)} ${(topY + 1).toFixed(1)}" stroke="#6b4a32" stroke-width="1.8" fill="none" stroke-linecap="round"/>` +
    `<path d="M${(X + R * 0.1).toFixed(1)} ${(cy - R * 0.8).toFixed(1)}q${(R * 0.45).toFixed(1)} ${(-R * 0.45).toFixed(1)} ${(R * 0.75).toFixed(1)} ${(-R * 0.1).toFixed(1)}q${(-R * 0.4).toFixed(1)} ${(R * 0.3).toFixed(1)} ${(-R * 0.75).toFixed(1)} ${(R * 0.1).toFixed(1)}Z" fill="#5c9a4f"/>`
  );
}

/** みかん：少しつぶれた丸と、上の緑のへた、皮のつぶつぶ */
function orange(room: RoomDef, it: ItemDef, pose: Pose): string {
  const S = CONFIG.view.unitPx;
  const sh = room.shapes[it.shape];
  const rx = (Math.min(sh.w, sh.d) / 2) * 0.98 * S;
  const ry = (sh.h / 2) * 0.98 * S;
  const [X, Yb] = xy(pose.x, pose.y, pose.z);
  const cy = Yb - ry;
  const dots = [
    [-0.35, -0.1],
    [0.3, 0.2],
    [-0.1, 0.4],
    [0.45, -0.25],
  ]
    .map(([a, b]) => `<circle cx="${(X + (a as number) * rx).toFixed(1)}" cy="${(cy + (b as number) * ry).toFixed(1)}" r=".7" fill="${shade(it.color, -0.25)}" ${NO_LINE}/>`)
    .join('');
  return (
    `<ellipse cx="${X}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${it.color}"/>` +
    dots +
    `<ellipse cx="${(X - rx * 0.4).toFixed(1)}" cy="${(cy - ry * 0.35).toFixed(1)}" rx="${(rx * 0.22).toFixed(1)}" ry="${(ry * 0.2).toFixed(1)}" fill="#fff" opacity=".45" ${NO_LINE}/>` +
    `<ellipse cx="${X}" cy="${(cy - ry * 0.78).toFixed(1)}" rx="${(rx * 0.26).toFixed(1)}" ry="${(ry * 0.16).toFixed(1)}" fill="#5c8a3f"/>`
  );
}

/** バナナ：3本の房。横幅の向きに、両はしが少し上がった弓の形。房のもとは茶色 */
function banana(room: RoomDef, it: ItemDef, pose: Pose): string {
  const sh = room.shapes[it.shape];
  const L = sh.w * 0.96;
  const thick = sh.h / 3;
  let s = '';
  // 奥のバナナから描く（v が小さいほど奥）
  const rows: [number, number][] = [
    [-sh.d * 0.24, 0],
    [0, thick * 0.9],
    [sh.d * 0.24, 0],
  ];
  for (const [v0, z0] of rows) {
    const n = 10;
    const top: V3[] = [];
    const bottom: V3[] = [];
    const at = (zz: number) => flatPlane(pose, pose.z + z0 + zz);
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * 2 - 1;
      const u = (t * L) / 2;
      // 真ん中が手前にふくらむ弓の形。太さは、はしほど細い
      const v = v0 + 0.07 * (1 - t * t) - 0.03;
      const w = 0.055 * (1 - 0.75 * t * t) + 0.012;
      top.push(at(thick)(u, v - w));
      bottom.push(at(thick)(u, v + w));
    }
    const face = [...top, ...bottom.reverse()];
    const back = face.map((p) => [p[0], p[1], p[2] - thick] as V3);
    s += slab(face, back, shade(it.color, -0.25), it.color);
    // はしの茶色いところ
    const tip = top[0] as V3;
    const end = top[n] as V3;
    s += lines([[tip, [tip[0], tip[1], tip[2] - thick * 0.6]], [end, [end[0], end[1], end[2] - thick * 0.6]]], '#6b4a32', 2.2);
  }
  return s;
}

/** 調味料のびん：細い胴、ラベル、肩、首、ふた（物の色） */
function bottle(room: RoomDef, it: ItemDef, pose: Pose): string {
  const sh = room.shapes[it.shape];
  const r = (Math.min(sh.w, sh.d) / 2) * 0.9;
  const { x, y, z } = pose;
  const h = sh.h;
  const bodyH = h * 0.6;
  const shoulder = h * 0.14;
  const neck = h * 0.08;
  const glass = '#efe9dc';
  return (
    tube(x, y, z, r, r, bodyH, glass, glass, `stroke="${shade(glass, -0.4)}" stroke-width=".8"`) +
    band(x, y, z + bodyH * 0.2, z + bodyH * 0.8, r, shade(it.color, 0.35)) +
    band(x, y, z + bodyH * 0.43, z + bodyH * 0.57, r, it.color) +
    tube(x, y, z + bodyH, r, r * 0.45, shoulder, glass, glass, `stroke="${shade(glass, -0.4)}" stroke-width=".8"`) +
    tube(x, y, z + bodyH + shoulder, r * 0.45, r * 0.45, neck, glass, glass) +
    tube(x, y, z + bodyH + shoulder + neck, r * 0.58, r * 0.58, h - bodyH - shoulder - neck, it.color, shade(it.color, 0.25), `stroke="${shade(it.color, -0.4)}" stroke-width=".8"`)
  );
}


/** 枕：ふくらんだ四角（角の少しとがった形）、ふちのパイピング、まんなかのくぼみ */
function pillowItem(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dz } = corner(room, it, pose);
  const sh = room.shapes[it.shape];
  const [W, D] = [sh.w, sh.d];
  const z1 = z0 + dz;
  const at =
    (z: number, k: number): ((a: number, b: number) => V3) =>
    (a, b) =>
      topPlane(x0, y0, z, pose.face)(k + a, k + b);
  const top = pillow(at(z1, 0), W, D, Math.min(W, D) * 0.14);
  const bottom = pillow(at(z0 + 0.02, 0.02), W - 0.04, D - 0.04, Math.min(W, D) * 0.08);
  const dent = pillow(at(z1, Math.min(W, D) * 0.3), W - Math.min(W, D) * 0.6, D - Math.min(W, D) * 0.6, Math.min(W, D) * 0.05);
  return (
    slab(top, bottom, shade(it.color, -0.3), it.color) +
    poly(dent, shade(it.color, -0.07), NO_LINE) +
    poly(top, 'none', `stroke="${shade(it.color, -0.32)}" stroke-width="1.3"`)
  );
}

/** ぬいぐるみの絵は、この高さ（マス）のときの大きさで描いてある。data/shapes.json の h に合わせて大きさを変える */
const PLUSH_DRAWN_H = { bear: 0.6, rabbit: 0.7 };

/** ぬいぐるみ（くま・うさぎ）：画面の上の平らな絵。すわった体、おなか、腕、足の裏、頭と耳、鼻づら、目 */
function plush(room: RoomDef, it: ItemDef, pose: Pose): string {
  const rabbit = it.shape === 'rabbit';
  const S = (CONFIG.view.unitPx * room.shapes[it.shape].h) / PLUSH_DRAWN_H[rabbit ? 'rabbit' : 'bear'];
  const [X, Yb] = xy(pose.x, pose.y, pose.z);
  const c = it.color;
  const line = shade(c, -0.42);
  const light = shade(c, 0.5);
  const o = `stroke="${line}" stroke-width="1.1"`;
  const f = (n: number) => n.toFixed(1);
  const E = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = o) =>
    `<ellipse cx="${f(X + cx * S)}" cy="${f(Yb - cy * S)}" rx="${f(rx * S)}" ry="${f(ry * S)}" fill="${fill}" ${extra}/>`;
  let out = '';
  if (rabbit) {
    // 長い耳（内側はピンク）
    out += E(-0.06, 0.56, 0.045, 0.13, c) + E(0.06, 0.56, 0.045, 0.13, c);
    out += E(-0.06, 0.55, 0.022, 0.09, '#f4a9b8', NO_LINE) + E(0.06, 0.55, 0.022, 0.09, '#f4a9b8', NO_LINE);
  } else {
    out += E(-0.115, 0.54, 0.06, 0.055, c) + E(0.115, 0.54, 0.06, 0.055, c);
    out += E(-0.115, 0.54, 0.03, 0.028, light, NO_LINE) + E(0.115, 0.54, 0.03, 0.028, light, NO_LINE);
  }
  const bodyR = rabbit ? 0.16 : 0.19;
  // 足（足の裏が見える）→ 体 → おなか → 腕 → 頭 → 顔
  out += E(-0.12, 0.05, 0.075, 0.055, c) + E(0.12, 0.05, 0.075, 0.055, c);
  out += E(-0.12, 0.05, 0.04, 0.032, light, NO_LINE) + E(0.12, 0.05, 0.04, 0.032, light, NO_LINE);
  out += E(0, 0.19, bodyR, 0.18, c);
  out += E(0, 0.17, bodyR * 0.55, 0.11, light, NO_LINE);
  out += E(-bodyR * 0.95, 0.22, 0.055, 0.09, c) + E(bodyR * 0.95, 0.22, 0.055, 0.09, c);
  out += E(0, 0.42, rabbit ? 0.13 : 0.15, rabbit ? 0.12 : 0.135, c);
  out += E(0, 0.385, 0.065, 0.045, light, NO_LINE);
  out += E(0, 0.405, 0.022, 0.016, '#3d342c', NO_LINE);
  out += E(-0.055, 0.45, 0.018, 0.02, '#3d342c', NO_LINE) + E(0.055, 0.45, 0.018, 0.02, '#3d342c', NO_LINE);
  // くまの首のリボン
  if (!rabbit) out += `<path d="M${f(X - 0.09 * S)} ${f(Yb - 0.33 * S)}l${f(0.09 * S)} ${f(0.035 * S)}l${f(0.09 * S)} ${f(-0.035 * S)}v${f(0.07 * S)}l${f(-0.09 * S)} ${f(-0.035 * S)}l${f(-0.09 * S)} ${f(0.035 * S)}Z" fill="#d9534f" stroke="${shade('#d9534f', -0.4)}" stroke-width=".8"/>`;
  return out;
}

/** 洋服の形。a は肩の幅の向き（0〜1）、t はえりの上（0）からすそ（1）まで */
const GARMENT: Record<'dress' | 'blouse' | 'jacket', [number, number][]> = {
  dress: [
    [0.37, 0],
    [0.14, 0.03],
    [0.03, 0.14],
    [0.2, 0.18],
    [0.27, 0.36],
    [0.02, 1],
    [0.26, 0.97],
    [0.5, 1],
    [0.74, 0.97],
    [0.98, 1],
    [0.73, 0.36],
    [0.8, 0.18],
    [0.97, 0.14],
    [0.86, 0.03],
    [0.63, 0],
    [0.5, 0.07],
  ],
  blouse: [
    [0.38, 0],
    [0.12, 0.04],
    [0, 0.82],
    [0.13, 0.86],
    [0.2, 0.26],
    [0.2, 1],
    [0.8, 1],
    [0.8, 0.26],
    [0.87, 0.86],
    [1, 0.82],
    [0.88, 0.04],
    [0.62, 0],
    [0.5, 0.06],
  ],
  jacket: [
    [0.36, 0],
    [0.08, 0.04],
    [0, 0.86],
    [0.14, 0.89],
    [0.18, 0.27],
    [0.15, 1],
    [0.85, 1],
    [0.82, 0.27],
    [0.86, 0.89],
    [1, 0.86],
    [0.92, 0.04],
    [0.64, 0],
    [0.5, 0.4],
  ],
};

/** ハンガーの高さ（洋服の上の端から、えりの上まで。マス） */
const HANGER = 0.12;

/**
 * 洋服（ワンピース・シャツ・ジャケット）。ハンガーにかけてある（立てた）ときは、薄い布の形とハンガー。
 * 床では、平らに寝かせた形（えりが奥、すそが手前）
 */
function garment(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  const kind = it.shape as keyof typeof GARMENT;
  const shape = GARMENT[kind];
  const dark = shade(it.color, -0.3);
  let P: (a: number, t: number) => V3;
  let back: (a: number, t: number) => V3;
  if (pose.lying) {
    // 寝かせた：長さは横幅の向き（face が 'y' なら x）、肩の幅は奥行きの向き
    const z1 = z0 + dz;
    P = (a, t) => (pose.face === 'y' ? [x0 + t * dx, y0 + a * dy, z1] : [x0 + a * dx, y0 + t * dy, z1]);
    back = (a, t) => {
      const p = P(a, t);
      return [p[0], p[1], z1 - 0.045];
    };
  } else {
    // ハンガーにかけた：face が 'y' なら、布の面は x の大きい側（x = x0 + dx）。肩の幅は y、上から下へ z
    const L = dz - HANGER;
    const z1 = z0 + dz;
    P = (a, t) => (pose.face === 'y' ? [x0 + dx, y0 + a * dy, z1 - HANGER - t * L] : [x0 + a * dx, y0 + dy, z1 - HANGER - t * L]);
    back = (a, t) => {
      const p = P(a, t);
      return pose.face === 'y' ? [x0, p[1], p[2]] : [p[0], y0, p[2]];
    };
  }
  const front = shape.map(([a, t]) => P(a, t));
  let out = slab(front, shape.map(([a, t]) => back(a, t)), dark, it.color);
  out += poly(front, 'none', `stroke="${shade(it.color, -0.4)}" stroke-width=".9"`);
  const detail = shade(it.color, -0.25);
  if (kind === 'dress') {
    // 腰のリボンと、スカートのひだ
    out += lines([[P(0.27, 0.36), P(0.73, 0.36)]], shade(it.color, -0.35), 2.2);
    out += lines(
      [
        [P(0.4, 0.42), P(0.32, 0.95)],
        [P(0.6, 0.42), P(0.68, 0.95)],
      ],
      detail,
      0.9,
    );
  } else if (kind === 'blouse') {
    // えり（三角2つ）、前立てとボタン、そで口
    out += polys(
      [
        [P(0.38, 0), P(0.5, 0.06), P(0.44, 0.13)],
        [P(0.62, 0), P(0.5, 0.06), P(0.56, 0.13)],
      ],
      shade(it.color, 0.35),
      `stroke="${shade(it.color, -0.4)}" stroke-width=".8"`,
    );
    out += lines([[P(0.5, 0.06), P(0.5, 1)]], detail, 0.9);
    out += polys(
      [0.28, 0.48, 0.68, 0.88].map((t) => circleOn((a, b) => P(a, b), 0.5, t, 0.025, 6)),
      shade(it.color, -0.45),
      NO_LINE,
    );
    out += lines(
      [
        [P(0.02, 0.76), P(0.15, 0.8)],
        [P(0.85, 0.8), P(0.98, 0.76)],
      ],
      detail,
      1,
    );
  } else {
    // えりの折り返し（V の字）、ボタン、ポケット
    out += polys(
      [
        [P(0.36, 0), P(0.5, 0.4), P(0.4, 0.3), P(0.3, 0.08)],
        [P(0.64, 0), P(0.5, 0.4), P(0.6, 0.3), P(0.7, 0.08)],
      ],
      shade(it.color, -0.22),
      `stroke="${shade(it.color, -0.45)}" stroke-width=".8"`,
    );
    out += lines([[P(0.5, 0.4), P(0.5, 1)]], shade(it.color, -0.4), 1);
    out += polys(
      [0.55, 0.72].map((t) => circleOn((a, b) => P(a, b), 0.53, t, 0.03, 6)),
      '#e8d9b0',
      NO_LINE,
    );
    out += lines(
      [
        [P(0.22, 0.74), P(0.38, 0.74)],
        [P(0.62, 0.74), P(0.78, 0.74)],
      ],
      shade(it.color, -0.4),
      1.2,
    );
  }
  if (!pose.lying) {
    // ハンガー：フックと、肩にかかる棒
    const H = (a: number, b: number): V3 => {
      const p = P(a, 0);
      return [p[0] + (pose.face === 'y' ? 0.005 : 0), p[1] + (pose.face === 'x' ? 0.005 : 0), z0 + dz - b];
    };
    out += lines([[H(0.5, HANGER * 0.55), H(0.5, 0.03), H(0.56, 0.0), H(0.6, 0.04)]], '#8a8f94', 1.6);
    out += lines([[H(0.12, HANGER + 0.04), H(0.5, HANGER * 0.55), H(0.88, HANGER + 0.04)]], '#a87c52', 2.4);
  }
  return out;
}

/** 時計の絵は、この高さ（マス）のときの大きさで描いてある。data/shapes.json の h に合わせて大きさを変える */
const CLOCK_DRAWN_H = 0.44;

/** 目覚まし時計：画面の上の平らな絵。丸い体、白い文字盤と針、上の2つのベル、小さい足 */
function clock(room: RoomDef, it: ItemDef, pose: Pose): string {
  const S = (CONFIG.view.unitPx * room.shapes.clock.h) / CLOCK_DRAWN_H;
  const [X, Yb] = xy(pose.x, pose.y, pose.z);
  const c = it.color;
  const line = shade(c, -0.45);
  const f = (n: number) => n.toFixed(1);
  const cy = Yb - 0.2 * S;
  const R = 0.16 * S;
  return (
    `<path d="M${f(X - R * 0.6)} ${f(cy + R * 0.7)}l${f(-R * 0.3)} ${f(R * 0.5)}M${f(X + R * 0.6)} ${f(cy + R * 0.7)}l${f(R * 0.3)} ${f(R * 0.5)}" stroke="${line}" stroke-width="2" stroke-linecap="round"/>` +
    `<circle cx="${f(X - R * 0.62)}" cy="${f(cy - R * 0.98)}" r="${f(R * 0.38)}" fill="${shade(c, 0.1)}" stroke="${line}" stroke-width="1"/>` +
    `<circle cx="${f(X + R * 0.62)}" cy="${f(cy - R * 0.98)}" r="${f(R * 0.38)}" fill="${shade(c, 0.1)}" stroke="${line}" stroke-width="1"/>` +
    `<path d="M${X} ${f(cy - R)}v${f(-R * 0.3)}" stroke="${line}" stroke-width="1.6" stroke-linecap="round"/>` +
    `<circle cx="${X}" cy="${f(cy)}" r="${f(R)}" fill="${c}" stroke="${line}" stroke-width="1.1"/>` +
    `<circle cx="${X}" cy="${f(cy)}" r="${f(R * 0.74)}" fill="#fffaf0" stroke="${shade(c, -0.2)}" stroke-width=".8"/>` +
    `<path d="M${X} ${f(cy)}L${X} ${f(cy - R * 0.55)}M${X} ${f(cy)}L${f(X + R * 0.4)} ${f(cy + R * 0.12)}" stroke="#3d342c" stroke-width="1.2" stroke-linecap="round"/>`
  );
}

/** かばん：少し上がせまい厚みのある形、ふた、金具、持ち手 */
function bag(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  // 前の面（face が 'x' なら x の大きい側、'y' なら y の大きい側）。u は横幅の向き
  const W = pose.face === 'y' ? dx : dy;
  const D = pose.face === 'y' ? dy : dx;
  const at =
    (depth: number) =>
    (u: number, z: number): V3 =>
      pose.face === 'y' ? [x0 + u, y0 + depth, z0 + z] : [x0 + depth, y0 + u, z0 + z];
  const bodyH = dz * 0.64;
  const outline = (depth: number): V3[] => {
    const P = at(depth);
    return [P(W * 0.04, bodyH * 0.12), P(W * 0.1, 0), P(W * 0.9, 0), P(W * 0.96, bodyH * 0.12), P(W * 0.88, bodyH), P(W * 0.12, bodyH)];
  };
  const F = at(D);
  const mid = at(D / 2);
  const handle = [mid(W * 0.28, bodyH * 0.92), mid(W * 0.32, dz * 0.92), mid(W * 0.5, dz - 0.02), mid(W * 0.68, dz * 0.92), mid(W * 0.72, bodyH * 0.92)];
  return (
    lines([handle], shade(it.color, -0.45), 3.4) +
    lines([handle], shade(it.color, -0.1), 1.8) +
    slab(outline(D), outline(0), shade(it.color, -0.3), it.color) +
    poly([F(W * 0.12, bodyH), F(W * 0.88, bodyH), F(W * 0.92, bodyH * 0.5), F(W * 0.5, bodyH * 0.38), F(W * 0.08, bodyH * 0.5)], shade(it.color, -0.15), `stroke="${shade(it.color, -0.4)}" stroke-width=".8"`) +
    poly(circleOn((u, z) => F(u, z), W * 0.5, bodyH * 0.42, 0.035, 8), '#e8c35a', `stroke="#a88a2e" stroke-width=".6"`)
  );
}

/** 帽子：つばの広い帽子。つば、頭の入る所、リボン */
function hat(room: RoomDef, it: ItemDef, pose: Pose): string {
  const sh = room.shapes[it.shape];
  const { x, y, z } = pose;
  const R = (Math.min(sh.w, sh.d) / 2) * 0.98;
  const r = R * 0.55;
  const brim = 0.035;
  // リボンは、明るい帽子なら赤、暗い帽子なら白
  const n = parseInt(it.color.slice(1), 16);
  const light = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 140;
  const ribbon = light ? '#c0504d' : '#f4f1ea';
  return (
    tube(x, y, z, R, R, brim, shade(it.color, -0.1), shade(it.color, 0.12), `stroke="${shade(it.color, -0.4)}" stroke-width=".8"`) +
    tube(x, y, z + brim, r, r * 0.88, sh.h - brim, it.color, shade(it.color, 0.2), `stroke="${shade(it.color, -0.4)}" stroke-width=".8"`) +
    band(x, y, z + brim + 0.02, z + brim + 0.08, r * 0.99, ribbon)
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
      return pose.spread ? shirtSpread(room, it, pose) : shirtFolded(room, it, pose);
    case 'socks':
      return pose.spread ? socksSpread(room, it, pose) : socksFolded(room, it, pose);
    case 'bigPot':
      return bigPot(room, it, pose);
    case 'smallPot':
      return smallPot(room, it, pose);
    case 'plate':
      return plate(room, it, pose);
    case 'bowl':
      return bowl(room, it, pose);
    case 'pot':
      return cookPot(room, it, pose);
    case 'pan':
      return pan(room, it, pose);
    case 'apple':
      return apple(room, it, pose);
    case 'orange':
      return orange(room, it, pose);
    case 'banana':
      return banana(room, it, pose);
    case 'bottle':
      return bottle(room, it, pose);
    case 'pillow':
      return pillowItem(room, it, pose);
    case 'bear':
    case 'rabbit':
      return plush(room, it, pose);
    case 'dress':
    case 'blouse':
    case 'jacket':
      return garment(room, it, pose);
    case 'clock':
      return clock(room, it, pose);
    case 'bag':
      return bag(room, it, pose);
    case 'hat':
      return hat(room, it, pose);
  }
}

/** 点線の箱（物を差し込む・置く場所） */
export function ghostItem(room: RoomDef, it: ItemDef, pose: Pose): string {
  const { x0, y0, z0, dx, dy, dz } = corner(room, it, pose);
  return ghostBox(x0, y0, z0, dx, dy, dz, 'ghost');
}

const LEAF = ['#8cb35a', '#b8c45a', '#e0a040', '#d9774a'];
/** 庭の落ち葉の色（黄・橙・赤・茶） */
const FALLEN = ['#e8b83a', '#e3922f', '#d8642f', '#b8442e', '#a3743f'];
const SNACK = ['#f0a33a', '#e8c35a', '#9b6fc0', '#e46f8f', '#4bacc6'];

const pick = (a: readonly string[], tint: number) => a[Math.min(a.length - 1, Math.floor(tint * a.length))] as string;

/** 0〜1 の、tint と i から決まるばらつき（同じゴミはいつも同じ形になる） */
function wobble(tint: number, i: number): number {
  const v = Math.sin((i + 1) * 12.9898 + tint * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** 紙くず：ぐしゃっとしたギザギザの丸と、しわの線 */
function paper(t: TrashDef, x: number, y: number, z: number): string {
  const S = CONFIG.view.unitPx;
  const [X, Y] = xy(x, y, z + t.r);
  const R = t.r * S;
  const n = 11;
  const rim = Array.from({ length: n }, (_, i) => {
    const a = (Math.PI * 2 * i) / n + t.tint;
    const k = i % 2 === 0 ? 0.98 + wobble(t.tint, i) * 0.12 : 0.78 + wobble(t.tint, i) * 0.12;
    return `${(X + Math.cos(a) * R * k).toFixed(1)},${(Y + Math.sin(a) * R * k).toFixed(1)}`;
  });
  const p = (a: number, b: number) => `${(X + a * R).toFixed(1)} ${(Y + b * R).toFixed(1)}`;
  return (
    `<polygon points="${rim.join(' ')}" fill="${PAPER}" stroke="${shade(PAPER, -0.3)}" stroke-width="1.1" stroke-linejoin="round"/>` +
    `<path d="M${p(0.05, 0.05)}L${p(-0.55, -0.2)}M${p(0.05, 0.05)}L${p(0.2, -0.6)}M${p(0.05, 0.05)}L${p(0.35, 0.55)}M${p(-0.25, 0.15)}L${p(-0.45, 0.45)}" stroke="${shade(PAPER, -0.28)}" stroke-width="1" fill="none" stroke-linecap="round"/>`
  );
}

/**
 * 落ち葉（庭）：鳥の葉っぱより大きい、秋の色の葉。ふちが少し波打った形、葉脈（真ん中と横）と、柄。
 * flip を渡すと、裏返った色（少し明るい）で描く（舞っているとき）
 */
function fallenLeaf(t: TrashDef, x: number, y: number, z: number, turn: boolean, flip = false): string {
  const [dx, dy] = trashExtent(t, turn);
  const base = pick(FALLEN, t.tint);
  const color = flip ? shade(base, 0.25) : base;
  const line = shade(base, -0.35);
  const half = t.r;
  const W = (turn ? dx : dy) / 2;
  const zz = z + 0.02;
  const P = (u: number, v: number) => (turn ? xy(x + v, y + u, zz) : xy(x + u, y + v, zz));
  // ふち：先（+u）から根もと（−u）へ、両側を少し波打たせる
  const n = 10;
  const side = (sgn: number) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const u = half * 0.82 - (i / n) * half * 1.64;
      const k = Math.sin(((i / n) * Math.PI)) * (0.88 + 0.12 * Math.sin(i * 2.3 + t.tint * 9));
      return P(u, sgn * W * k);
    });
  const right = side(1);
  const left = side(-1).reverse();
  const rim = [...right, ...left].map((p) => `${p[0]},${p[1]}`).join(' ');
  const tip = P(half * 0.82, 0);
  const root = P(-half * 0.82, 0);
  const stem = P(-half, W * 0.15);
  let veins = '';
  for (const u of [-0.35, 0, 0.35]) {
    const a = P(u * half, 0);
    const b1 = P(u * half + half * 0.28, W * 0.62);
    const b2 = P(u * half + half * 0.28, -W * 0.62);
    veins += `M${a[0]} ${a[1]}L${b1[0]} ${b1[1]}M${a[0]} ${a[1]}L${b2[0]} ${b2[1]}`;
  }
  return (
    `<polygon points="${rim}" fill="${color}" stroke="${line}" stroke-width="1" stroke-linejoin="round"/>` +
    `<polygon points="${right.map((p) => `${p[0]},${p[1]}`).join(' ')}" fill="${shade(color, 0.2)}" opacity=".8"/>` +
    `<path d="M${tip[0]} ${tip[1]}L${root[0]} ${root[1]}L${stem[0]} ${stem[1]}${veins}" stroke="${line}" stroke-width="1" fill="none" stroke-linecap="round"/>`
  );
}

/** ゴミ（紙くず・お菓子の袋・小枝・葉っぱ・落ち葉）。(x, y, z) は底の真ん中。flip は舞っている落ち葉の裏返り */
export function trashSvg(t: TrashDef, x: number, y: number, z: number, turn: boolean, flip = false): string {
  if (t.kind === 'paper') return paper(t, x, y, z);
  if (t.kind === 'fallen') return fallenLeaf(t, x, y, z, turn, flip);
  const [dx, dy, dz] = trashExtent(t, turn);
  const L = t.r * 2;
  if (t.kind === 'snack') {
    // お菓子の袋：まんなかがふくらんだ袋と、両はしのギザギザのとじ目、マーク
    const c = pick(SNACK, t.tint);
    const w = turn ? dx : dy;
    const end = 0.07;
    const P = (z1: number) => (u: number, v: number): V3 => (turn ? [x - w / 2 + v, y - L / 2 + u, z1] : [x - L / 2 + u, y - w / 2 + v, z1]);
    const seal = (from: number, to: number): V3[] => {
      // from は袋の側、to は外の端。外の端をギザギザに
      const Q = P(z + dz * 0.35);
      const teeth = 5;
      const out: V3[] = [Q(from, 0)];
      for (let i = 0; i <= teeth * 2; i++) out.push(Q(i % 2 === 0 ? to : to - (to - from) * 0.35, (w * i) / (teeth * 2)));
      out.push(Q(from, w));
      return out;
    };
    const top = roundRect((u, v) => P(z + dz)(end + 0.02 + u, w * 0.08 + v), L - 2 * end - 0.04, w * 0.84, 0.06);
    const bottom = roundRect((u, v) => P(z)(end + u, w * 0.02 + v), L - 2 * end, w * 0.96, 0.05);
    const T = P(z + dz);
    const [mx, my] = xy(...T(L / 2, w / 2));
    const S = CONFIG.view.unitPx;
    return (
      poly(seal(end + 0.02, 0), shade(c, -0.15)) +
      slab(top, bottom, shade(c, -0.25), c) +
      poly(seal(L - end - 0.02, L), shade(c, -0.15)) +
      `<ellipse cx="${mx}" cy="${my}" rx="${(w * 0.26 * S).toFixed(1)}" ry="${(w * 0.15 * S).toFixed(1)}" fill="#fff" opacity=".9" ${NO_LINE}/>` +
      lines([[T(end + 0.08, w * 0.25), T(L * 0.38, w * 0.25)]], 'rgba(255,255,255,.7)', 1.4)
    );
  }
  if (t.kind === 'twig') {
    const c = shade('#8a6a45', (t.tint - 0.5) * 0.3);
    // 細い枝と、横に出た小さな枝
    const [bx, by] = turn ? xy(x, y + L * 0.42, z + dz) : xy(x + L * 0.42, y, z + dz);
    return (
      box(x - dx / 2, y - dy / 2, z, dx, dy, dz, c) +
      (turn ? box(x - 0.03, y - L * 0.1, z + 0.02, 0.24, 0.07, 0.06, c) : box(x + L * 0.05, y - 0.03, z + 0.02, 0.07, 0.24, 0.06, c)) +
      // 先についた小さな葉と、節
      `<ellipse cx="${bx}" cy="${(by - 2).toFixed(1)}" rx="3.6" ry="1.8" fill="#7cb866" stroke="${shade('#7cb866', -0.35)}" stroke-width=".7" transform="rotate(-35 ${bx} ${(by - 2).toFixed(1)})"/>`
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
    `<path d="M${a[0]} ${a[1]} Q${b[0]} ${b[1]} ${c[0]} ${c[1]} Z" fill="${shade(color, 0.18)}" opacity=".8"/>` +
    `<line x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}" stroke="${shade(color, -0.3)}" stroke-width="1"/>` +
    `<path d="${[-0.3, 0.2]
      .map((u) => {
        const m = P(u * half, 0);
        const e1 = P(u * half + half * 0.3, W * 0.8);
        const e2 = P(u * half + half * 0.3, -W * 0.8);
        return `M${m[0]} ${m[1]}L${e1[0]} ${e1[1]}M${m[0]} ${m[1]}L${e2[0]} ${e2[1]}`;
      })
      .join('')}" stroke="${shade(color, -0.3)}" stroke-width=".7" fill="none" opacity=".8"/>`
  );
}
