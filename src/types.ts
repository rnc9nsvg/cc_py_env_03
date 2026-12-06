/**
 * 長さの単位は「マス」（1マス＝床板1枚の幅）。
 * x は右の壁ぞい（奥から右手前へ）、y は左の壁ぞい（奥から左手前へ）、z は高さ。
 */

/** しまう場所の種類 */
export type Kind = 'book' | 'toy' | 'mug' | 'cushion' | 'plant' | 'cloth';

export type ShapeId = 'book' | 'ball' | 'block' | 'car' | 'mug' | 'cushion' | 'plant' | 'shirt' | 'socks';

export interface ShapeDef {
  kind: Kind;
  /** 横幅（しまったときに並ぶ向きの幅。本なら厚み） */
  w: number;
  /** 奥行き */
  d: number;
  /** 高さ（しまったとき） */
  h: number;
  /** 服だけ：床に広げてあるときの大きさ（w・d・h の向きは、たたんだときと同じ）。w・d・h のほうは、たたんだときの大きさ */
  spread?: { w: number; d: number; h: number };
}

export interface ItemDef {
  id: string;
  shape: ShapeId;
  color: string;
}

export interface Level {
  /** 段の床（棚板の上の面）の高さ */
  z: number;
  /** 入る高さ */
  h: number;
}

/** 左の壁ぞいの本棚。本を詰めて並べる */
export interface BookshelfDef {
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

/** 右の壁ぞいの、マスに区切った棚（おもちゃ棚・服の棚）。マスに1個ずつ */
export interface ToyShelfDef {
  x0: number;
  x1: number;
  depth: number;
  height: number;
  side: number;
  board: number;
  /** 背板の厚み */
  back: number;
  cols: number;
  rows: number;
}

/** 右の壁にかけたマグの棚（2枚の板）。下の板にマグを置く */
export interface MugShelfDef {
  x0: number;
  x1: number;
  depth: number;
  /** 下の板の高さ */
  z: number;
  board: number;
  /** 下の板と上の板のあいだ */
  gap: number;
  spots: number;
}

/** 左の壁ぞいのソファ。席にクッションを1個ずつ */
export interface SofaDef {
  y0: number;
  y1: number;
  depth: number;
  seatZ: number;
  /** 背もたれの厚み */
  back: number;
  backH: number;
  /** ひじかけの幅 */
  arm: number;
  armH: number;
  seats: number;
}

/** 窓の下の板（窓辺）。植木鉢を置く。上の面の高さは窓の下の端（window.z0） */
export interface WindowsillDef {
  depth: number;
  /** 板の厚み */
  board: number;
  /** 窓より左右にはみ出す長さ */
  over: number;
  spots: number;
}

export interface BinDef {
  x: number;
  y: number;
  r: number;
  h: number;
}

/** 部屋を開いたときの散らかり方（山の積み方）のうち、部屋ごとに変えられるもの。ないものは src/config.ts の pile */
export interface PileOverride {
  count?: [number, number];
  share?: number;
  radius?: number;
  maxHeight?: number;
  gap?: number;
}

/**
 * 部屋の定義（data/rooms/*.json と、共通の data/shapes.json）。
 * 家具（本棚・おもちゃ棚・マグの棚・ソファ・窓辺・服の棚）は、ない部屋もある。窓・ゴミ箱・猫の休む場所はどの部屋にもある
 */
export interface RoomDef {
  /** 部屋の id（URL の ?room= に使う） */
  id: string;
  /** 部屋の名前（部屋ボタンに出す） */
  name: string;
  size: { w: number; d: number; h: number };
  shapes: Record<ShapeId, ShapeDef>;
  bookshelf?: BookshelfDef;
  toyShelf?: ToyShelfDef;
  mugShelf?: MugShelfDef;
  sofa?: SofaDef;
  windowsill?: WindowsillDef;
  /** 服の棚（右の壁ぞいの床）。たたんだ服をマスに1つずつ。形はおもちゃ棚と同じ */
  clothShelf?: ToyShelfDef;
  bin: BinDef;
  window: { x0: number; x1: number; z0: number; z1: number };
  catRest: { x: number; y: number };
  /** 部屋を開いたときに床に散らかっている数 */
  start: Record<Kind | 'trash', number>;
  /** 部屋を開いたときの山の積み方（ないものは src/config.ts の pile） */
  pile?: PileOverride;
  items: ItemDef[];
}

/**
 * 決まった置き場（おもちゃ棚のマス・マグの棚・ソファの席・窓辺・服の棚のマス）。data/rooms/*.json から計算して作る。
 * 物は (x, y, z) を底の真ん中にして置く。
 */
export interface Spot {
  id: string;
  kind: Exclude<Kind, 'book'>;
  /** 前の向き。'y' は右の壁ぞいの家具（前が +y）、'x' は左の壁ぞい（前が +x） */
  face: 'x' | 'y';
  x: number;
  y: number;
  z: number;
  /** 置く判定に使う、物の真ん中を通る面（x = plane か y = plane）の上の四角（u は面にそった向き） */
  plane: number;
  u0: number;
  u1: number;
  z0: number;
  z1: number;
}

/** 床に置いてある物の位置（x, y は中心、z は底の高さ。ほかの物の上に積んであれば 0 より上） */
export interface FloorPos {
  x: number;
  y: number;
  z: number;
  /** 向き（true なら長い辺が y 方向） */
  turn: boolean;
}

/** ゴミの種類。紙くず・お菓子の袋は最初から床にある。小枝・葉っぱは鳥が持ってくる */
export type TrashKind = 'paper' | 'snack' | 'twig' | 'leaf';

export interface TrashDef {
  id: string;
  kind: TrashKind;
  /** 中心から端までのだいたいの長さ */
  r: number;
  /** 色のちがい（0〜1） */
  tint: number;
}

export interface RoomState {
  /** 本棚の段ごとの本の id。0番目が左端 */
  levels: string[][];
  /** 決まった置き場の id → 置いてある物の id */
  spots: Record<string, string>;
  /** 床にある物（しまう物とゴミ） */
  floor: Record<string, FloorPos>;
  /** まだ捨てていないゴミ */
  trash: Record<string, TrashDef>;
  /** 床に広げてある服（たたむと消える。しまってある服はいつもたたんである）。ないときは、どれも広げていない */
  spread?: Record<string, true>;
}

export type Loc =
  | { at: 'shelf'; level: number; index: number }
  | { at: 'spot'; spot: string }
  | { at: 'floor'; pos: FloorPos }
  | { at: 'gone' };

/** しまう先 */
export type Dest = { at: 'shelf'; level: number } | { at: 'spot'; spot: string };

/** 物を描く・つかむときの置き方。(x, y, z) は底の真ん中 */
export interface Pose {
  x: number;
  y: number;
  z: number;
  /** 'y' なら横幅が x 方向、'x' なら横幅が y 方向 */
  face: 'x' | 'y';
  /** 寝かせている（床の上の本・クッション） */
  lying: boolean;
  /** 広げてある（床の上の服） */
  spread?: boolean;
}
