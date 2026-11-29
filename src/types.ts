export type Format = '文庫' | '新書' | '単行本' | '大型本';

/** data/books.json の1冊 */
export interface Book {
  id: string;
  title: string;
  author: string;
  /** 作者名順に並べるときの読み。日本人は姓名の読み、海外の作者は姓のカタカナ */
  authorKana: string;
  /** 初出の年（docs/books-notes.md の基準） */
  year: number;
  yearNote: string;
  yearSource: string;
  genre: string;
  /** 判型（ゲーム上の設定。実在の特定の版ではない） */
  format: Format;
  /** 背表紙の色（ゲーム上の設定） */
  color: string;
}

/** ステージに出てくる本。厚みはステージ生成のときに決まる */
export interface StageBook extends Book {
  thicknessMm: number;
  heightMm: number;
}

export interface ShelfSpec {
  widthMm: number;
  heightMm: number;
}

export interface Stage {
  seed: number;
  shelves: ShelfSpec[];
  books: Record<string, StageBook>;
  /** ブックトラックに最初に並ぶ順 */
  initialCart: string[];
  /** 生成時に作った「ぴったりにできる」分け方（テストとデバッグ用。画面には出さない） */
  solution: string[][];
}

/** どの本がどこにあるか。段ごと・ブックトラックごとに左からの順番 */
export interface Placement {
  shelves: string[][];
  cart: string[];
}
