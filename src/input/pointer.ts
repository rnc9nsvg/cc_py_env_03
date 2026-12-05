import { CONFIG } from '../config';
import type { Target } from '../view/targets';

/** 操作の受け取り側（main.ts）。状態の変更と描画はそっちでやる */
export interface PointerHost {
  enabled(): boolean;
  selected(): string | null;
  select(id: string | null): void;
  /** SVG の座標 X, Y でつかめる物（tol は SVG の単位。物からこれだけ外れていてもつかむ） */
  pickAt(X: number, Y: number, tol: number): string | null;
  /** id の物を SVG の座標 X, Y で離したら、どこに行くか（snap は SVG の単位） */
  targetAt(id: string, X: number, Y: number, snap: number): Target;
  /** ドラッグ中（描き直す） */
  dragMove(id: string, X: number, Y: number, target: Target): void;
  /** ドラッグをやめた（描き直す） */
  dragEnd(): void;
  /** 置く */
  drop(id: string, target: Target): void;
}

interface Press {
  id: string | null;
  pointerId: number;
  sx: number;
  sy: number;
  moving: boolean;
}

/** 画面の座標 → SVG の座標。scale は「画面の1px が SVG の何単位か」 */
function toSvg(svg: SVGSVGElement, clientX: number, clientY: number): { X: number; Y: number; scale: number } {
  const m = svg.getScreenCTM();
  if (!m) return { X: 0, Y: 0, scale: 1 };
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { X: p.x, Y: p.y, scale: 1 / m.a };
}

/** ドラッグ＆ドロップと、タップ2回（物をタップで選ぶ → 置きたい場所をタップ）の両方を受け取る */
export function installPointer(svg: SVGSVGElement, host: PointerHost): void {
  const F = CONFIG.feel;
  let press: Press | null = null;

  const where = (e: PointerEvent, id: string) => {
    const p = toSvg(svg, e.clientX, e.clientY);
    return { ...p, target: host.targetAt(id, p.X, p.Y, F.snapPx * p.scale) };
  };

  svg.addEventListener('pointerdown', (e) => {
    if (!host.enabled() || e.button > 0 || press) return;
    // 絵の重なりではなく、物の位置から計算してつかむ（棚の本のように、見えている部分が細い物もつかめるように）
    const p = toSvg(svg, e.clientX, e.clientY);
    const id = host.pickAt(p.X, p.Y, F.pickPx * p.scale);
    press = { id, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, moving: false };
    svg.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  svg.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.pointerId || !press.id) return;
    if (!press.moving) {
      if (Math.hypot(e.clientX - press.sx, e.clientY - press.sy) < F.dragStartPx) return;
      press.moving = true;
      host.select(null);
    }
    const w = where(e, press.id);
    host.dragMove(press.id, w.X, w.Y, w.target);
  });

  const finish = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.pointerId) return;
    const p = press;
    press = null;
    if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
    if (p.moving && p.id) {
      host.dragEnd();
      if (e.type === 'pointerup') host.drop(p.id, where(e, p.id).target);
      return;
    }
    if (e.type === 'pointerup') tap(p.id, e);
  };
  svg.addEventListener('pointerup', finish);
  svg.addEventListener('pointercancel', finish);

  /** タップ：物を選ぶ → 置きたい場所をタップ */
  const tap = (itemId: string | null, e: PointerEvent) => {
    const sel = host.selected();
    if (!sel) {
      if (itemId) host.select(itemId);
      return;
    }
    if (itemId === sel) {
      host.select(null);
      return;
    }
    const t = where(e, sel).target;
    // 入る段・置き場・ゴミ箱をタップしたら、そこに置く（段の中の本をタップしても、差し込みになる）
    if ((t.kind === 'level' || t.kind === 'spot' || t.kind === 'bin') && t.ok) {
      host.drop(sel, t);
      return;
    }
    // ほかの物をタップしたら、そっちを選び直す
    if (itemId) {
      host.select(itemId);
      return;
    }
    host.drop(sel, t);
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && host.selected()) host.select(null);
  });
}
