import { describe, expect, it } from 'vitest';
import { checkRoom, levelCapacity, ROOM, spotsOf } from '../src/data/room';
import type { RoomDef } from '../src/types';

const clone = (): RoomDef => JSON.parse(JSON.stringify(ROOM)) as RoomDef;
const count = (r: RoomDef, kind: string) => r.items.filter((it) => r.shapes[it.shape].kind === kind).length;

describe('data/room.json', () => {
  it('問題なく読み込める', () => {
    expect(checkRoom(ROOM)).toEqual([]);
  });

  it('M2 の部屋：本棚3段・本22冊（全部同じ形）、おもちゃ棚6マス・おもちゃ5個、マグの棚4か所・マグ3個、ソファ3席・クッション3個', () => {
    expect(ROOM.bookshelf.levels).toHaveLength(3);
    const books = ROOM.items.filter((it) => ROOM.shapes[it.shape].kind === 'book');
    expect(books).toHaveLength(22);
    expect(new Set(books.map((b) => b.shape))).toEqual(new Set(['book']));
    const spots = spotsOf(ROOM);
    expect(spots.filter((s) => s.kind === 'toy')).toHaveLength(6);
    expect(count(ROOM, 'toy')).toBe(5);
    expect(new Set(ROOM.items.filter((it) => ROOM.shapes[it.shape].kind === 'toy').map((it) => it.shape))).toEqual(new Set(['ball', 'block', 'car']));
    expect(spots.filter((s) => s.kind === 'mug')).toHaveLength(4);
    expect(count(ROOM, 'mug')).toBe(3);
    expect(spots.filter((s) => s.kind === 'cushion')).toHaveLength(3);
    expect(count(ROOM, 'cushion')).toBe(3);
  });

  it('本はどの段にも入る高さで、本棚全体に入りきる', () => {
    for (const lv of ROOM.bookshelf.levels) expect(ROOM.shapes.book.h).toBeLessThanOrEqual(lv.h);
    expect(levelCapacity(ROOM) * ROOM.bookshelf.levels.length).toBeGreaterThanOrEqual(22);
  });

  it('置き場の id は重ならない', () => {
    const ids = spotsOf(ROOM).map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('おかしなデータは見つけて知らせる', () => {
    const r = clone();
    r.items.push({ ...(r.items[0] as RoomDef['items'][number]) });
    r.items.push({ id: 'x1', shape: 'robot' as never, color: '#123456' });
    r.items.push({ id: 'x2', shape: 'ball', color: 'red' });
    r.bookshelf.levels[1] = { z: 1.6, h: 5 };
    const errors = checkRoom(r);
    expect(errors.some((e) => e.includes('重複'))).toBe(true);
    expect(errors.some((e) => e.includes('robot'))).toBe(true);
    expect(errors.some((e) => e.includes('x2 の色'))).toBe(true);
    expect(errors.some((e) => e.includes('2段目の高さ'))).toBe(true);
  });

  it('物が置き場に入りきらないときや、大きすぎるときは知らせる', () => {
    const r = clone();
    for (let i = 0; i < 40; i++) r.items.push({ id: `extra${i}`, shape: 'book', color: '#336699' });
    for (let i = 0; i < 2; i++) r.items.push({ id: `toyx${i}`, shape: 'block', color: '#336699' });
    r.shapes.mug = { ...r.shapes.mug, h: 2 };
    const errors = checkRoom(r);
    expect(errors.some((e) => e.includes('本が本棚に入りきらない'))).toBe(true);
    expect(errors.some((e) => e.includes('おもちゃがおもちゃ棚に入りきらない'))).toBe(true);
    expect(errors.some((e) => e.includes('マグが棚に入らない'))).toBe(true);
  });

  it('家具が重なっていたら知らせる', () => {
    const r = clone();
    r.sofa = { ...r.sofa, y0: 5.0 };
    r.mugShelf = { ...r.mugShelf, x0: 6.5 };
    const errors = checkRoom(r);
    expect(errors.some((e) => e.includes('本棚とソファが重なっている'))).toBe(true);
    expect(errors.some((e) => e.includes('右の壁'))).toBe(true);
  });
});
