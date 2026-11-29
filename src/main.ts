import './style.css';
import { CONFIG } from './config';
import { BOOKS } from './data/books';
import { evaluate, type Evaluation } from './eval/score';
import { installPointer, type DropTarget } from './input/pointer';
import { generateStage, randomSeed } from './stage/generate';
import { canPlace, initialPlacement, isAllPlaced, locate, moveToCart, moveToShelf } from './state/bookcase';
import type { Placement, Stage } from './types';
import { chooseMode, computeScale, type Scale } from './view/layout';
import { renderBookcase, renderCart, renderInfo, renderResult, shelfName, type ViewState } from './view/render';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const bookcaseEl = $('bookcase');
const cartEl = $('cart');
const infoEl = $('info');
const doneBtn = $<HTMLButtonElement>('done');
const ov = $('ov');
const panel = $('panel');
const toastEl = $('toast');
const seedEl = $('seed');

let stage: Stage;
let placement: Placement;
let scale: Scale = { mode: 'stack', h: 1, v: 1 };
let selectedId: string | null = null;
let freshId: string | null = null;
let result: Evaluation | null = null;

const view = (): ViewState => ({ stage, placement, scale, selectedId, freshId, result });

function relayout(): void {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  // 並べ方を先に決めて、ページの幅を切り替えてから、使える横幅を測る
  const side = chooseMode(viewport) === 'side';
  document.body.classList.toggle('side', side);
  bookcaseEl.style.gap = side ? `${CONFIG.layout.sideGapPx}px` : '';
  const avail = bookcaseEl.parentElement?.clientWidth ?? window.innerWidth;
  // 本棚の枠（左右の木枠ぶん）を引く
  scale = computeScale(stage, avail - 28, viewport);
}

function render(): void {
  const vs = view();
  renderBookcase(bookcaseEl, vs);
  renderCart(cartEl, vs);
  renderInfo(infoEl, vs, null);
  doneBtn.disabled = !isAllPlaced(placement);
  freshId = null;
}

function toast(text: string): void {
  toastEl.textContent = text;
  toastEl.classList.add('on');
  clearTimeout(Number(toastEl.dataset.t));
  toastEl.dataset.t = String(window.setTimeout(() => toastEl.classList.remove('on'), CONFIG.feel.toastMs));
}

function shake(shelf: number): void {
  const row = bookcaseEl.querySelector<HTMLElement>(`.row[data-shelf="${shelf}"]`);
  if (!row) return;
  row.classList.remove('no');
  void row.offsetWidth;
  row.classList.add('no');
}

function start(seed: number): void {
  stage = generateStage(BOOKS, seed);
  placement = initialPlacement(stage);
  selectedId = null;
  result = null;
  ov.hidden = true;
  seedEl.textContent = String(seed);
  const url = new URL(window.location.href);
  url.searchParams.set('seed', String(seed));
  window.history.replaceState(null, '', url);
  relayout();
  render();
}

function commit(next: Placement, moved: string): void {
  placement = next;
  selectedId = null;
  freshId = moved;
  result = null;
  render();
}

function drop(id: string, t: DropTarget): void {
  if (t.kind === 'cart') {
    commit(moveToCart(placement, id, t.index), id);
    return;
  }
  const c = canPlace(stage, placement, id, t.shelf);
  if (!c.ok) {
    shake(t.shelf);
    const b = stage.books[id];
    toast(
      c.reason === 'tooTall'
        ? `『${b?.title}』は背が高くて、${shelfName(t.shelf)}には入らない`
        : `${shelfName(t.shelf)}は幅があと${c.shortMm}mm足りない`,
    );
    selectedId = null;
    window.setTimeout(render, CONFIG.feel.shakeMs);
    return;
  }
  commit(moveToShelf(stage, placement, id, t.shelf, t.index), id);
}

installPointer({
  enabled: () => ov.hidden,
  selectedId: () => selectedId,
  isInCart: (id) => locate(placement, id)?.where === 'cart',
  select: (id) => {
    selectedId = id;
    render();
  },
  drop,
  check: (id, shelf) => canPlace(stage, placement, id, shelf),
  dragInfo: (id, hint) => {
    renderInfo(infoEl, { ...view(), selectedId: id }, hint);
  },
});

doneBtn.addEventListener('click', () => {
  if (!isAllPlaced(placement)) return;
  result = evaluate(stage, placement);
  selectedId = null;
  render();
  renderResult(panel, result);
  ov.hidden = false;
  panel.querySelector<HTMLButtonElement>('[data-act="close"]')?.focus();
});

panel.addEventListener('click', (e) => {
  const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
  if (act === 'close') ov.hidden = true;
  if (act === 'new') start(randomSeed());
});

$('restart').addEventListener('click', () => start(stage.seed));
$('new').addEventListener('click', () => start(randomSeed()));

let rt = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(rt);
  rt = requestAnimationFrame(() => {
    relayout();
    render();
  });
});

const fromUrl = Number(new URL(window.location.href).searchParams.get('seed'));
start(Number.isInteger(fromUrl) && fromUrl > 0 ? fromUrl : randomSeed());
document.documentElement.style.setProperty('--insert-ms', `${CONFIG.feel.insertAnimMs}ms`);
document.documentElement.style.setProperty('--shake-ms', `${CONFIG.feel.shakeMs}ms`);
document.documentElement.style.setProperty('--lift-px', `${CONFIG.feel.selectLiftPx}px`);
