import { CONFIG } from '../config';
import type { Placement, Stage, StageBook } from '../types';
import { evaluateShelfConsistency, type ShelfConsistency } from './consistency';
import { evaluateShelfFit, fitScore, type ShelfFit } from './fit';

export interface ShelfResult {
  index: number;
  consistency: ShelfConsistency;
  fit: ShelfFit;
}

export interface Evaluation {
  shelves: ShelfResult[];
  /** 段ごとの一貫性の平均（0〜1） */
  consistency: number;
  /** きっちり度（0〜1） */
  fit: number;
  /** 背の高さがそろった段のボーナス */
  bonus: number;
  /** 合計（0〜1） */
  total: number;
  stars: 1 | 2 | 3;
}

type EvalCfg = typeof CONFIG.eval;

export function evaluate(stage: Stage, placement: Placement, cfg: EvalCfg = CONFIG.eval): Evaluation {
  const shelves = placement.shelves.map((ids, index) => {
    const books = ids.map((id) => stage.books[id] as StageBook);
    return {
      index,
      consistency: evaluateShelfConsistency(books, cfg),
      fit: evaluateShelfFit(stage.shelves[index]!, books, cfg),
    };
  });
  const consistency = shelves.reduce((s, r) => s + r.consistency.score, 0) / Math.max(1, shelves.length);
  const fit = fitScore(shelves.map((r) => r.fit));
  const bonus = shelves.filter((r) => r.fit.sameHeight).length * cfg.sameHeightBonus;
  const total = Math.min(1, cfg.weights.consistency * consistency + cfg.weights.fit * fit + bonus);
  const [three, two] = cfg.starThresholds;
  const stars = total >= three ? 3 : total >= two ? 2 : 1;
  return { shelves, consistency, fit, bonus, total, stars };
}
