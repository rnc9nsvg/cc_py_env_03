import { CONFIG } from '../config';
import type { Stage } from '../types';

export interface Scale {
  /** 横方向（厚み・段の幅）の px/mm。厚みと段の幅の比率は、どの画面でも同じ */
  h: number;
  /** 縦方向（背の高さ・段の高さ）の px/mm。画面に収めるため、横より小さくなることがある */
  v: number;
}

type LayoutCfg = typeof CONFIG.layout;

export function computeScale(
  stage: Stage,
  availWidthPx: number,
  viewport: { width: number; height: number },
  cfg: LayoutCfg = CONFIG.layout,
): Scale {
  const wide = viewport.width >= cfg.wideMinWidthPx;
  const maxPx = wide ? cfg.wideMaxPxPerMm : cfg.maxPxPerMm;
  const minRatio = wide ? cfg.wideMinVerticalRatio : cfg.minVerticalRatio;
  const maxWidthMm = Math.max(...stage.shelves.map((s) => s.widthMm));
  const totalHeightMm = stage.shelves.reduce((s, x) => s + x.heightMm, 0);
  const h = Math.min(maxPx, Math.min(availWidthPx, cfg.bookcaseMaxWidthPx) / maxWidthMm);
  const fitV = (viewport.height * cfg.fitHeightRatio) / totalHeightMm;
  const v = Math.min(h, Math.max(h * minRatio, fitV));
  return { h, v };
}
