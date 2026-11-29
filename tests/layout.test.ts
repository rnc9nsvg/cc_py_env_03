import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { BOOKS } from '../src/data/books';
import { generateStage } from '../src/stage/generate';
import { computeScale } from '../src/view/layout';

const stage = generateStage(BOOKS, 42);
const width = stage.shelves[0]!.widthMm;

describe('computeScale', () => {
  const screens = [
    { name: 'スマホ縦', w: 360, h: 640 },
    { name: 'iPhone', w: 390, h: 664 },
    { name: 'タブレット', w: 820, h: 1180 },
    { name: 'PC', w: 1280, h: 800 },
  ];

  it.each(screens)('$name：本棚が画面からはみ出さず、縦は決めた範囲でだけ縮む', ({ w, h }) => {
    const avail = Math.min(w, 720) - 32 - 28;
    const s = computeScale(stage, avail, { width: w, height: h });
    expect(width * s.h).toBeLessThanOrEqual(avail + 0.01);
    expect(s.v).toBeLessThanOrEqual(s.h);
    const minRatio = w >= CONFIG.layout.wideMinWidthPx ? CONFIG.layout.wideMinVerticalRatio : CONFIG.layout.minVerticalRatio;
    expect(s.v / s.h).toBeGreaterThanOrEqual(minRatio - 1e-9);
  });

  it('本の厚みと段の幅の比率は、画面が変わっても同じ（横は1つの倍率だけ）', () => {
    const a = computeScale(stage, 300, { width: 360, height: 640 });
    const b = computeScale(stage, 600, { width: 1280, height: 800 });
    const book = Object.values(stage.books)[0]!;
    expect((book.thicknessMm * a.h) / (width * a.h)).toBeCloseTo((book.thicknessMm * b.h) / (width * b.h), 10);
  });
});
