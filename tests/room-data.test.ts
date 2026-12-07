import { describe, expect, it } from 'vitest';
import { BOOK_GAP, CAT_H, checkRoom, innerRange, levelCapacity, spotsOf } from '../src/data/room';
import { ROOM } from './helpers';
import type { RoomDef } from '../src/types';

const clone = (): typeof ROOM => JSON.parse(JSON.stringify(ROOM)) as typeof ROOM;
const count = (r: RoomDef, kind: string) => r.items.filter((it) => r.shapes[it.shape].kind === kind).length;

describe('data/rooms/living.json（リビング）', () => {
  it('問題なく読み込める', () => {
    expect(checkRoom(ROOM)).toEqual([]);
  });

  it('ゴミ屋敷の部屋（7×7）：本棚3段（1段10冊）・本20冊（全部同じ形）、おもちゃ棚6マス・おもちゃ5個、マグの棚3か所・マグ3個、ソファ2席・クッション2個', () => {
    expect(ROOM.size).toEqual({ w: 7, d: 7, h: 6.5 });
    expect(ROOM.bookshelf.levels).toHaveLength(3);
    expect(levelCapacity(ROOM)).toBe(10);
    const books = ROOM.items.filter((it) => ROOM.shapes[it.shape].kind === 'book');
    expect(books).toHaveLength(20);
    expect(new Set(books.map((b) => b.shape))).toEqual(new Set(['book']));
    const spots = spotsOf(ROOM);
    expect(spots.filter((s) => s.kind === 'toy')).toHaveLength(6);
    expect(count(ROOM, 'toy')).toBe(5);
    expect(new Set(ROOM.items.filter((it) => ROOM.shapes[it.shape].kind === 'toy').map((it) => it.shape))).toEqual(new Set(['ball', 'block', 'car']));
    expect(spots.filter((s) => s.kind === 'mug')).toHaveLength(3);
    expect(count(ROOM, 'mug')).toBe(3);
    expect(spots.filter((s) => s.kind === 'cushion')).toHaveLength(2);
    expect(count(ROOM, 'cushion')).toBe(2);
  });

  it('M3 で足した物：窓辺2か所・植木鉢2個、服の棚4マス・服4個（Tシャツ2枚・くつした2足）', () => {
    const spots = spotsOf(ROOM);
    expect(spots.filter((s) => s.kind === 'plant')).toHaveLength(2);
    expect(count(ROOM, 'plant')).toBe(2);
    expect(spots.filter((s) => s.kind === 'cloth')).toHaveLength(4);
    expect(count(ROOM, 'cloth')).toBe(4);
    expect(ROOM.items.filter((it) => it.shape === 'shirt')).toHaveLength(2);
    expect(ROOM.items.filter((it) => it.shape === 'socks')).toHaveLength(2);
  });

  it('洗濯かごはなくして、服の棚（2段×2マス）にした。服には広げたときの大きさがあって、たたんだときより大きい', () => {
    expect('basket' in ROOM).toBe(false);
    expect(spotsOf(ROOM).filter((s) => s.kind === 'cloth').map((s) => s.id)).toEqual(['cloth1', 'cloth2', 'cloth3', 'cloth4']);
    for (const id of ['shirt', 'socks'] as const) {
      const sh = ROOM.shapes[id];
      expect(sh.spread).toBeDefined();
      expect(sh.spread!.w * sh.spread!.d).toBeGreaterThan(sh.w * sh.d * 1.5);
      expect(sh.spread!.h).toBeLessThan(sh.h);
    }
  });

  it('最初に床に出すのは35個：本10・おもちゃ3・マグ2・クッション1・植木鉢1・服2・ゴミ16', () => {
    const { _comment, ...start } = ROOM.start as typeof ROOM.start & { _comment?: string };
    expect(start).toEqual({ book: 10, toy: 3, mug: 2, cushion: 1, plant: 1, cloth: 2, trash: 16 });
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
    r.sofa = { ...r.sofa, y0: 4.0 };
    r.mugShelf = { ...r.mugShelf, x0: 4.5 };
    const errors = checkRoom(r);
    expect(errors.some((e) => e.includes('本棚とソファが重なっている'))).toBe(true);
    expect(errors.some((e) => e.includes('右の壁'))).toBe(true);
  });

  it('窓辺がおもちゃ棚にかかる・服の棚がおもちゃ棚やゴミ箱と重なる・服の棚に乗った猫がマグの棚にぶつかるときは知らせる', () => {
    let r = clone();
    r.windowsill = { ...r.windowsill, over: 0.5 };
    expect(checkRoom(r).some((e) => e.includes('右の壁'))).toBe(true);
    r = clone();
    r.clothShelf = { ...r.clothShelf, x0: 3.0 };
    expect(checkRoom(r).some((e) => e.includes('おもちゃ棚と服の棚が重なっている'))).toBe(true);
    r = clone();
    r.clothShelf = { ...r.clothShelf, depth: 8.2 };
    expect(checkRoom(r).some((e) => e.includes('服の棚とゴミ箱が重なっている'))).toBe(true);
    // 服の棚に乗った猫の頭が、マグの棚の背板の下の端（z − 0.15）をこえるかどうか（猫の高さは CONFIG.cat.size で変わる）
    const limit = ROOM.mugShelf.z - 0.15 - CAT_H;
    r = clone();
    r.clothShelf = { ...r.clothShelf, height: limit + 0.05 };
    expect(checkRoom(r).some((e) => e.includes('マグの棚にぶつかる'))).toBe(true);
    r = clone();
    r.clothShelf = { ...r.clothShelf, height: limit - 0.05 };
    expect(checkRoom(r).some((e) => e.includes('マグの棚にぶつかる'))).toBe(false);
  });

  it('植木鉢・服が置き場に入りきらないときや、大きすぎるときは知らせる', () => {
    const r = clone();
    r.items.push({ id: 'plantx', shape: 'plant', color: '#336699' });
    for (let i = 0; i < 2; i++) r.items.push({ id: `clothx${i}`, shape: 'socks', color: '#336699' });
    r.shapes.shirt = { ...r.shapes.shirt, w: 1.2 };
    r.shapes.plant = { ...r.shapes.plant, d: 0.9 };
    const errors = checkRoom(r);
    expect(errors.some((e) => e.includes('植木鉢が窓辺に入りきらない'))).toBe(true);
    expect(errors.some((e) => e.includes('服が服の棚に入りきらない'))).toBe(true);
    expect(errors.some((e) => e.includes('服（shirt）が服の棚のマスに入らない'))).toBe(true);
    expect(errors.some((e) => e.includes('植木鉢（plant）が窓辺に入らない'))).toBe(true);
  });
});

describe('服の広げたときの大きさ', () => {
  const clone = () => JSON.parse(JSON.stringify(ROOM)) as RoomDef;
  it('服に広げたときの大きさがないときや、0以下のときは知らせる', () => {
    let r = clone();
    delete r.shapes.socks.spread;
    expect(checkRoom(r).some((e) => e.includes('服（socks）に広げたときの大きさ（spread）がない'))).toBe(true);
    r = clone();
    r.shapes.shirt.spread = { w: 0, d: 1, h: 0.05 };
    expect(checkRoom(r).some((e) => e.includes('形 shirt の広げたときの大きさが0以下'))).toBe(true);
  });
});
