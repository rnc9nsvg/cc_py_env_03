import { describe, expect, it } from 'vitest';
import { BOOKS } from '../src/data/books';
import { evaluateShelfFit, fitScore } from '../src/eval/fit';
import { evaluate } from '../src/eval/score';
import { generateStage } from '../src/stage/generate';
import type { Placement, StageBook } from '../src/types';
import { book } from './helpers';

describe('evaluateShelfFit', () => {
  it('余りとぴったりを出す', () => {
    const spec = { widthMm: 50, heightMm: 205 };
    const f = evaluateShelfFit(spec, [book({ thicknessMm: 20 }), book({ thicknessMm: 30 })]);
    expect(f.remainingMm).toBe(0);
    expect(f.exact).toBe(true);
    const g = evaluateShelfFit(spec, [book({ thicknessMm: 20 })]);
    expect(g.remainingMm).toBe(30);
    expect(g.exact).toBe(false);
  });

  it('判型が全部同じなら背の高さそろい', () => {
    const spec = { widthMm: 100, heightMm: 205 };
    expect(evaluateShelfFit(spec, [book({ format: '新書' }), book({ format: '新書' })]).sameHeight).toBe(true);
    expect(evaluateShelfFit(spec, [book({ format: '新書' }), book({ format: '文庫' })]).sameHeight).toBe(false);
  });

  it('きっちり度は「1段以外ぴったり」で満点', () => {
    const exact = { usedMm: 1, widthMm: 1, remainingMm: 0, exact: true, sameHeight: false };
    const loose = { ...exact, remainingMm: 9, exact: false };
    expect(fitScore([exact, exact, loose])).toBe(1);
    expect(fitScore([exact, loose, loose])).toBeCloseTo(0.5);
    expect(fitScore([loose, loose, loose])).toBe(0);
  });
});

describe('evaluate', () => {
  it('生成時の分け方を段ごとに年代順にすると ★3', () => {
    const stage = generateStage(BOOKS, 42);
    const placement: Placement = {
      shelves: stage.solution.map((ids) =>
        ids.slice().sort((a, b) => (stage.books[a] as StageBook).year - (stage.books[b] as StageBook).year),
      ),
      cart: [],
    };
    const e = evaluate(stage, placement);
    expect(e.fit).toBe(1);
    expect(e.consistency).toBe(1);
    expect(e.stars).toBe(3);
    for (const s of e.shelves) expect(s.consistency.order?.rule ?? s.consistency.group?.rule).toBeDefined();
  });
});
