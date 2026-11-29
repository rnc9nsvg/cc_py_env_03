import { describe, expect, it } from 'vitest';
import { bestOrder, groupedKeep, longestOrderedKeep } from '../src/eval/rules';

const num = (a: number, b: number) => a - b;
const broken = (keep: boolean[]) => keep.filter((k) => !k).length;

describe('longestOrderedKeep', () => {
  it('並んでいれば全部残る', () => {
    expect(longestOrderedKeep([1, 2, 3, 4], num)).toEqual([true, true, true, true]);
  });
  it('1冊だけ入れ替わっていると崩れは1', () => {
    expect(broken(longestOrderedKeep([1, 3, 2, 4], num))).toBe(1);
  });
  it('同じ値はどちらが先でもOK', () => {
    expect(broken(longestOrderedKeep([1, 2, 2, 3], num))).toBe(0);
  });
  it('空の段', () => {
    expect(longestOrderedKeep([], num)).toEqual([]);
  });
});

describe('bestOrder', () => {
  it('逆向きの並びも読み取る', () => {
    const r = bestOrder([5, 4, 3, 1], num);
    expect(r.direction).toBe('desc');
    expect(r.breaks).toBe(0);
  });
  it('同じ崩れの数なら昇順', () => {
    expect(bestOrder([1, 1], num).direction).toBe('asc');
  });
});

describe('groupedKeep', () => {
  it('まとまっていれば全部残る', () => {
    expect(broken(groupedKeep(['a', 'a', 'b', 'b', 'c']))).toBe(0);
  });
  it('1冊だけ離れている', () => {
    expect(broken(groupedKeep(['a', 'b', 'b', 'a', 'a']))).toBe(1);
  });
  it('交互に並ぶと崩れが多い', () => {
    expect(broken(groupedKeep(['a', 'b', 'c', 'a', 'b', 'c']))).toBe(2);
  });
  it('残した本は本当にまとまっている', () => {
    const cats = ['a', 'b', 'a', 'c', 'b', 'a', 'c', 'c'];
    const keep = groupedKeep(cats);
    const kept = cats.filter((_, i) => keep[i]);
    const runs = kept.filter((c, i) => i === 0 || kept[i - 1] !== c);
    expect(new Set(runs).size).toBe(runs.length);
  });
});
