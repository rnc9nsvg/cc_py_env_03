import type { ViewBox } from './layout';

/**
 * 部屋の拡大・移動（カメラ）。描画とは分けてある。
 * full は部屋全体が入る viewBox（layout.ts の roomViewBox）、aspect は SVG の表示の幅 ÷ 高さ。
 * 倍率 1 のときは、部屋全体がちょうど入る（足りない向きは余白にする）。
 * 拡大しても、見える範囲は部屋の外に出ない（部屋より広い向きは、真ん中に置く）
 */

export interface Camera {
  /** 倍率（1 が部屋全体） */
  zoom: number;
  /** 見ている所の真ん中（SVG の座標） */
  cx: number;
  cy: number;
}

export function initialCamera(full: ViewBox): Camera {
  return { zoom: 1, cx: full.x + full.w / 2, cy: full.y + full.h / 2 };
}

/** 倍率 1 のときの見える大きさ（部屋全体が入って、縦横比が aspect） */
function fitSize(full: ViewBox, aspect: number): { w: number; h: number } {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : full.w / full.h;
  return full.w / full.h > a ? { w: full.w, h: full.w / a } : { w: full.h * a, h: full.h };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** 倍率を 1〜maxZoom に、見える範囲を部屋の中に収める */
export function clampCamera(full: ViewBox, aspect: number, cam: Camera, maxZoom: number): Camera {
  const zoom = clamp(cam.zoom, 1, Math.max(1, maxZoom));
  const fit = fitSize(full, aspect);
  const w = fit.w / zoom;
  const h = fit.h / zoom;
  const axis = (c: number, lo: number, len: number, view: number) => (view >= len ? lo + len / 2 : clamp(c, lo + view / 2, lo + len - view / 2));
  return { zoom, cx: axis(cam.cx, full.x, full.w, w), cy: axis(cam.cy, full.y, full.h, h) };
}

/** いま見えている範囲（SVG の viewBox にそのまま入れる） */
export function viewOf(full: ViewBox, aspect: number, cam: Camera): ViewBox {
  const fit = fitSize(full, aspect);
  const w = fit.w / cam.zoom;
  const h = fit.h / cam.zoom;
  return { x: cam.cx - w / 2, y: cam.cy - h / 2, w, h };
}

/** SVG の点 (X, Y) が画面の同じ所にとどまるように、factor 倍に拡大する */
export function zoomAround(full: ViewBox, aspect: number, cam: Camera, factor: number, X: number, Y: number, maxZoom: number): Camera {
  const v = viewOf(full, aspect, cam);
  const zoom = clamp(cam.zoom * factor, 1, Math.max(1, maxZoom));
  const k = cam.zoom / zoom; // 見える大きさが何倍になるか
  // (X - 左上) / 幅 を変えない
  const x0 = X - (X - v.x) * k;
  const y0 = Y - (Y - v.y) * k;
  return clampCamera(full, aspect, { zoom, cx: x0 + (v.w * k) / 2, cy: y0 + (v.h * k) / 2 }, maxZoom);
}

/** 見える範囲を、SVG の単位で (dX, dY) だけずらす（中身は逆向きに動いて見える） */
export function panBy(full: ViewBox, aspect: number, cam: Camera, dX: number, dY: number, maxZoom: number): Camera {
  return clampCamera(full, aspect, { ...cam, cx: cam.cx + dX, cy: cam.cy + dY }, maxZoom);
}

/**
 * 画面の点 (x, y) が、表示の四角 rect のはしから edge 以内なら、その向きに -1〜1（はしに近いほど大きい）。
 * 物を運んでいるときに、部屋を自動で動かすのに使う。
 * hold が 'up' なら上のはし、'down' なら下のはしでは押さない（よその部屋の物を、部屋のタブへ持っていくときに、部屋が動かないように）
 */
export function edgePush(
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
  edge: number,
  hold: 'up' | 'down' | null = null,
): { dx: number; dy: number } {
  const one = (p: number, lo: number, len: number) => {
    if (edge <= 0) return 0;
    if (p < lo + edge) return -Math.min(1, (lo + edge - p) / edge);
    if (p > lo + len - edge) return Math.min(1, (p - (lo + len - edge)) / edge);
    return 0;
  };
  const dy = one(y, rect.top, rect.height);
  return { dx: one(x, rect.left, rect.width), dy: (hold === 'up' && dy < 0) || (hold === 'down' && dy > 0) ? 0 : dy };
}

/**
 * 上と下にバーが重なる画面のための viewBox。
 * view はバーに隠れない所（上から top px、下から bottom px をのぞいた、高さ safePx の所）に見せたい範囲。
 * 返すのは SVG 全体の viewBox で、view がちょうどバーのあいだに来るように、上下に広げたもの
 */
export function withInsets(view: ViewBox, safePx: number, top: number, bottom: number): ViewBox {
  if (!(safePx > 0)) return view;
  const k = view.h / safePx; // 画面の 1px が SVG の何単位か
  return { x: view.x, y: view.y - top * k, w: view.w, h: view.h + (top + bottom) * k };
}
