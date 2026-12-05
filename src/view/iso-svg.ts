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

/** 立てた円柱（マグ・ゴミ箱など）。top は上の面の色 */
export function cylinder(x: number, y: number, z: number, r: number, h: number, color: string, top: string, extra = ''): string {
  const S = CONFIG.view.unitPx;
  const [X, Y] = xy(x, y, z);
  const rx = r1(r * S * 1.2247);
  const ry = r1(r * S * 0.7071);
  const H = r1(h * S);
  const side = shade(color, -0.12);
  const e = extra ? ` ${extra}` : '';
  return (
    `<ellipse cx="${X}" cy="${Y}" rx="${rx}" ry="${ry}" fill="${side}"${e}/>` +
    `<rect x="${r1(X - rx)}" y="${r1(Y - H)}" width="${r1(rx * 2)}" height="${H}" fill="${side}"${e}/>` +
    `<ellipse cx="${X}" cy="${r1(Y - H)}" rx="${rx}" ry="${ry}" fill="${top}"${e}/>`
  );
}
