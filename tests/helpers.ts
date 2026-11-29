import { CONFIG } from '../src/config';
import type { Format, StageBook } from '../src/types';

let n = 0;

/** テスト用の本。指定しなかった項目は適当な値 */
export function book(p: Partial<StageBook> & { format?: Format } = {}): StageBook {
  n++;
  const format = p.format ?? '文庫';
  return {
    id: p.id ?? `b${n}`,
    title: p.title ?? `本${n}`,
    author: p.author ?? `作者${n}`,
    authorKana: p.authorKana ?? `さくしゃ${n}`,
    year: p.year ?? 1900 + n,
    yearNote: '',
    yearSource: '',
    genre: p.genre ?? 'X',
    format,
    color: p.color ?? '#33373a',
    thicknessMm: p.thicknessMm ?? 15,
    heightMm: p.heightMm ?? CONFIG.formats[format].heightMm,
  };
}
