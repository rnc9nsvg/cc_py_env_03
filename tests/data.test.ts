import { describe, expect, it } from 'vitest';
import { BOOKS, validateBooks } from '../src/data/books';
import { colorGroup, textColorFor } from '../src/lib/color';

describe('data/books.json', () => {
  it('49冊ある', () => {
    expect(BOOKS.length).toBe(49);
  });

  it('年は初出の年で、ありえる範囲', () => {
    for (const b of BOOKS) {
      expect(b.year).toBeGreaterThanOrEqual(1800);
      expect(b.year).toBeLessThanOrEqual(2026);
    }
  });

  it('判型はどれも1冊以上ある', () => {
    const formats = new Set(BOOKS.map((b) => b.format));
    expect([...formats].sort()).toEqual(['単行本', '大型本', '文庫', '新書'].sort());
  });

  it('色はどのグループにも5冊以上ある（色別で並べられるように）', () => {
    const count = new Map<string, number>();
    for (const b of BOOKS) count.set(colorGroup(b.color), (count.get(colorGroup(b.color)) ?? 0) + 1);
    expect(count.size).toBe(7);
    for (const v of count.values()) expect(v).toBeGreaterThanOrEqual(5);
  });

  it('おかしなデータはエラーにする', () => {
    const ok = BOOKS[0]!;
    expect(() => validateBooks([{ ...ok, year: '1900' }])).toThrow();
    expect(() => validateBooks([{ ...ok, format: 'B5' }])).toThrow();
    expect(() => validateBooks([ok, ok])).toThrow();
    expect(() => validateBooks([{ ...ok, authorKana: '' }])).toThrow();
  });
});

describe('色', () => {
  it('色相でグループに分ける', () => {
    expect(colorGroup('#9b2f2a')).toBe('赤');
    expect(colorGroup('#d27a2e')).toBe('オレンジ');
    expect(colorGroup('#d6b03a')).toBe('黄色');
    expect(colorGroup('#3f6b3a')).toBe('緑');
    expect(colorGroup('#24406b')).toBe('青');
    expect(colorGroup('#6b4c8a')).toBe('紫');
    expect(colorGroup('#e8e4da')).toBe('白黒');
  });

  it('明るい背表紙には濃い文字', () => {
    expect(textColorFor('#ece9e2')).toBe('#2a2418');
    expect(textColorFor('#24406b')).toBe('#fbf6ea');
  });
});
