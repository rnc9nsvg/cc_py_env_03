import { CONFIG } from '../config';
import { colorGroup } from '../lib/color';
import { createRng, shuffle } from '../lib/rng';
import type { StageBook } from '../types';
import { bestOrder, groupedKeep, type Direction } from './rules';

export type RuleId = 'genre' | 'color' | 'year' | 'author' | 'height';
export type RuleKind = 'group' | 'order';

export interface RuleEval {
  rule: RuleId;
  kind: RuleKind;
  /** 崩れていない本の割合（0〜1） */
  score: number;
  brokenIds: string[];
  detected: boolean;
  direction?: Direction;
  /** まとまり系で、段のほとんど（または全部）が1種類のとき（例：「日本文学」） */
  singleCategory?: string;
  /** 同じ本を適当に並べたとき、これ以上そろう確率（読み取りの判断に使う） */
  chance?: number;
}

export interface ShelfConsistency {
  /** 一貫性の点（0〜1） */
  score: number;
  /** 画面に出す判定（例：「日本文学だけ・年代順（1冊だけ逆）」） */
  label: string;
  /** 崩れている本 */
  brokenIds: string[];
  group?: RuleEval;
  order?: RuleEval;
  /** 判定できなかった理由 */
  note?: 'empty' | 'tooFew' | 'noRule';
  /** 読み取れなかったとき、いちばん近かったルール */
  closest?: RuleEval;
}

type EvalCfg = typeof CONFIG.eval;

const collator = new Intl.Collator('ja');
const kanaKey = (b: StageBook) => b.authorKana.replace(/\s+/g, '');

/** 同点のときの優先順 */
const GROUP_RULES: RuleId[] = ['genre', 'color'];
const ORDER_RULES: RuleId[] = ['year', 'author', 'height'];

function categoryOf(rule: RuleId, b: StageBook): string {
  return rule === 'genre' ? b.genre : colorGroup(b.color);
}

/** 並びから決まるシード（同じ並びなら毎回同じ判定になる） */
function seedOf(books: readonly StageBook[]): number {
  let h = 2166136261;
  for (const ch of books.map((b) => b.id).join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** 同じ本を適当に並べたとき、崩れが observed 以下になる確率 */
function chanceOf<T>(items: readonly T[], breaksOf: (xs: readonly T[]) => number, observed: number, seed: number, trials: number): number {
  const rng = createRng(seed);
  let hit = 0;
  for (let i = 0; i < trials; i++) if (breaksOf(shuffle(rng, items)) <= observed) hit++;
  return hit / trials;
}

const groupBreaks = (cats: readonly string[]) => groupedKeep(cats).filter((k) => !k).length;

function evalGroup(rule: RuleId, books: readonly StageBook[], cfg: EvalCfg): RuleEval | null {
  const n = books.length;
  const cats = books.map((b) => categoryOf(rule, b));
  const counts = new Map<string, number>();
  for (const c of cats) counts.set(c, (counts.get(c) ?? 0) + 1);
  const [top, topCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] as [string, number];

  // 段のほとんどが1種類（どの本をこの段に入れるかはプレイヤーが選んでいる）
  if (topCount / n >= cfg.detectScore) {
    const brokenIds = books.filter((_, i) => cats[i] !== top).map((b) => b.id);
    return { rule, kind: 'group', score: topCount / n, brokenIds, detected: true, singleCategory: top };
  }
  // 全部バラバラな種類なら、どう並べても「まとまってる」ので判定しない
  if (counts.size === n) return null;

  const keep = groupedKeep(cats);
  const brokenIds = books.filter((_, i) => !keep[i]).map((b) => b.id);
  const score = 1 - brokenIds.length / n;
  const chance =
    score >= cfg.detectScore ? chanceOf(cats, groupBreaks, brokenIds.length, seedOf(books) ^ 0x51, cfg.chanceTrials) : 1;
  return { rule, kind: 'group', score, brokenIds, chance, detected: score >= cfg.detectScore && chance <= cfg.maxChance };
}

function evalOrder(rule: RuleId, books: readonly StageBook[], cfg: EvalCfg): RuleEval | null {
  let cmp: (a: StageBook, b: StageBook) => number;
  let distinct: number;
  if (rule === 'year') {
    cmp = (a, b) => a.year - b.year;
    distinct = new Set(books.map((b) => b.year)).size;
  } else if (rule === 'author') {
    cmp = (a, b) => collator.compare(kanaKey(a), kanaKey(b));
    distinct = new Set(books.map(kanaKey)).size;
  } else {
    cmp = (a, b) => a.heightMm - b.heightMm;
    distinct = new Set(books.map((b) => b.heightMm)).size;
  }
  if (distinct < 2) return null;
  const res = bestOrder(books, cmp);
  const brokenIds = books.filter((_, i) => !res.keep[i]).map((b) => b.id);
  const score = 1 - brokenIds.length / books.length;
  const chance =
    score >= cfg.detectScore
      ? chanceOf(books, (xs) => bestOrder(xs, cmp).breaks, brokenIds.length, seedOf(books) ^ 0x77, cfg.chanceTrials)
      : 1;
  return {
    rule,
    kind: 'order',
    score,
    brokenIds,
    chance,
    detected: score >= cfg.detectScore && chance <= cfg.maxChance,
    direction: res.direction,
  };
}

function pickBest(evals: (RuleEval | null | undefined)[]): RuleEval | undefined {
  let best: RuleEval | undefined;
  for (const e of evals) if (e && (!best || e.score > best.score)) best = e; // 同点なら先（優先順が上）のまま
  return best;
}

export function ruleName(e: RuleEval): string {
  switch (e.rule) {
    case 'genre':
    case 'color':
      if (e.singleCategory) return e.brokenIds.length === 0 ? `${e.singleCategory}だけ` : `ほぼ${e.singleCategory}`;
      return e.rule === 'genre' ? 'ジャンル別' : '色別';
    case 'year':
      return e.direction === 'desc' ? '年代順（新しい順）' : '年代順';
    case 'author':
      return e.direction === 'desc' ? '作者名順（逆から）' : '作者名順';
    case 'height':
      return e.direction === 'desc' ? '背の高い順' : '背の低い順';
  }
}

function breakText(e: RuleEval): string {
  const n = e.brokenIds.length;
  if (n === 0) return '';
  const word = e.kind === 'order' ? '逆' : e.singleCategory ? '別' : '離れてる';
  return n === 1 ? `1冊だけ${word}` : `${n}冊が${word}`;
}

/** 1段ぶんの一貫性。books は左から順 */
export function evaluateShelfConsistency(books: readonly StageBook[], cfg: EvalCfg = CONFIG.eval): ShelfConsistency {
  if (books.length === 0) return { score: 0, label: '空っぽ', brokenIds: [], note: 'empty' };
  if (books.length < cfg.minBooksForRule) {
    return { score: 0, label: '冊数が少なくて判定できない', brokenIds: [], note: 'tooFew' };
  }

  const groups = GROUP_RULES.map((r) => evalGroup(r, books, cfg));
  const orders = ORDER_RULES.map((r) => evalOrder(r, books, cfg));
  const group = pickBest(groups.filter((e) => e?.detected));
  const order = pickBest(orders.filter((e) => e?.detected));

  if (!group && !order) {
    const closest = pickBest([...groups, ...orders]);
    const score = closest ? closest.score * cfg.undetectedFactor : 0;
    const label = closest
      ? `決まったルールなし（近いのは${ruleName(closest)}・${breakText(closest) || 'たまたまそろってる'}）`
      : '決まったルールなし';
    return { score, label, brokenIds: [], note: 'noRule', closest };
  }

  const parts = [group, order].filter((e): e is RuleEval => !!e);
  const names = parts.map(ruleName).join('・');
  const breaks = parts.map(breakText).filter(Boolean).join('、');
  const brokenIds = [...new Set(parts.flatMap((e) => e.brokenIds))];
  return {
    score: Math.max(...parts.map((e) => e.score)),
    label: breaks ? `${names}（${breaks}）` : names,
    brokenIds,
    group,
    order,
  };
}
