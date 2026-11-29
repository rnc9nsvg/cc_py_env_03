import raw from '../../data/books.json';
import type { Book, Format } from '../types';

export const FORMATS: readonly Format[] = ['文庫', '新書', '単行本', '大型本'];

const REQUIRED_STRINGS = ['id', 'title', 'author', 'authorKana', 'yearNote', 'yearSource', 'genre', 'color'] as const;

/** books.json の中身を確かめる。おかしなデータがあればエラーにする（推測で直さない） */
export function validateBooks(list: unknown): Book[] {
  if (!Array.isArray(list)) throw new Error('books.json は配列にしてください');
  const ids = new Set<string>();
  return list.map((item, i) => {
    const b = item as Record<string, unknown>;
    for (const key of REQUIRED_STRINGS) {
      if (typeof b[key] !== 'string' || (b[key] as string).trim() === '') {
        throw new Error(`${i}番目の本: ${key} がない`);
      }
    }
    if (!Number.isInteger(b.year)) throw new Error(`${b.id}: year が整数じゃない`);
    if (!FORMATS.includes(b.format as Format)) throw new Error(`${b.id}: format が判型の一覧にない`);
    if (!/^#[0-9a-f]{6}$/i.test(b.color as string)) throw new Error(`${b.id}: color は #rrggbb で書く`);
    if (ids.has(b.id as string)) throw new Error(`${b.id}: id が重複している`);
    ids.add(b.id as string);
    return b as unknown as Book;
  });
}

export const BOOKS: Book[] = validateBooks(raw);
