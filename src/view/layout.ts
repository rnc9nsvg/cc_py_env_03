import { CONFIG } from '../config';
import type { Stage } from '../types';

/** stack = 段を縦に積む（スマホ）、side = 段を横に並べる（PC など横長の画面） */
export type LayoutMode = 'stack' | 'side';

export interface Scale {
  mode: LayoutMode;
  /** 横方向（厚み・段の幅）の px/mm。厚みと段の幅の比率は、どの画面でも同じ */
  h: number;
  /** 縦方向（背の高さ・段の高さ）の px/mm。画面に収めるため、横より小さくなることがある */
  v: number;
}

type LayoutCfg = typeof CONFIG.layout;
type Viewport = { width: number; height: number };

export function chooseMode(viewport: Viewport, cfg: LayoutCfg = CONFIG.layout): LayoutMode {
  return viewport.width > viewport.height && viewport.width >= cfg.sideMinWidthPx ? 'side' : 'stack';
}

/**
 * 本棚の倍率を決める。
 * availWidthPx は本棚の中身に使える横幅（木枠を除く）。
 */
export function computeScale(stage: Stage, availWidthPx: number, viewport: Viewport, cfg: LayoutCfg = CONFIG.layout): Scale {
  const mode = chooseMode(viewport, cfg);
  const widths = stage.shelves.map((s) => s.widthMm);
  const heights = stage.shelves.map((s) => s.heightMm);

  if (mode === 'side') {
    const gaps = cfg.sideGapPx * (stage.shelves.length - 1);
    const usable = Math.min(availWidthPx, cfg.sideBookcaseMaxWidthPx) - gaps;
    const h = Math.min(cfg.sideMaxPxPerMm, usable / widths.reduce((s, w) => s + w, 0));
    const fitV = (viewport.height * cfg.sideFitHeightRatio) / Math.max(...heights);
    const v = Math.min(h, Math.max(h * cfg.sideMinVerticalRatio, fitV));
    return { mode, h, v };
  }

  const h = Math.min(cfg.maxPxPerMm, Math.min(availWidthPx, cfg.bookcaseMaxWidthPx) / Math.max(...widths));
  const fitV = (viewport.height * cfg.fitHeightRatio) / heights.reduce((s, x) => s + x, 0);
  const v = Math.min(h, Math.max(h * cfg.minVerticalRatio, fitV));
  return { mode, h, v };
}
