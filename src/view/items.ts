import { CONFIG } from '../config';
import { CAN_H, extentOf, trashExtent } from '../state/room';
import type { ItemDef, Pose, RoomDef, TrashDef } from '../types';
import { band, box, circleOn, flatCircle, ghostBox, lines, pillow, plane, poly, polys, rectX, rectY, roundRect, shade, slab, tube, xy, type V3 } from './iso-svg';

/** 物（本・おもちゃ・マグ・クッション・植木鉢・服）とゴミの形を、SVG の文字列にする。形は、物の大きさの箱からはみ出さないように描く（つかむ判定は箱で計算するので） */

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
    s += `<circle cx="${X}" cy="${Y}" r="${(rr * S).toFixed(1)}" fill="${c}" stroke="${shade(c, -0.3)}" stroke-width="1"/>`;
  });
  const [hx, hy] = xy(x - 0.04, y - 0.04, z + ph + top - k * 0.2);
  s += `<circle cx="${hx}" cy="${hy}" r="${(0.04 * S).toFixed(1)}" fill="#fff" opacity=".35" ${NO_LINE}/>`;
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
const SILVER = '#d5d9de';

const pick = (a: readonly string[], tint: number) => a[Math.min(a.length - 1, Math.floor(tint * a.length))] as string;

/** 0〜1 の、tint と i から決まるばらつき（同じゴミはいつも同じ形になる） */
function wobble(tint: number, i: number): number {
  const v = Math.sin((i + 1) * 12.9898 + tint * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * 長い向き（turn なら y、そうでなければ x）にそった箱。u0 は長さ L のゴミの端からの位置、len は長さ、w は幅、h は高さ、z は底の高さ。
 * 長い向きの小さい方から順に描くと、手前の箱が奥の箱を隠す
 */
function seg(x: number, y: number, z: number, turn: boolean, L: number, u0: number, len: number, w: number, h: number, color: string): string {
  const a = -L / 2 + u0;
  return turn ? box(x - w / 2, y + a, z, w, len, h, color) : box(x + a, y - w / 2, z, len, w, h, color);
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

/** ゴミ（紙くず・空き缶・ペットボトル・お菓子の袋・小枝・葉っぱ）。(x, y, z) は底の真ん中 */
export function trashSvg(t: TrashDef, x: number, y: number, z: number, turn: boolean): string {
  if (t.kind === 'paper') return paper(t, x, y, z);
  const [dx, dy, dz] = trashExtent(t, turn);
  const L = t.r * 2;
  if (t.kind === 'can') {
    // 立てた空き缶：細い胴と、上と下の銀色のふち、銀色のふた、プルタブ
    const c = pick(CAN, t.tint);
    const r = t.r * 0.95;
    return (
      tube(x, y, z, r, r, CAN_H, c, SILVER) +
      band(x, y, z, z + 0.035, r, SILVER, NO_LINE) +
      band(x, y, z + CAN_H - 0.04, z + CAN_H, r, SILVER, NO_LINE) +
      band(x, y, z + CAN_H * 0.4, z + CAN_H * 0.6, r, 'rgba(255,255,255,.55)', NO_LINE) +
      flatCircle(x, y, z + CAN_H, r * 0.78, '#bfc5cc', NO_LINE) +
      flatCircle(x + r * 0.3, y - r * 0.3, z + CAN_H, r * 0.22, '#7f8790', NO_LINE)
    );
  }
  if (t.kind === 'bottle') {
    // 寝かせたペットボトル：すけた胴（ラベルの帯）、首、ふた、上の光
    const w = turn ? dx : dy;
    const [neck, cap] = [0.12, 0.07];
    const body = L - neck - cap;
    const hl: V3[] = turn
      ? [
          [x - w * 0.15, y - L / 2 + 0.05, z + dz],
          [x - w * 0.15, y - L / 2 + body - 0.05, z + dz],
        ]
      : [
          [x - L / 2 + 0.05, y - w * 0.15, z + dz],
          [x - L / 2 + body - 0.05, y - w * 0.15, z + dz],
        ];
    return (
      seg(x, y, z, turn, L, 0, body, w, dz, '#d4ecf3') +
      seg(x, y, z, turn, L, body * 0.3, body * 0.4, w, dz, pick(BOTTLE_LABEL, t.tint)) +
      seg(x, y, z + (dz - 0.12) / 2, turn, L, body, neck, 0.12, 0.12, '#c4e3ec') +
      seg(x, y, z + (dz - 0.13) / 2, turn, L, body + neck, cap, 0.13, 0.13, '#f4f1ea') +
      lines([hl], 'rgba(255,255,255,.9)', 1.6)
    );
  }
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
