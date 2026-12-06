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
/** 猫が家具の上で飛び跳ねても切れないように、いちばん高い家具の上にとっておく高さ（マス） */
const CAT_HEADROOM = 2.4;

/** 猫が乗る家具のうち、いちばん高い家具の上の面の高さ */
function perchTop(room: RoomDef): number {
  const m = room.mugShelf;
  const tops = [
    room.bookshelf?.height,
    room.toyShelf?.height,
    m ? m.z + m.board * 2 + m.gap : undefined,
    room.sofa?.backH,
    room.windowsill ? room.window.z0 : undefined,
    room.clothShelf?.height,
    room.brickStand?.height,
    room.plantStand?.topZ,
    room.cupboard?.height,
    room.counter?.height,
    room.spiceRack ? room.spiceRack.z + room.spiceRack.rows * (room.spiceRack.board + room.spiceRack.gap) + room.spiceRack.board : undefined,
  ];
  return Math.max(0, ...tops.filter((z): z is number => z !== undefined));
}

/**
 * 部屋がまるごと入る SVG の viewBox。
 * 画面の大きさに合わせた拡大・縮小はブラウザに任せる（縦横の比率は変えない）
 */
export function roomViewBox(room: RoomDef): ViewBox {
  const { w, d, h } = room.size;
  // 庭は、木のてっぺん（枝葉の上の端）も入るように
  const tree = room.outdoor?.tree;
  const top = Math.max(h, perchTop(room) + CAT_HEADROOM, tree ? tree.trunkH + tree.crown * 0.9 : 0);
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
