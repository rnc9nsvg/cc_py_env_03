import { describe, expect, it } from 'vitest';
import { evaluateShelfConsistency } from '../src/eval/consistency';
import { book } from './helpers';

// 色はすべて同じグループにならないよう、ばらばらにしておく
const COLORS = ['#9b2f2a', '#24406b', '#3f6b3a', '#d6b03a', '#6b4c8a', '#d27a2e', '#33373a', '#b03a34'];
// ジャンルが交互に並ぶ（ジャンル別とは読み取られない）
const GENRES = ['A', 'B', 'C', 'D', 'A', 'B', 'C', 'D'];
// 作者の読みもバラバラ（作者名順とは読み取られない）
const KANA = ['な', 'あ', 'ま', 'か', 'わ', 'さ', 'は', 'た'];

function shelf(years: number[], extra: (i: number) => Parameters<typeof book>[0] = () => ({})) {
  return years.map((year, i) =>
    book({ year, genre: GENRES[i % GENRES.length], color: COLORS[i % COLORS.length], authorKana: KANA[i % KANA.length], ...extra(i) }),
  );
}

describe('evaluateShelfConsistency', () => {
  it('年代順を読み取る', () => {
    const r = evaluateShelfConsistency(shelf([1890, 1905, 1914, 1925, 1934, 1950, 1987, 2003]));
    expect(r.label).toBe('年代順');
    expect(r.score).toBe(1);
    expect(r.brokenIds).toEqual([]);
  });

  it('1冊だけ逆の本を見つける', () => {
    const books = shelf([1890, 1905, 1914, 1987, 1925, 1934, 1950, 2003]);
    const r = evaluateShelfConsistency(books);
    expect(r.label).toBe('年代順（1冊だけ逆）');
    expect(r.brokenIds).toEqual([books[3]!.id]);
    expect(r.score).toBeCloseTo(7 / 8);
  });

  it('新しい順も年代順として読み取る', () => {
    const r = evaluateShelfConsistency(shelf([2003, 1987, 1950, 1934, 1925, 1914, 1905, 1890]));
    expect(r.label).toBe('年代順（新しい順）');
  });

  it('1ジャンルだけの段は「◯◯だけ」と、中の並びも出す', () => {
    const r = evaluateShelfConsistency(shelf([1890, 1905, 1914, 1925, 1934, 1950], () => ({ genre: '日本文学' })));
    expect(r.label).toBe('日本文学だけ・年代順');
  });

  it('ジャンルがまとまっていればジャンル別', () => {
    const genres = ['SF', 'SF', 'SF', 'ミステリー', 'ミステリー', '海外文学', '海外文学', '海外文学'];
    const years = [1950, 1890, 2003, 1905, 1987, 1914, 1934, 1925];
    const r = evaluateShelfConsistency(shelf(years, (i) => ({ genre: genres[i] })));
    expect(r.label).toBe('ジャンル別');
    expect(r.group?.rule).toBe('genre');
  });

  it('作者名順（あいうえお順）を読み取る', () => {
    const kana = ['あくたがわ', 'かわばた', 'だざい', 'なつめ', 'みしま', 'むらかみ', 'もり', 'よしもと'];
    const years = [1950, 1890, 2003, 1905, 1987, 1914, 1934, 1925];
    const r = evaluateShelfConsistency(shelf(years, (i) => ({ authorKana: kana[i] })));
    expect(r.label).toBe('作者名順');
  });

  it('作者名はひらがなとカタカナをまぜて比べられる', () => {
    const kana = ['アシモフ', 'おーすてぃん', 'カフカ', 'しぇりー', 'ドイル', 'なつめ そうせき'];
    const years = [1950, 1890, 2003, 1905, 1987, 1914];
    const r = evaluateShelfConsistency(shelf(years, (i) => ({ authorKana: kana[i] })));
    expect(r.order?.rule).toBe('author');
  });

  it('背の高さ順を読み取る', () => {
    const formats = ['文庫', '文庫', '新書', '新書', '単行本', '単行本'] as const;
    const years = [1950, 1890, 2003, 1905, 1987, 1914];
    const r = evaluateShelfConsistency(shelf(years, (i) => ({ format: formats[i] })));
    expect(r.label).toBe('背の低い順');
  });

  it('色がまとまっていれば色別', () => {
    const colors = ['#9b2f2a', '#b03a34', '#8c1c24', '#24406b', '#3a6ea8', '#1f5f7a', '#3f6b3a', '#2d7a5a'];
    const years = [1950, 1890, 2003, 1905, 1987, 1914, 1934, 1925];
    const r = evaluateShelfConsistency(shelf(years, (i) => ({ color: colors[i] })));
    expect(r.label).toBe('色別');
  });

  it('全部の色が同じグループなら「赤だけ」', () => {
    const r = evaluateShelfConsistency(
      shelf([1950, 1890, 2003, 1905], () => ({ color: '#9b2f2a' })),
    );
    expect(r.group?.singleCategory).toBe('赤');
    expect(r.label.startsWith('赤だけ')).toBe(true);
  });

  it('バラバラなら「決まったルールなし」で、点は低め', () => {
    const r = evaluateShelfConsistency(shelf([1950, 1890, 2003, 1905, 1987, 1914, 1934, 1925]));
    expect(r.note).toBe('noRule');
    expect(r.label.startsWith('決まったルールなし')).toBe(true);
    expect(r.score).toBeLessThan(0.5);
  });

  it('ほとんど同じジャンルなら「ほぼ◯◯」', () => {
    const years = [1950, 1890, 2003, 1905, 1987, 1914, 1934, 1925];
    const r = evaluateShelfConsistency(shelf(years, (i) => ({ genre: i === 3 ? 'ミステリー' : 'SF' })));
    expect(r.label).toBe('ほぼSF（1冊だけ別）');
    expect(r.brokenIds.length).toBe(1);
  });

  it('適当に並べてもそろってしまう並びは読み取らない', () => {
    // 7冊が文庫で1冊だけ新書。新書が端にあれば「背の高さ順」に見えるけど、偶然でも 1/4 の確率で起きる
    const years = [1950, 1890, 2003, 1905, 1987, 1914, 1934, 1925];
    const r = evaluateShelfConsistency(shelf(years, (i) => ({ format: i === 7 ? '新書' : '文庫' })));
    expect(r.order).toBeUndefined();
    expect(r.note).toBe('noRule');
  });

  it('同じ並びなら毎回同じ判定', () => {
    const books = shelf([1890, 1905, 1914, 1987, 1925, 1934, 1950, 2003]);
    expect(evaluateShelfConsistency(books)).toEqual(evaluateShelfConsistency(books));
  });

  it('冊数が少ない段・空の段は判定しない', () => {
    expect(evaluateShelfConsistency([]).note).toBe('empty');
    expect(evaluateShelfConsistency(shelf([1900, 1901])).note).toBe('tooFew');
  });
});
