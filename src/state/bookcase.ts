import type { Placement, Stage } from '../types';

export type Location = { where: 'cart'; index: number } | { where: 'shelf'; shelf: number; index: number };

export type PlaceCheck =
  | { ok: true }
  | { ok: false; reason: 'tooTall'; overMm: number }
  | { ok: false; reason: 'noRoom'; shortMm: number };

export function initialPlacement(stage: Stage): Placement {
  return { shelves: stage.shelves.map(() => []), cart: stage.initialCart.slice() };
}

export function locate(p: Placement, id: string): Location | null {
  const c = p.cart.indexOf(id);
  if (c >= 0) return { where: 'cart', index: c };
  for (let s = 0; s < p.shelves.length; s++) {
    const i = (p.shelves[s] as string[]).indexOf(id);
    if (i >= 0) return { where: 'shelf', shelf: s, index: i };
  }
  return null;
}

export function usedWidth(stage: Stage, p: Placement, shelf: number, excludeId?: string): number {
  return (p.shelves[shelf] ?? [])
    .filter((id) => id !== excludeId)
    .reduce((s, id) => s + (stage.books[id]?.thicknessMm ?? 0), 0);
}

export function remainingWidth(stage: Stage, p: Placement, shelf: number): number {
  return (stage.shelves[shelf]?.widthMm ?? 0) - usedWidth(stage, p, shelf);
}

/** その段に入るか。すでにその段にある本なら、自分の分は空いているとみなす（並べ直し） */
export function canPlace(stage: Stage, p: Placement, id: string, shelf: number): PlaceCheck {
  const book = stage.books[id];
  const spec = stage.shelves[shelf];
  if (!book || !spec) throw new Error(`本か段が見つからない: ${id} / ${shelf}`);
  if (book.heightMm > spec.heightMm) return { ok: false, reason: 'tooTall', overMm: book.heightMm - spec.heightMm };
  const free = spec.widthMm - usedWidth(stage, p, shelf, id);
  if (book.thicknessMm > free) return { ok: false, reason: 'noRoom', shortMm: book.thicknessMm - free };
  return { ok: true };
}

function without(p: Placement, id: string): Placement {
  return {
    shelves: p.shelves.map((s) => s.filter((x) => x !== id)),
    cart: p.cart.filter((x) => x !== id),
  };
}

/**
 * 段に差し込む。index は「その本を抜いたあとの並び」での差し込み位置。
 * 本は左から詰めて並ぶので、隙間はできない。
 */
export function moveToShelf(stage: Stage, p: Placement, id: string, shelf: number, index: number): Placement {
  const check = canPlace(stage, p, id, shelf);
  if (!check.ok) throw new Error(`入らない: ${id} → ${shelf}段目 (${check.reason})`);
  const next = without(p, id);
  const row = next.shelves[shelf] as string[];
  row.splice(clamp(index, 0, row.length), 0, id);
  return next;
}

export function moveToCart(p: Placement, id: string, index?: number): Placement {
  const next = without(p, id);
  next.cart.splice(index === undefined ? next.cart.length : clamp(index, 0, next.cart.length), 0, id);
  return next;
}

export function isAllPlaced(p: Placement): boolean {
  return p.cart.length === 0;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
