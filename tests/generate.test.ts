import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { BOOKS } from '../src/data/books';
import { generateStage } from '../src/stage/generate';
import type { StageBook } from '../src/types';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7 + 1);

describe('generateStage', () => {
  it('同じシードなら同じステージ', () => {
    expect(generateStage(BOOKS, 123)).toEqual(generateStage(BOOKS, 123));
  });

  it.each(SEEDS)('シード %i でルールどおりに作れる', (seed) => {
    const s = generateStage(BOOKS, seed);
    const cfg = CONFIG.stage;
    const ids = Object.keys(s.books);

    // 冊数と大型本の上限
    expect(ids.length).toBe(cfg.shelfCount * cfg.booksPerShelf);
    expect(Object.values(s.books).filter((b) => b.format === '大型本').length).toBeLessThanOrEqual(cfg.maxLargeBooks);

    // 段はどれも同じ幅
    expect(new Set(s.shelves.map((x) => x.widthMm)).size).toBe(1);
    const width = s.shelves[0]!.widthMm;

    // 厚みは判型ごとの範囲に収まる
    for (const b of Object.values(s.books)) {
      const [min, max] = CONFIG.formats[b.format].thicknessMm;
      expect(b.thicknessMm).toBeGreaterThanOrEqual(min);
      expect(b.thicknessMm).toBeLessThanOrEqual(max);
    }

    // 生成時の分け方：1段以外はぴったり、残り1段の余りは設定の範囲
    const remains = s.solution.map((g) => width - g.reduce((sum, id) => sum + (s.books[id] as StageBook).thicknessMm, 0));
    expect(remains.filter((r) => r === 0).length).toBe(cfg.shelfCount - 1);
    const slack = remains.find((r) => r !== 0)!;
    expect(slack).toBeGreaterThanOrEqual(cfg.slackMm[0]);
    expect(slack).toBeLessThanOrEqual(cfg.slackMm[1]);

    // 分け方の中で、背の高さが段に入る
    s.solution.forEach((g, i) => {
      for (const id of g) expect((s.books[id] as StageBook).heightMm).toBeLessThanOrEqual(s.shelves[i]!.heightMm);
    });

    // ブックトラックには全部の本が1冊ずつ
    expect(s.initialCart.slice().sort()).toEqual(ids.slice().sort());
  });
});
