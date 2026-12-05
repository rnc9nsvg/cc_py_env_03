import { describe, expect, it } from 'vitest';
import { ROOM } from '../src/data/room';
import {
  bookOf,
  canPlace,
  clampToFloor,
  freeWidth,
  initialState,
  innerRange,
  insertBook,
  isClean,
  locate,
  placeOnFloor,
  slotsOf,
  throwAway,
  usedWidth,
} from '../src/state/room';
import type { RoomState } from '../src/types';

const novel = ROOM.books.find((b) => b.category === 'novel')!;
const zukan = ROOM.books.find((b) => b.category === 'zukan')!;
const ZUKAN_LEVEL = 0;
const NOVEL_LEVEL = 1;

/** すべての物の居場所がひとつずつになっているか */
function checkConsistent(s: RoomState): void {
  const seen = new Map<string, number>();
  for (const ids of s.levels) for (const id of ids) seen.set(id, (seen.get(id) ?? 0) + 1);
  for (const id of Object.keys(s.floor)) seen.set(id, (seen.get(id) ?? 0) + 1);
  for (const [id, n] of seen) expect(n, id).toBe(1);
  for (const b of ROOM.books) expect(seen.has(b.id), b.id).toBe(true);
  // 段からはみ出していない
  const [a, b] = innerRange(ROOM);
  s.levels.forEach((ids) => expect(usedWidth(ROOM, ids)).toBeLessThanOrEqual(b - a + 1e-9));
}

describe('最初の状態', () => {
  it('同じシードなら同じ散らかり方になる', () => {
    expect(initialState(ROOM, 7)).toEqual(initialState(ROOM, 7));
    expect(initialState(ROOM, 7)).not.toEqual(initialState(ROOM, 8));
  });

  it('決まった数の本と紙くずが床にあり、残りの本は自分の種類の段にある', () => {
    for (const seed of [1, 2, 3, 42, 999]) {
      const s = initialState(ROOM, seed);
      checkConsistent(s);
      const floorBooks = Object.keys(s.floor).filter((id) => bookOf(ROOM, id));
      expect(floorBooks).toHaveLength(ROOM.start.floorBooks);
      expect(Object.keys(s.trash)).toHaveLength(ROOM.start.trash);
      s.levels.forEach((ids, i) => {
        for (const id of ids) expect(bookOf(ROOM, id)?.category).toBe(ROOM.shelf.levels[i]?.category);
      });
      expect(isClean(s)).toBe(false);
    }
  });

  it('床の物は、壁・本棚・ゴミ箱にめり込んでいない', () => {
    const s = initialState(ROOM, 5);
    for (const p of Object.values(s.floor)) {
      const q = clampToFloor(ROOM, p.x, p.y, 0.1);
      expect(q.x).toBeCloseTo(p.x, 6);
      expect(q.y).toBeCloseTo(p.y, 6);
    }
  });
});

describe('段に入れられるか', () => {
  const s0: RoomState = { levels: [[], [], []], floor: {}, trash: {} };

  it('同じ種類の段なら入る', () => {
    expect(canPlace(ROOM, s0, novel.id, NOVEL_LEVEL)).toEqual({ ok: true });
    expect(canPlace(ROOM, s0, zukan.id, ZUKAN_LEVEL)).toEqual({ ok: true });
  });

  it('ちがう種類の段には入らない', () => {
    expect(canPlace(ROOM, s0, novel.id, ZUKAN_LEVEL)).toEqual({ ok: false, reason: 'category' });
    expect(canPlace(ROOM, s0, zukan.id, NOVEL_LEVEL)).toEqual({ ok: false, reason: 'category' });
  });

  it('紙くずは段に入らない', () => {
    expect(canPlace(ROOM, { ...s0, trash: { trash1: { id: 'trash1', r: 0.2 } } }, 'trash1', NOVEL_LEVEL)).toEqual({
      ok: false,
      reason: 'notBook',
    });
  });

  it('段がいっぱいなら入らない。同じ段の中で動かすだけなら入る', () => {
    const novels = ROOM.books.filter((b) => b.category === 'novel').map((b) => b.id);
    // 入るところまで1つの段に詰める（小説の段1つには、小説が全部は入らない）
    const [a, b] = innerRange(ROOM);
    const row: string[] = [];
    for (const id of novels) {
      if (usedWidth(ROOM, [...row, id]) > b - a) break;
      row.push(id);
    }
    const next = novels[row.length];
    expect(next).toBeDefined();
    const full: RoomState = { levels: [[], row, []], floor: {}, trash: {} };
    expect(freeWidth(ROOM, full, NOVEL_LEVEL)).toBeLessThan((bookOf(ROOM, next!)?.t ?? 0) + 0.015);
    expect(canPlace(ROOM, full, next!, NOVEL_LEVEL)).toEqual({ ok: false, reason: 'full' });
    expect(canPlace(ROOM, full, row[0]!, NOVEL_LEVEL)).toEqual({ ok: true });
  });
});

describe('差し込む・床に置く・捨てる', () => {
  it('差し込むと、後ろの本がずれて、空きは右端に残る', () => {
    const [n1, n2, n3] = ROOM.books.filter((b) => b.category === 'novel').map((b) => b.id);
    let s: RoomState = { levels: [[], [n1!, n2!], []], floor: {}, trash: {} };
    s = placeOnFloor(ROOM, s, n3!, 5, 5);
    s = insertBook(s, n3!, NOVEL_LEVEL, 1);
    expect(s.levels[NOVEL_LEVEL]).toEqual([n1, n3, n2]);
    expect(s.floor[n3!]).toBeUndefined();
    const slots = slotsOf(ROOM, s.levels[NOVEL_LEVEL]!);
    // 左端（手前）から隙間なく並ぶ
    expect(slots[0]!.y1).toBeCloseTo(innerRange(ROOM)[1], 9);
    for (let i = 1; i < slots.length; i++) expect(slots[i]!.y1).toBeLessThan(slots[i - 1]!.y0);
  });

  it('同じ段の中で並べ替えられる', () => {
    const [n1, n2, n3] = ROOM.books.filter((b) => b.category === 'novel').map((b) => b.id);
    const s: RoomState = { levels: [[], [n1!, n2!, n3!], []], floor: {}, trash: {} };
    expect(insertBook(s, n1!, NOVEL_LEVEL, 2).levels[NOVEL_LEVEL]).toEqual([n2, n3, n1]);
    expect(insertBook(s, n3!, NOVEL_LEVEL, 0).levels[NOVEL_LEVEL]).toEqual([n3, n1, n2]);
  });

  it('床に置くと、本棚やゴミ箱にめり込まないところへずれる', () => {
    const s: RoomState = { levels: [[], [novel.id], []], floor: {}, trash: {} };
    const a = placeOnFloor(ROOM, s, novel.id, 0.2, (ROOM.shelf.y0 + ROOM.shelf.y1) / 2);
    expect(a.floor[novel.id]!.x).toBeGreaterThan(ROOM.shelf.depth);
    expect(a.levels[NOVEL_LEVEL]).toEqual([]);
    const b = placeOnFloor(ROOM, s, novel.id, ROOM.bin.x, ROOM.bin.y);
    const p = b.floor[novel.id]!;
    expect(Math.hypot(p.x - ROOM.bin.x, p.y - ROOM.bin.y)).toBeGreaterThan(ROOM.bin.r);
    const c = placeOnFloor(ROOM, s, novel.id, -3, 99);
    expect(c.floor[novel.id]!.x).toBeGreaterThan(0);
    expect(c.floor[novel.id]!.y).toBeLessThan(ROOM.size.d);
  });

  it('紙くずを捨てると消える。本は捨てられない', () => {
    let s: RoomState = { levels: [[], [], []], floor: {}, trash: { trash1: { id: 'trash1', r: 0.2 } } };
    s = placeOnFloor(ROOM, s, 'trash1', 5, 5);
    s = placeOnFloor(ROOM, s, novel.id, 6, 6);
    expect(isClean(s)).toBe(false);
    const t = throwAway(s, 'trash1');
    expect(locate(t, 'trash1')).toEqual({ at: 'gone' });
    expect(t.trash).toEqual({});
    expect(throwAway(t, novel.id)).toBe(t);
    expect(isClean(insertBook(t, novel.id, NOVEL_LEVEL, 0))).toBe(true);
  });

  it('最初の状態から全部片付けると、きれいになる', () => {
    let s = initialState(ROOM, 11);
    for (const id of Object.keys(s.floor)) {
      if (s.trash[id]) {
        s = throwAway(s, id);
        continue;
      }
      const level = ROOM.shelf.levels.findIndex((_, i) => canPlace(ROOM, s, id, i).ok);
      expect(level, id).toBeGreaterThanOrEqual(0);
      s = insertBook(s, id, level, 0);
    }
    expect(isClean(s)).toBe(true);
    checkConsistent(s);
  });
});
