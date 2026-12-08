/**
 * 長さの単位は「マス」（1マス＝床板1枚の幅）。
 * x は右の壁ぞい（奥から右手前へ）、y は左の壁ぞい（奥から左手前へ）、z は高さ。
 */

/**
 * しまう場所の種類。plant は植木鉢（庭では中くらいの鉢）、bigPot・smallPot は庭の大きい鉢・小さい鉢。
 * plate・bowl・pan・fruit・spice はキッチン（お皿・お椀・鍋とフライパン・果物・調味料のびん）。
 * pillow・plush・garment・clock・bag は寝室（枕・ぬいぐるみ・ハンガーにかける洋服・目覚まし時計・かばんと帽子）
 */
export type Kind =
  | 'book'
  | 'toy'
  | 'mug'
  | 'cushion'
  | 'plant'
  | 'cloth'
  | 'bigPot'
  | 'smallPot'
  | 'plate'
  | 'bowl'
  | 'pan'
  | 'fruit'
  | 'spice'
  | 'pillow'
  | 'plush'
  | 'garment'
  | 'clock'
  | 'bag';

export type ShapeId =
  | 'book'
  | 'ball'
  | 'block'
  | 'car'
  | 'mug'
  | 'cushion'
  | 'plant'
  | 'shirt'
  | 'socks'
  | 'bigPot'
  | 'smallPot'
  | 'plate'
  | 'bowl'
  | 'pot'
  | 'pan'
  | 'apple'
  | 'orange'
  | 'banana'
  | 'bottle'
  | 'pillow'
  | 'bear'
  | 'rabbit'
  | 'dress'
  | 'blouse'
  | 'jacket'
  | 'clock'
  | 'bag'
  | 'hat';

/** 猫が乗る家具 */
export type Furniture =
  | 'bookshelf'
  | 'toyShelf'
  | 'mugShelf'
  | 'sofa'
  | 'windowsill'
  | 'clothShelf'
  | 'brickStand'
  | 'plantStand'
  | 'cupboard'
  | 'stove'
  | 'fruitBasket'
  | 'spiceRack'
  | 'bed'
  | 'closet'
  | 'hooks';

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
  /** 重ねてしまう物（お皿・お椀）だけ：重ねたとき、1つ上の物が乗る高さ（お椀は中に入るので、高さ h より小さい） */
  nest?: number;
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
  /** 寝室のナイトテーブル（小さい本棚）だけ：天板に目覚まし時計を置く所の数。あると、ナイトテーブルの絵になる */
  clockSpots?: number;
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

/** ゴミ箱（庭では落ち葉の袋）。落ち葉・小枝・葉っぱも、ここに捨てる */
export interface BinDef {
  x: number;
  y: number;
  r: number;
  h: number;
  /** 落ち葉の袋（庭）。袋の絵になって、名前も「落ち葉の袋」になる */
  bag?: boolean;
}

/** 庭の左の塀ぞいの、レンガの台。大きい鉢を1か所に1つずつ。前は +x */
export interface BrickStandDef {
  y0: number;
  y1: number;
  depth: number;
  /** 上の面の高さ */
  height: number;
  spots: number;
}

/**
 * 庭の右の壁（家の外壁）ぞいの、2段のひな壇。前（手前）の低い段に中くらいの鉢、奥の高い段に小さい鉢。前は +y
 */
export interface PlantStandDef {
  x0: number;
  x1: number;
  /** 前の段の手前の端（壁から） */
  depth: number;
  /** 奥の段の手前の端（壁から）。前の段は split〜depth */
  split: number;
  /** 前の段の上の面の高さ */
  lowZ: number;
  /** 奥の段の上の面の高さ */
  topZ: number;
  /** 前の段の置き場の数（中くらいの鉢） */
  lowSpots: number;
  /** 奥の段の置き場の数（小さい鉢） */
  topSpots: number;
}

/** 食器棚の段。kind の物（お皿かお椀）を、stacks か所に重ねる。1か所に cap 個まで */
export interface CupboardLevel {
  /** 段の床（棚板の上の面）の高さ */
  z: number;
  /** 入る高さ */
  h: number;
  kind: Kind;
  stacks: number;
  cap: number;
}

/** キッチンの左の壁ぞいの食器棚。お皿・お椀を、段の重ねる所に重ねる。前は +x */
export interface CupboardDef {
  y0: number;
  y1: number;
  depth: number;
  height: number;
  /** 側板の厚み */
  side: number;
  /** 棚板の厚み */
  board: number;
  /** 下の段から順に */
  levels: CupboardLevel[];
}

/**
 * キッチンの右の壁ぞいのカウンター。天板の上に、コンロ（口に鍋かフライパンを1つずつ）と果物かご（果物を1つずつ）。前は +y
 */
export interface CounterDef {
  x0: number;
  x1: number;
  depth: number;
  /** 天板の上の面の高さ */
  height: number;
  /** 天板の厚み */
  top: number;
  /** コンロ（x0〜x1 に、口を burners か所） */
  stove: { x0: number; x1: number; burners: number };
  /** 果物かご（x0〜x1、奥行き depth、ふちの高さ h。果物を spots か所） */
  basket: { x0: number; x1: number; depth: number; h: number; spots: number };
}

/** キッチンの右の壁にかけた調味料ラック。rows 段、1段に spots か所。前は +y */
export interface SpiceRackDef {
  x0: number;
  x1: number;
  depth: number;
  /** いちばん下の板の高さ */
  z: number;
  board: number;
  /** 板と板のあいだ */
  gap: number;
  rows: number;
  spots: number;
}

/**
 * 寝室の左の壁ぞいのベッド。頭の板を壁（x = 0）につけて、足は +x。
 * 頭のほうに枕を pillows か所、布団の上の足のほうにぬいぐるみを plush か所。布団は duvetX0〜length にかかる
 */
export interface BedDef {
  y0: number;
  y1: number;
  /** 長さ（x 方向。頭の板もふくむ） */
  length: number;
  /** マットレスの上の面の高さ */
  mattressZ: number;
  /** 頭の板の厚みと高さ */
  head: number;
  headH: number;
  /** 足の板の高さ */
  footH: number;
  /** 布団の頭のほうの端（x）。枕は頭の板〜ここに置く */
  duvetX0: number;
  pillows: number;
  plush: number;
}

/**
 * 寝室の右の壁ぞいのクローゼット（扉なし）。棒にハンガーで洋服をかける。前は +y。
 * 洋服は棒の奥（x0 の側）から詰めてかける。かけられる数は slots
 */
export interface ClosetDef {
  x0: number;
  x1: number;
  depth: number;
  height: number;
  /** 側板の厚み */
  side: number;
  /** 底板・天板の厚み */
  board: number;
  /** ハンガーをかける棒の高さ（洋服の上の端） */
  railZ: number;
  slots: number;
}

/** 寝室の左の壁のフック。y0〜y1 に spots か所。z はフックの高さ（かばん・帽子の上の端） */
export interface HooksDef {
  y0: number;
  y1: number;
  z: number;
  spots: number;
}

/** 庭の木。奥の角に1本。風が吹くと、ここから落ち葉が舞い落ちる */
export interface TreeDef {
  x: number;
  y: number;
  /** 幹の太さ（半径） */
  r: number;
  /** 幹の高さ（枝葉の真ん中の高さ） */
  trunkH: number;
  /** 枝葉の広がり（半径） */
  crown: number;
}

/** 外（庭）の部屋。あると、床は芝生、左の奥は塀、右の奥は家の外壁（窓）になり、木が立つ */
export interface OutdoorDef {
  /** 左の塀の高さ */
  fenceH: number;
  tree: TreeDef;
  /** 鳥が出入りする所（塀の上の空） */
  birdGate: { x: number; y: number; z: number };
}

/** 部屋を開いたときの散らかり方（山の積み方）のうち、部屋ごとに変えられるもの。ないものは src/config.ts の pile */
export interface PileOverride {
  count?: [number, number];
  share?: number;
  radius?: number;
  maxHeight?: number;
  gap?: number;
  /** ゴミの種類の割合（庭は落ち葉だけ） */
  trashMix?: Partial<Record<TrashKind, number>>;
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
  /** 部屋ごとにシードをずらす番号（部屋を足した順。部屋ボタンの並びを変えても、散らかり方が変わらないように）。0 の部屋はシードそのまま */
  seedNo: number;
  size: { w: number; d: number; h: number };
  shapes: Record<ShapeId, ShapeDef>;
  bookshelf?: BookshelfDef;
  toyShelf?: ToyShelfDef;
  mugShelf?: MugShelfDef;
  sofa?: SofaDef;
  windowsill?: WindowsillDef;
  /** 服の棚（右の壁ぞいの床）。たたんだ服をマスに1つずつ。形はおもちゃ棚と同じ */
  clothShelf?: ToyShelfDef;
  /** レンガの台（庭の左の塀ぞい）。大きい鉢 */
  brickStand?: BrickStandDef;
  /** ひな壇（庭の右の壁ぞい）。中くらいの鉢と小さい鉢 */
  plantStand?: PlantStandDef;
  /** 食器棚（キッチンの左の壁ぞい）。お皿・お椀を重ねる */
  cupboard?: CupboardDef;
  /** カウンター（キッチンの右の壁ぞい）。コンロ（鍋・フライパン）と果物かご */
  counter?: CounterDef;
  /** 調味料ラック（キッチンの右の壁）。調味料のびん */
  spiceRack?: SpiceRackDef;
  /** ベッド（寝室の左の壁ぞい）。枕・ぬいぐるみ。布団をタップで整える */
  bed?: BedDef;
  /** クローゼット（寝室の右の壁ぞい）。洋服をハンガーにかける */
  closet?: ClosetDef;
  /** 壁のフック（寝室の左の壁）。かばん・帽子 */
  hooks?: HooksDef;
  /** 外（庭）。あると、芝生・塀・家の外壁・木になる。風が吹く */
  outdoor?: OutdoorDef;
  /** 床の物とゴミがこの数以上なら、散らかっていても猫・鳥・風が来ない（ないときは src/config.ts の visit.maxMess） */
  maxMess?: number;
  bin: BinDef;
  window: { x0: number; x1: number; z0: number; z1: number };
  catRest: { x: number; y: number };
  /** 部屋を開いたときに床に散らかっている数（書いていない種類は 0） */
  start: Partial<Record<Kind, number>> & { trash: number };
  /** 部屋を開いたときの山の積み方（ないものは src/config.ts の pile） */
  pile?: PileOverride;
  items: ItemDef[];
}

/**
 * 決まった置き場（おもちゃ棚のマス・マグの棚・ソファの席・窓辺・服の棚のマス・レンガの台・ひな壇）。data/rooms/*.json から計算して作る。
 * 物は (x, y, z) を底の真ん中にして置く。
 */
export interface Spot {
  id: string;
  kind: Exclude<Kind, 'book'>;
  /** どの家具の置き場か（猫が乗る家具） */
  furniture: Furniture;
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
  /** つるす置き場（フック）。z は物の上の端（物の底は z − 物の高さ） */
  hang?: boolean;
}

/**
 * 重ねる所（食器棚）。物を下から順に重ねる。いちばん上に乗せる。data/rooms/*.json から計算して作る。
 * (x, y, z) はいちばん下の物の底の真ん中。plane・u0〜u1・z0〜z1 は、置く判定に使う面の上の四角（Spot と同じ）
 */
export interface Stack extends Spot {
  /** 重ねられる数 */
  cap: number;
}

/** 床に置いてある物の位置（x, y は中心、z は底の高さ。ほかの物の上に積んであれば 0 より上） */
export interface FloorPos {
  x: number;
  y: number;
  z: number;
  /** 向き（true なら長い辺が y 方向） */
  turn: boolean;
}

/** ゴミの種類。紙くず・お菓子の袋は最初から床にある。小枝・葉っぱは鳥が持ってくる。落ち葉は庭（最初から・風で木から落ちる） */
export type TrashKind = 'paper' | 'snack' | 'twig' | 'leaf' | 'fallen';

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
  /** 重ねる所（食器棚）の id → 重ねてある物の id（下から順に）。重ねる所がない部屋には無い */
  stacks?: Record<string, string[]>;
  /** クローゼットの棒にかけてある洋服の id。0番目が奥（x0 の側）。クローゼットがない部屋には無い */
  rail?: string[];
  /** ベッドの布団が乱れているか（乱れていると、散らかっている数に1つ入る）。ベッドがない部屋には無い */
  messyBed?: boolean;
  /**
   * 床の水たまり（猫が落としたマグ・調味料のびんからこぼれた）。id（「spill:こぼした物の id」）→ 水たまり。
   * 1つで、散らかっている数に1つ入る。ないときは、水たまりはない
   */
  spills?: Record<string, Spill>;
}

/** こぼれた物：water は水（マグ）、soy はしょうゆ（調味料のびん） */
export type Liquid = 'water' | 'soy';

/**
 * 床の水たまり。床を小さいマス（c 四方）に分けて、濡れているマスを持つ。なぞって拭いたマスは乾く。
 * 残りが少なくなったら（CONFIG.spill.doneRatio）、残りもぜんぶ消える
 */
export interface Spill {
  liquid: Liquid;
  /** 小さいマスを並べはじめる角（部屋の座標。x, y の小さい側） */
  x: number;
  y: number;
  /** 小さいマスの大きさ（マス） */
  c: number;
  /** 横（x 方向）と縦（y 方向）の、小さいマスの数（n×n に並べる） */
  n: number;
  /** n×n 個の小さいマスが濡れているか（'1' が濡れている）。y 方向に j 番目・x 方向に i 番目が [j * n + i] */
  wet: string;
  /** はじめに濡れていたマスの数 */
  n0: number;
}

export type Loc =
  | { at: 'shelf'; level: number; index: number }
  | { at: 'spot'; spot: string }
  | { at: 'stack'; stack: string; index: number }
  | { at: 'rail'; index: number }
  | { at: 'floor'; pos: FloorPos }
  | { at: 'gone' };

/** しまう先 */
export type Dest = { at: 'shelf'; level: number } | { at: 'spot'; spot: string } | { at: 'stack'; stack: string } | { at: 'rail' };

/** 物を描く・つかむときの置き方。(x, y, z) は底の真ん中 */
export interface Pose {
  x: number;
  y: number;
  z: number;
  /** 'y' なら横幅が x 方向、'x' なら横幅が y 方向 */
  face: 'x' | 'y';
  /** 寝かせている（床の上の本・クッション・洋服） */
  lying: boolean;
  /** 広げてある（床の上の服） */
  spread?: boolean;
}
