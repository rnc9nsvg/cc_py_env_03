import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { BOOKS } from '../src/data/books';
import { generateStage } from '../src/stage/generate';
import { chooseMode, computeScale } from '../src/view/layout';

const stage = generateStage(BOOKS, 42);
const L = CONFIG.layout;
const widthMm = stage.shelves[0]!.widthMm;
const totalWidthMm = stage.shelves.reduce((s, x) => s + x.widthMm, 0);

describe('chooseMode', () => {
  it.each([
    { name: 'スマホ縦', w: 390, h: 664, mode: 'stack' },
    { name: 'スマホ横', w: 664, h: 390, mode: 'stack' },
    { name: 'タブレット縦', w: 820, h: 1180, mode: 'stack' },
    { name: 'タブレット横', w: 1180, h: 820, mode: 'side' },
    { name: 'PC', w: 1280, h: 800, mode: 'side' },
  ])('$name は $mode', ({ w, h, mode }) => {
    expect(chooseMode({ width: w, height: h })).toBe(mode);
  });
});

describe('computeScale', () => {
  it.each([
    { name: 'スマホ縦', w: 360, h: 640 },
    { name: 'iPhone', w: 390, h: 664 },
    { name: 'タブレット縦', w: 820, h: 1180 },
  ])('縦に積む（$name）：本棚がはみ出さず、縦は決めた範囲でだけ縮む', ({ w, h }) => {
    const avail = Math.min(w, 720) - 32 - 28;
    const s = computeScale(stage, avail, { width: w, height: h });
    expect(s.mode).toBe('stack');
    expect(widthMm * s.h).toBeLessThanOrEqual(avail + 0.01);
    expect(s.v).toBeLessThanOrEqual(s.h);
    expect(s.v / s.h).toBeGreaterThanOrEqual(L.minVerticalRatio - 1e-9);
  });

  it.each([
    { name: 'PC', w: 1280, h: 800 },
    { name: '小さめのPC', w: 1024, h: 640 },
    { name: 'タブレット横', w: 1180, h: 820 },
  ])('横に並べる（$name）：3段とすき間が横幅に収まり、背の高い段が画面の高さに収まる', ({ w, h }) => {
    const avail = Math.min(w, 1120) - 32 - 28;
    const s = computeScale(stage, avail, { width: w, height: h });
    expect(s.mode).toBe('side');
    const gaps = L.sideGapPx * (stage.shelves.length - 1);
    expect(totalWidthMm * s.h + gaps).toBeLessThanOrEqual(avail + 0.01);
    expect(s.v).toBeLessThanOrEqual(s.h);
    expect(s.v / s.h).toBeGreaterThanOrEqual(L.sideMinVerticalRatio - 1e-9);
    const tallest = Math.max(...stage.shelves.map((x) => x.heightMm));
    expect(tallest * s.v).toBeLessThanOrEqual(h * 0.5);
  });

  it('本の厚みと段の幅の比率は、画面が変わっても同じ（横は1つの倍率だけ）', () => {
    const a = computeScale(stage, 300, { width: 360, height: 640 });
    const b = computeScale(stage, 1000, { width: 1280, height: 800 });
    const book = Object.values(stage.books)[0]!;
    expect((book.thicknessMm * a.h) / (widthMm * a.h)).toBeCloseTo((book.thicknessMm * b.h) / (widthMm * b.h), 10);
  });
});
