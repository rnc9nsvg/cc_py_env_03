import { project } from '../iso/project';
import { CONFIG } from '../config';

/** 斜め上から見た図を SVG の文字列で組み立てる部品 */

export type V3 = readonly [number, number, number];

const r1 = (n: number) => Math.round(n * 10) / 10;

export function pts(a: readonly V3[]): string {
  return a
    .map((p) => {
      const [X, Y] = project(p[0], p[1], p[2]);
      return `${r1(X)},${r1(Y)}`;
    })
    .join(' ');
}

export function xy(x: number, y: number, z: number): [number, number] {
  const [X, Y] = project(x, y, z);
  return [r1(X), r1(Y)];
}

/** 色を明るく（k > 0）・暗く（k < 0）する */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) =>
    Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))),
  );
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function poly(a: readonly V3[], fill: string, extra = ''): string {
  return `<polygon points="${pts(a)}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
}

/** 箱（直方体）。見える3つの面（上・右手前・左手前）を描く */
export function box(x: number, y: number, z: number, dx: number, dy: number, dz: number, color: string, extra = ''): string {
  const X = x + dx;
  const Y = y + dy;
  const Z = z + dz;
  return (
    poly([[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]], shade(color, -0.12), extra) +
    poly([[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]], shade(color, -0.28), extra) +
    poly([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], shade(color, 0.12), extra)
  );
}

/** 点線の箱（空いている場所・差し込む場所） */
export function ghostBox(x: number, y: number, z: number, dx: number, dy: number, dz: number, cls: string): string {
  const X = x + dx;
  const Y = y + dy;
  const Z = z + dz;
  return (
    `<g class="${cls}">` +
    poly([[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]], 'currentColor') +
    poly([[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]], 'currentColor') +
    poly([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], 'currentColor') +
    '</g>'
  );
}

/** x が一定の面（左の壁と平行）の上の四角 */
export function rectX(x: number, y0: number, y1: number, z0: number, z1: number, fill: string, extra = ''): string {
  return poly([[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], fill, extra);
}

/** y が一定の面（右の壁と平行）の上の四角 */
export function rectY(y: number, x0: number, x1: number, z0: number, z1: number, fill: string, extra = ''): string {
  return poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], fill, extra);
}

/** 球（紙くずなど） */
export function ball(x: number, y: number, z: number, r: number, color: string, extra = ''): string {
  const S = CONFIG.view.unitPx;
  const [X, Y] = xy(x, y, z + r);
  const rr = r1(r * S);
  return (
    `<circle cx="${X}" cy="${Y}" r="${rr}" fill="${color}" stroke="${shade(color, -0.25)}" stroke-width="1.2"${extra ? ` ${extra}` : ''}/>` +
    `<path d="M${r1(X - rr * 0.45)} ${r1(Y - rr * 0.1)} l${r1(rr * 0.5)} ${r1(-rr * 0.35)} M${r1(X - rr * 0.1)} ${r1(Y + rr * 0.4)} l${r1(rr * 0.45)} ${r1(-rr * 0.3)}" stroke="${shade(color, -0.3)}" stroke-width="1" fill="none"/>`
  );
}

/** 床の上の影 */
export function floorShadow(x: number, y: number, r: number): string {
  const S = CONFIG.view.unitPx;
  const [X, Y] = xy(x, y, 0);
  return `<ellipse cx="${X}" cy="${Y}" rx="${r1(r * S * 1.2)}" ry="${r1(r * S * 0.62)}" fill="rgba(60,40,20,.16)"/>`;
}

/** 水平な面（高さ z）の上の円。斜めから見るので楕円になる */
export function flatCircle(x: number, y: number, z: number, r: number, fill: string, extra = ''): string {
  const S = CONFIG.view.unitPx;
  const [X, Y] = xy(x, y, z);
  return `<ellipse cx="${X}" cy="${Y}" rx="${r1(r * S * 1.2247)}" ry="${r1(r * S * 0.7071)}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
}

/** 立てた円すい台（下の半径 rb、上の半径 rt）。植木鉢・マグ・空き缶など。側面（下の丸みまで）と上の面の2つで描く */
export function tube(x: number, y: number, z: number, rb: number, rt: number, h: number, color: string, top: string, extra = ''): string {
  const S = CONFIG.view.unitPx;
  const [X, Y] = xy(x, y, z);
  const [rx0, ry0] = [r1(rb * S * 1.2247), r1(rb * S * 0.7071)];
  const [rx1, ry1] = [r1(rt * S * 1.2247), r1(rt * S * 0.7071)];
  const T = r1(Y - h * S);
  const e = extra ? ` ${extra}` : '';
  return (
    `<path d="M${r1(X - rx0)} ${Y}L${r1(X - rx1)} ${T}L${r1(X + rx1)} ${T}L${r1(X + rx0)} ${Y}A${rx0} ${ry0} 0 0 1 ${r1(X - rx0)} ${Y}Z" fill="${shade(color, -0.12)}"${e}/>` +
    `<ellipse cx="${X}" cy="${T}" rx="${rx1}" ry="${ry1}" fill="${top}"${e}/>`
  );
}

/** 立てた円柱（マグ・空き缶など）。top は上の面の色 */
export function cylinder(x: number, y: number, z: number, r: number, h: number, color: string, top: string, extra = ''): string {
  return tube(x, y, z, r, r, h, color, top, extra);
}

/** 立てた円柱の側面に巻いた帯（見えている手前の半分）。高さ z0〜z1 */
export function band(x: number, y: number, z0: number, z1: number, r: number, fill: string, extra = ''): string {
  const S = CONFIG.view.unitPx;
  const [X, Y0] = xy(x, y, z0);
  const Y1 = r1(Y0 - (z1 - z0) * S);
  const [rx, ry] = [r1(r * S * 1.2247), r1(r * S * 0.7071)];
  return `<path d="M${r1(X - rx)} ${Y0}A${rx} ${ry} 0 0 0 ${r1(X + rx)} ${Y0}L${r1(X + rx)} ${Y1}A${rx} ${ry} 0 0 1 ${r1(X - rx)} ${Y1}Z" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
}

/** 画面の点の列を、path の d の1つの輪郭にする */
function sub(a: readonly V3[]): string {
  return `M${a.map((p) => xy(p[0], p[1], p[2]).join(' ')).join('L')}Z`;
}

/** 同じ色の多角形をいくつか、1つの path にまとめて描く（SVG の要素を増やさないように） */
export function polys(list: readonly (readonly V3[])[], fill: string, extra = ''): string {
  return `<path d="${list.map(sub).join('')}" fill="${fill}"${extra ? ` ${extra}` : ''}/>`;
}

/** 線をいくつか（3次元の点を順に結ぶ）、1つの path にまとめて描く */
export function lines(list: readonly (readonly V3[])[], stroke: string, width: number, extra = ''): string {
  const d = list.map((a) => `M${a.map((p) => xy(p[0], p[1], p[2]).join(' ')).join('L')}`).join('');
  return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra ? ` ${extra}` : ''}/>`;
}

/** 平らな面の上の点。o から u の向きに a、v の向きに b 進んだ点（u・v は長さ 1 の向き） */
export type Plane = (a: number, b: number) => V3;

export function plane(o: V3, u: V3, v: V3): Plane {
  return (a, b) => [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b];
}

/** 面の上の、角を丸めた四角（a は 0〜w、b は 0〜h）。r は角の丸み、n は角1つを何点で描くか */
export function roundRect(P: Plane, w: number, h: number, r: number, n = 4): V3[] {
  const k = Math.min(r, w / 2, h / 2);
  const corners: [number, number, number][] = [
    [w - k, k, -Math.PI / 2],
    [w - k, h - k, 0],
    [k, h - k, Math.PI / 2],
    [k, k, Math.PI],
  ];
  const out: V3[] = [];
  for (const [ca, cb, t0] of corners) {
    for (let i = 0; i <= n; i++) {
      const t = t0 + (Math.PI / 2) * (i / n);
      out.push(P(ca + Math.cos(t) * k, cb + Math.sin(t) * k));
    }
  }
  return out;
}

/** 面の上の、ふくらんだ四角（クッション）。辺は内側に bow だけへこみ、角は少しとがる */
export function pillow(P: Plane, w: number, h: number, bow: number, n = 6): V3[] {
  const c: [number, number][] = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  const mid: [number, number][] = [
    [w / 2, bow],
    [w - bow, h / 2],
    [w / 2, h - bow],
    [bow, h / 2],
  ];
  const out: V3[] = [];
  for (let e = 0; e < 4; e++) {
    const [a0, b0] = c[e] as [number, number];
    const [a1, b1] = c[(e + 1) % 4] as [number, number];
    const [ma, mb] = mid[e] as [number, number];
    // 2次ベジェで、辺の真ん中が mid を通るように、制御点は mid の2倍から両端を引いた所
    const [qa, qb] = [2 * ma - (a0 + a1) / 2, 2 * mb - (b0 + b1) / 2];
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const s = 1 - t;
      out.push(P(s * s * a0 + 2 * s * t * qa + t * t * a1, s * s * b0 + 2 * s * t * qb + t * t * b1));
    }
  }
  return out;
}

/** 面の上の円（中心 (a, b)、半径 r）を n 点で */
export function circleOn(P: Plane, a: number, b: number, r: number, n = 12): V3[] {
  return Array.from({ length: n }, (_, i) => {
    const t = (Math.PI * 2 * i) / n;
    return P(a + Math.cos(t) * r, b + Math.sin(t) * r);
  });
}

/** 画面の上での凸包（外側をぐるっと囲む多角形） */
function hull(ps: [number, number][]): [number, number][] {
  const a = [...ps].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (a.length < 3) return a;
  const cross = (o: [number, number], p: [number, number], q: [number, number]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of a) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (const p of a.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * 厚みのある形（クッション・くつした・お菓子の袋など）。front は見えている面の輪郭、back は反対側の面の輪郭。
 * 両方を囲む外側を side の色で塗ってから、front を face の色で塗る
 */
export function slab(front: readonly V3[], back: readonly V3[], side: string, face: string, extra = ''): string {
  const out = hull([...front, ...back].map((p) => xy(p[0], p[1], p[2])));
  const e = extra ? ` ${extra}` : '';
  return `<polygon points="${out.map((p) => p.join(',')).join(' ')}" fill="${side}"${e}/>` + `<polygon points="${pts(front)}" fill="${face}"${e}/>`;
}
