import { describe, expect, it } from 'vitest';
import { checkRoom, ROOM } from '../src/data/room';
import type { RoomDef } from '../src/types';

const clone = (): RoomDef => JSON.parse(JSON.stringify(ROOM)) as RoomDef;

describe('data/room.json', () => {
  it('問題なく読み込める', () => {
    expect(checkRoom(ROOM)).toEqual([]);
  });

  it('M1 の部屋：段は3つ（下が図鑑、上の2段が小説）、小説16冊・図鑑6冊', () => {
    expect(ROOM.shelf.levels.map((l) => l.category)).toEqual(['zukan', 'novel', 'novel']);
    expect(ROOM.books.filter((b) => b.category === 'novel')).toHaveLength(16);
    expect(ROOM.books.filter((b) => b.category === 'zukan')).toHaveLength(6);
  });

  it('図鑑は小説の段より背が高い（大きさで見分けられる）', () => {
    const novelLevelH = Math.min(...ROOM.shelf.levels.filter((l) => l.category === 'novel').map((l) => l.h));
    for (const b of ROOM.books.filter((x) => x.category === 'zukan')) expect(b.h).toBeGreaterThan(novelLevelH);
  });

  it('おかしなデータは見つけて知らせる', () => {
    const r = clone();
    r.books.push({ ...(r.books[0] as RoomDef['books'][number]) });
    r.books.push({ id: 'x1', category: 'manga', t: 0.2, h: 0.8, depth: 0.5, color: '#123456' });
    r.shelf.levels[1] = { category: 'novel', z: 1.86, h: 5 };
    const errors = checkRoom(r);
    expect(errors.some((e) => e.includes('重複'))).toBe(true);
    expect(errors.some((e) => e.includes('manga'))).toBe(true);
    expect(errors.some((e) => e.includes('2段目の高さ'))).toBe(true);
  });

  it('種類の本が段に入りきらないときは知らせる', () => {
    const r = clone();
    for (let i = 0; i < 40; i++) r.books.push({ id: `extra${i}`, category: 'zukan', t: 0.5, h: 1.4, depth: 0.9, color: '#336699' });
    expect(checkRoom(r).some((e) => e.includes('入りきらない'))).toBe(true);
  });
});
