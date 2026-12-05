/**
 * 長さの単位は「マス」（1マス＝床板1枚の幅）。
 * x は右の壁ぞい（奥から右手前へ）、y は左の壁ぞい（奥から左手前へ）、z は高さ。
 */

export interface Category {
  id: string;
  /** 画面に出す名前（小説・図鑑など） */
  name: string;
  /** 本の背と段の札につけるマーク */
  mark: 'dot' | 'leaf';
}

export interface BookDef {
  id: string;
  category: string;
  /** 厚み（段の中で横に占める幅） */
  t: number;
  /** 背の高さ */
  h: number;
  /** 奥行き */
  depth: number;
  color: string;
}

export interface Level {
  category: string;
  /** 段の床（棚板の上の面）の高さ */
  z: number;
  /** 入る高さ */
  h: number;
}

export interface ShelfDef {
  /** 左の壁ぞいに y0〜y1 の範囲に置く */
  y0: number;
  y1: number;
  depth: number;
  height: number;
  /** 側板の厚み */
  side: number;
  /** 棚板の厚み */
  board: number;
  /** 下の段から順に */
  levels: Level[];
}

export interface BinDef {
  x: number;
  y: number;
  r: number;
  h: number;
}

export interface RoomDef {
  size: { w: number; d: number; h: number };
  categories: Category[];
  shelf: ShelfDef;
  bin: BinDef;
  rug: { x0: number; y0: number; x1: number; y1: number };
  window: { x0: number; x1: number; z0: number; z1: number };
  catRest: { x: number; y: number };
  /** 部屋を開いたときに床に散らかっている数 */
  start: { floorBooks: number; trash: number };
  books: BookDef[];
}

/** 床に置いてある物の位置（中心） */
export interface FloorPos {
  x: number;
  y: number;
  /** 寝かせた本の向き（true なら長い辺が y 方向） */
  turn: boolean;
}

export interface TrashDef {
  id: string;
  r: number;
}

export interface RoomState {
  /** 段ごとの本の id。0番目が左端 */
  levels: string[][];
  /** 床にある物（本と紙くず） */
  floor: Record<string, FloorPos>;
  /** まだ捨てていない紙くず */
  trash: Record<string, TrashDef>;
}

export type Loc =
  | { at: 'shelf'; level: number; index: number }
  | { at: 'floor'; pos: FloorPos }
  | { at: 'gone' };
