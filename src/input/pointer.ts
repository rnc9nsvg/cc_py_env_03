import { CONFIG } from '../config';
import type { PlaceCheck } from '../state/bookcase';

export type DropTarget = { kind: 'shelf'; shelf: number; index: number } | { kind: 'cart'; index: number };

/** 操作の受け取り側（main.ts）。状態の変更と描画はそっちでやる */
export interface PointerHost {
  enabled(): boolean;
  selectedId(): string | null;
  isInCart(id: string): boolean;
  select(id: string | null): void;
  drop(id: string, target: DropTarget): void;
  check(id: string, shelf: number): PlaceCheck;
  /** ドラッグ中の本の情報と、入るかどうかの一言を出す（棚は描き直さない） */
  dragInfo(id: string | null, hint: string | null): void;
}

interface Drag {
  id: string;
  el: HTMLElement;
  pointerId: number;
  sx: number;
  sy: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
  moving: boolean;
  x: number;
  y: number;
}

/** 本が入っている要素（段なら段そのもの、ブックトラックなら中の列） */
function booksBox(zone: HTMLElement): HTMLElement {
  return zone.matches('[data-books]') ? zone : ((zone.querySelector('[data-books]') as HTMLElement | null) ?? zone);
}

function bookEls(zone: HTMLElement, excludeId: string | null): HTMLElement[] {
  return [...booksBox(zone).querySelectorAll<HTMLElement>('.bk')].filter((b) => b.dataset.id !== excludeId);
}

/** x の位置に差し込むと、何番目になるか（動かしている本は数えない） */
export function indexIn(zone: HTMLElement, x: number, excludeId: string | null): number {
  let i = 0;
  for (const b of bookEls(zone, excludeId)) {
    const r = b.getBoundingClientRect();
    if (r.left + r.width / 2 < x) i++;
  }
  return i;
}

function zoneAt(x: number, y: number): HTMLElement | null {
  const el = document.elementFromPoint(x, y);
  return (el?.closest('[data-drop]') as HTMLElement | null) ?? null;
}

function targetOf(zone: HTMLElement, x: number, excludeId: string | null): DropTarget {
  const index = indexIn(zone, x, excludeId);
  return zone.dataset.drop === 'shelf' ? { kind: 'shelf', shelf: Number(zone.dataset.shelf), index } : { kind: 'cart', index };
}

function reasonText(c: PlaceCheck): string {
  if (c.ok) return 'ここに入る';
  return c.reason === 'tooTall' ? '背が高くて、この段には入らない' : `幅があと${c.shortMm}mm足りない`;
}

export function installPointer(host: PointerHost): void {
  const F = CONFIG.feel;
  let drag: Drag | null = null;
  let tapStart: { target: Element; x: number; y: number; pointerId: number } | null = null;
  let ghost: HTMLElement | null = null;
  let caret: HTMLElement | null = null;
  let scrollV = 0;
  let raf = 0;

  const showCaret = (zone: HTMLElement, index: number, excludeId: string, ok: boolean) => {
    if (!caret) {
      caret = document.createElement('div');
      caret.className = 'caret';
    }
    const box = booksBox(zone);
    const els = bookEls(zone, excludeId);
    const br = box.getBoundingClientRect();
    let x = 0;
    const at = els[index];
    const last = els[els.length - 1];
    if (at) x = at.getBoundingClientRect().left - br.left;
    else if (last) x = last.getBoundingClientRect().right - br.left;
    caret.style.left = `${Math.max(2, x + box.scrollLeft)}px`;
    caret.classList.toggle('ng', !ok);
    if (caret.parentNode !== box) box.appendChild(caret);
  };
  const hideCaret = () => caret?.remove();

  const autoscroll = () => {
    if (!drag?.moving) {
      raf = 0;
      return;
    }
    if (scrollV) window.scrollBy(0, scrollV);
    raf = requestAnimationFrame(autoscroll);
  };

  const cleanup = () => {
    drag?.el.classList.remove('lift');
    drag = null;
    scrollV = 0;
    hideCaret();
    ghost?.remove();
    ghost = null;
  };

  document.addEventListener('pointerdown', (e) => {
    if (!host.enabled() || e.button > 0) return;
    const target = e.target as Element;
    if (target.closest('button, a, .ov')) return;
    const el = target.closest<HTMLElement>('.bk');
    if (!el || !el.dataset.id) {
      tapStart = { target, x: e.clientX, y: e.clientY, pointerId: e.pointerId };
      return;
    }
    if (e.pointerType === 'mouse') e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    drag = {
      id: el.dataset.id,
      el,
      pointerId: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      ox: e.clientX - r.left,
      oy: e.clientY - r.top,
      w: r.width,
      h: r.height,
      moving: false,
      x: e.clientX,
      y: e.clientY,
    };
  });

  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.moving) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < F.dragStartPx) return;
      drag.moving = true;
      ghost = drag.el.cloneNode(true) as HTMLElement;
      ghost.classList.remove('sel', 'bad', 'in');
      ghost.classList.add('ghost');
      ghost.style.width = `${drag.w}px`;
      ghost.style.height = `${drag.h}px`;
      ghost.style.transform = `rotate(${F.ghostTiltDeg}deg)`;
      document.body.appendChild(ghost);
      drag.el.classList.add('lift');
      if (!raf) raf = requestAnimationFrame(autoscroll);
    }
    if (ghost) {
      ghost.style.left = `${e.clientX - drag.ox}px`;
      ghost.style.top = `${e.clientY - drag.oy}px`;
    }
    const zone = zoneAt(e.clientX, e.clientY);
    if (zone) {
      const t = targetOf(zone, e.clientX, drag.id);
      const c: PlaceCheck = t.kind === 'shelf' ? host.check(drag.id, t.shelf) : { ok: true };
      showCaret(zone, t.index, drag.id, c.ok);
      host.dragInfo(drag.id, t.kind === 'shelf' ? reasonText(c) : 'ブックトラックに戻す');
    } else {
      hideCaret();
      host.dragInfo(drag.id, null);
    }
    const edge = F.autoScrollEdgePx;
    scrollV = e.clientY < edge ? -F.autoScrollSpeed : e.clientY > window.innerHeight - edge ? F.autoScrollSpeed : 0;
  });

  const finish = (e: PointerEvent) => {
    if (tapStart && e.pointerId === tapStart.pointerId) {
      const t = tapStart;
      tapStart = null;
      if (e.type === 'pointerup' && Math.hypot(e.clientX - t.x, e.clientY - t.y) < F.dragStartPx) tap(t.target, e.clientX);
      return;
    }
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    cleanup();
    if (e.type === 'pointercancel') {
      host.dragInfo(null, null);
      return;
    }
    if (!d.moving) {
      tap(d.el, e.clientX);
      return;
    }
    const zone = zoneAt(e.clientX, e.clientY);
    if (zone) host.drop(d.id, targetOf(zone, e.clientX, d.id));
    else host.select(null);
  };
  document.addEventListener('pointerup', finish);
  document.addEventListener('pointercancel', finish);

  /** タップ：本を選ぶ → 入れたい場所をタップ */
  const tap = (target: Element, x: number) => {
    const sel = host.selectedId();
    const bookEl = target.closest<HTMLElement>('.bk');
    const tappedId = bookEl?.dataset.id ?? null;
    const zone = target.closest<HTMLElement>('[data-drop]');
    if (!sel) {
      if (tappedId) host.select(tappedId);
      return;
    }
    if (tappedId === sel) {
      host.select(null);
      return;
    }
    if (zone?.dataset.drop === 'shelf') {
      host.drop(sel, targetOf(zone, x, sel));
      return;
    }
    if (zone?.dataset.drop === 'cart') {
      if (host.isInCart(sel)) host.select(tappedId);
      else host.drop(sel, targetOf(zone, x, sel));
      return;
    }
    host.select(null);
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && host.selectedId()) host.select(null);
  });
}
