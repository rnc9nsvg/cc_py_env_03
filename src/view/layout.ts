import { CONFIG } from '../config';
import { project } from '../iso/project';
import type { RoomDef } from '../types';

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 床の厚み（部屋の下に見える板の厚み、マス） */
export const FLOOR_THICK = 0.4;
/** 猫が本棚の上で飛び跳ねても切れないように、上にとっておく高さ（マス） */
const CAT_HEADROOM = 2.4;

/**
 * 部屋がまるごと入る SVG の viewBox。
 * 画面の大きさに合わせた拡大・縮小はブラウザに任せる（縦横の比率は変えない）
 */
export function roomViewBox(room: RoomDef): ViewBox {
  const { w, d, h } = room.size;
  const top = Math.max(h, room.bookshelf.height + CAT_HEADROOM);
  const corners = [
    project(0, 0, top),
    project(w, 0, h),
    project(0, d, h),
    project(w, 0, -FLOOR_THICK),
    project(0, d, -FLOOR_THICK),
    project(w, d, -FLOOR_THICK),
  ];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const m = CONFIG.view.marginPx;
  const x = Math.min(...xs) - m;
  const y = Math.min(...ys) - m;
  return { x, y, w: Math.max(...xs) + m - x, h: Math.max(...ys) + m - y };
}
