import { CONFIG } from '../config';
import type { ShelfSpec, StageBook } from '../types';

export interface ShelfFit {
  usedMm: number;
  widthMm: number;
  remainingMm: number;
  /** 余りがほぼゼロ */
  exact: boolean;
  /** 段の本の背の高さ（判型）が全部そろっている */
  sameHeight: boolean;
}

type EvalCfg = typeof CONFIG.eval;

export function evaluateShelfFit(spec: ShelfSpec, books: readonly StageBook[], cfg: EvalCfg = CONFIG.eval): ShelfFit {
  const usedMm = books.reduce((s, b) => s + b.thicknessMm, 0);
  const remainingMm = spec.widthMm - usedMm;
  return {
    usedMm,
    widthMm: spec.widthMm,
    remainingMm,
    exact: books.length > 0 && remainingMm <= cfg.exactToleranceMm,
    sameHeight: books.length >= 2 && new Set(books.map((b) => b.heightMm)).size === 1,
  };
}

/**
 * きっちり度（0〜1）。
 * 全部しまうと余りはどこかの段に必ず出るので、満点は「1段以外ぜんぶぴったり」。
 */
export function fitScore(fits: readonly ShelfFit[]): number {
  if (fits.length === 0) return 0;
  const exact = fits.filter((f) => f.exact).length;
  return Math.min(1, exact / Math.max(1, fits.length - 1));
}
