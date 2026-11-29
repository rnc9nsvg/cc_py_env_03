import { describe, expect, it } from 'vitest';
import { canPlace, initialPlacement, isAllPlaced, locate, moveToCart, moveToShelf, remainingWidth } from '../src/state/bookcase';
import type { Stage } from '../src/types';
import { book } from './helpers';

function makeStage(): Stage {
  const books = [
    book({ id: 'a', thicknessMm: 20 }),
    book({ id: 'b', thicknessMm: 30 }),
    book({ id: 'c', thicknessMm: 25 }),
    book({ id: 'big', thicknessMm: 20, format: '大型本' }),
  ];
  return {
    seed: 1,
    shelves: [
      { widthMm: 60, heightMm: 205 },
      { widthMm: 60, heightMm: 275 },
    ],
    books: Object.fromEntries(books.map((b) => [b.id, b])),
    initialCart: ['a', 'b', 'c', 'big'],
    solution: [],
  };
}

describe('本棚の状態', () => {
  it('最初は全部ブックトラック', () => {
    const p = initialPlacement(makeStage());
    expect(p.cart).toEqual(['a', 'b', 'c', 'big']);
    expect(p.shelves).toEqual([[], []]);
    expect(isAllPlaced(p)).toBe(false);
  });

  it('段に差し込むと左から詰めて並ぶ', () => {
    const s = makeStage();
    let p = initialPlacement(s);
    p = moveToShelf(s, p, 'a', 0, 0);
    p = moveToShelf(s, p, 'b', 0, 0);
    expect(p.shelves[0]).toEqual(['b', 'a']);
    expect(remainingWidth(s, p, 0)).toBe(10);
    expect(locate(p, 'a')).toEqual({ where: 'shelf', shelf: 0, index: 1 });
  });

  it('段より背が高い本は入らない', () => {
    const s = makeStage();
    const p = initialPlacement(s);
    expect(canPlace(s, p, 'big', 0)).toEqual({ ok: false, reason: 'tooTall', overMm: 52 });
    expect(canPlace(s, p, 'big', 1)).toEqual({ ok: true });
    expect(() => moveToShelf(s, p, 'big', 0, 0)).toThrow();
  });

  it('幅が足りないと入らない', () => {
    const s = makeStage();
    let p = initialPlacement(s);
    p = moveToShelf(s, p, 'a', 0, 0);
    p = moveToShelf(s, p, 'b', 0, 1);
    expect(canPlace(s, p, 'c', 0)).toEqual({ ok: false, reason: 'noRoom', shortMm: 15 });
  });

  it('同じ段の中で並べ直せる（自分の幅は空いているとみなす）', () => {
    const s = makeStage();
    let p = initialPlacement(s);
    p = moveToShelf(s, p, 'a', 0, 0);
    p = moveToShelf(s, p, 'b', 0, 1);
    expect(remainingWidth(s, p, 0)).toBe(10);
    p = moveToShelf(s, p, 'b', 0, 0);
    expect(p.shelves[0]).toEqual(['b', 'a']);
  });

  it('取り出してブックトラックに戻せる', () => {
    const s = makeStage();
    let p = initialPlacement(s);
    p = moveToShelf(s, p, 'a', 0, 0);
    p = moveToCart(p, 'a', 0);
    expect(p.shelves[0]).toEqual([]);
    expect(p.cart[0]).toBe('a');
    expect(p.cart.length).toBe(4);
  });
});
