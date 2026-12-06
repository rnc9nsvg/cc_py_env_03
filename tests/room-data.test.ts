import { describe, expect, it } from 'vitest';
import { BOOK_GAP, CAT_H, checkRoom, innerRange, levelCapacity, ROOM, spotsOf } from '../src/data/room';
import type { RoomDef } from '../src/types';

const clone = (): RoomDef => JSON.parse(JSON.stringify(ROOM)) as RoomDef;
const count = (r: RoomDef, kind: string) => r.items.filter((it) => r.shapes[it.shape].kind === kind).length;

describe('data/room.json', () => {
  it('問題なく読み込める', () => {
    expect(checkRoom(ROOM)).toEqual([]);
  });

  it('ゴミ屋敷の部屋：本棚4段（1段15冊）・本44冊（全部同じ形）、おもちゃ棚9マス・おもちゃ8個、マグの棚4か所・マグ4個、ソファ3席・クッション3個', () => {
    expect(ROOM.bookshelf.levels).toHaveLength(4);
    expect(levelCapacity(ROOM)).toBe(15);
    const books = ROOM.items.filter((it) => ROOM.shapes[it.shape].kind === 'book');
    expect(books).toHaveLength(44);
    expect(new Set(books.map((b) => b.shape))).toEqual(new Set(['book']));
    const spots = spotsOf(ROOM);
    expect(spots.filter((s) => s.kind === 'toy')).toHaveLength(9);
    expect(count(ROOM, 'toy')).toBe(8);
    expect(new Set(ROOM.items.filter((it) => ROOM.shapes[it.shape].kind === 'toy').map((it) => it.shape))).toEqual(new Set(['ball', 'block', 'car']));
    expect(spots.filter((s) => s.kind === 'mug')).toHaveLength(4);
    expect(count(ROOM, 'mug')).toBe(4);
    expect(spots.filter((s) => s.kind === 'cushion')).toHaveLength(3);
    expect(count(ROOM, 'cushion')).toBe(3);
  });

  it('M3 で足した物：窓辺3か所・植木鉢3個、洗濯かご4か所・服4個（Tシャツ2枚・くつした2足）', () => {
    const spots = spotsOf(ROOM);
    expect(spots.filter((s) => s.kind === 'plant')).toHaveLength(3);
    expect(count(ROOM, 'plant')).toBe(3);
    expect(spots.filter((s) => s.kind === 'cloth')).toHaveLength(4);
    expect(count(ROOM, 'cloth')).toBe(4);
    expect(ROOM.items.filter((it) => it.shape === 'shirt')).toHaveLength(2);
    expect(ROOM.items.filter((it) => it.shape === 'socks')).toHaveLength(2);
  });

  it('最初に床に出すのは70個：本24・おもちゃ6・マグ3・クッション2・植木鉢1・服4・ゴミ30', () => {
    const { _comment, ...start } = ROOM.start as typeof ROOM.start & { _comment?: string };
    expect(start).toEqual({ book: 24, toy: 6, mug: 3, cushion: 2, plant: 1, cloth: 4, trash: 30 });
  });

  it('ラグはない（片付けに関係しないので、なくした）', () => {
    expect('rug' in ROOM).toBe(false);
  });

  it('本はどの段にも入る高さで、本棚全体に入りきる', () => {
    for (const lv of ROOM.bookshelf.levels) expect(ROOM.shapes.book.h).toBeLessThanOrEqual(lv.h);
    expect(levelCapacity(ROOM) * ROOM.bookshelf.levels.length).toBeGreaterThanOrEqual(count(ROOM, 'book'));
  });

  it('本棚の段の幅は、本がちょうど入る幅：満杯にしても、段のはしに本が入らないすき間が残らない', () => {
    const [a, b] = innerRange(ROOM);
    const n = levelCapacity(ROOM);
    const used = n * ROOM.shapes.book.w + (n - 1) * BOOK_GAP;
    expect(b - a - used).toBeGreaterThanOrEqual(-1e-9);
    expect(b - a - used).toBeLessThan(0.01);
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

  it('窓辺がおもちゃ棚にかかる・洗濯かごがおもちゃ棚やゴミ箱と重なる・かごに乗った猫がマグの棚にぶつかるときは知らせる', () => {
    let r = clone();
    r.windowsill = { ...r.windowsill, over: 0.5 };
    expect(checkRoom(r).some((e) => e.includes('右の壁'))).toBe(true);
    r = clone();
    r.basket = { ...r.basket, x0: 4.0 };
    expect(checkRoom(r).some((e) => e.includes('おもちゃ棚と洗濯かごが重なっている'))).toBe(true);
    r = clone();
    r.basket = { ...r.basket, depth: 8.2 };
    expect(checkRoom(r).some((e) => e.includes('洗濯かごとゴミ箱が重なっている'))).toBe(true);
    // かごに乗った猫の頭が、マグの棚の背板の下の端（z − 0.15）をこえるかどうか（猫の高さは CONFIG.cat.size で変わる）
    const limit = ROOM.mugShelf.z - 0.15 - CAT_H;
    r = clone();
    r.basket = { ...r.basket, height: limit + 0.05 };
    expect(checkRoom(r).some((e) => e.includes('マグの棚にぶつかる'))).toBe(true);
    r = clone();
    r.basket = { ...r.basket, height: limit - 0.05 };
    expect(checkRoom(r).some((e) => e.includes('マグの棚にぶつかる'))).toBe(false);
  });

  it('植木鉢・服が置き場に入りきらないときや、大きすぎるときは知らせる', () => {
    const r = clone();
    r.items.push({ id: 'plantx', shape: 'plant', color: '#336699' });
    for (let i = 0; i < 2; i++) r.items.push({ id: `clothx${i}`, shape: 'socks', color: '#336699' });
    r.shapes.shirt = { ...r.shapes.shirt, w: 0.9 };
    r.shapes.plant = { ...r.shapes.plant, d: 0.9 };
    const errors = checkRoom(r);
    expect(errors.some((e) => e.includes('植木鉢が窓辺に入りきらない'))).toBe(true);
    expect(errors.some((e) => e.includes('服が洗濯かごに入りきらない'))).toBe(true);
    expect(errors.some((e) => e.includes('服（shirt）が洗濯かごに入らない'))).toBe(true);
    expect(errors.some((e) => e.includes('植木鉢（plant）が窓辺に入らない'))).toBe(true);
  });
});
