import { CONFIG } from '../config';
import type { Evaluation } from '../eval/score';
import { textColorFor } from '../lib/color';
import { remainingWidth } from '../state/bookcase';
import type { Placement, Stage, StageBook } from '../types';
import type { Scale } from './layout';

export interface ViewState {
  stage: Stage;
  placement: Placement;
  scale: Scale;
  selectedId: string | null;
  freshId: string | null;
  /** 片付け完了を押したあとの判定（並べ直すと消える） */
  result: Evaluation | null;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const SHELF_NAMES = ['1段目', '2段目', '3段目', '4段目', '5段目', '6段目'];
export const shelfName = (i: number) => SHELF_NAMES[i] ?? `${i + 1}段目`;

function bookHTML(b: StageBook, vs: ViewState, where: 'shelf' | 'cart', broken: boolean): string {
  const L = CONFIG.layout;
  const w = b.thicknessMm * vs.scale.h;
  const hRatio = where === 'cart' ? L.cartHeightRatio : 1;
  const h = b.heightMm * vs.scale.v * hRatio;
  const font = Math.max(8, Math.min(L.spineFontMaxPx, w * L.spineFontRatio));
  const showAuthor = w >= L.spineAuthorMinWidthPx && h >= 70;
  const cls = ['bk', vs.selectedId === b.id ? 'sel' : '', vs.freshId === b.id ? 'in' : '', broken ? 'bad' : ''].join(' ');
  return (
    `<div class="${cls}" data-id="${b.id}" title="${esc(`${b.title}／${b.author}`)}" ` +
    `style="width:${w.toFixed(2)}px;height:${h.toFixed(1)}px;--c:${b.color};--tc:${textColorFor(b.color)};--fs:${font.toFixed(1)}px">` +
    `<span class="t">${esc(b.title)}</span>` +
    (showAuthor ? `<span class="a">${esc(b.author)}</span>` : '') +
    `</div>`
  );
}

export function renderBookcase(el: HTMLElement, vs: ViewState): void {
  const { stage, placement, scale, result } = vs;
  el.innerHTML = stage.shelves
    .map((spec, i) => {
      const ids = placement.shelves[i] ?? [];
      const r = result?.shelves[i];
      const broken = new Set(r?.consistency.brokenIds ?? []);
      const remain = remainingWidth(stage, placement, i);
      const remainText = ids.length === 0 ? `幅 ${spec.widthMm}mm` : remain === 0 ? 'ぴったり！' : `余り ${remain}mm`;
      const label = r
        ? `<span class="judge">${esc(shelfName(i))}：${esc(r.consistency.label)}</span>`
        : `<span class="judge quiet">${esc(shelfName(i))}</span>`;
      return (
        `<div class="shelf${remain === 0 && ids.length ? ' full' : ''}" style="width:${(spec.widthMm * scale.h).toFixed(2)}px">` +
        `<div class="row" data-drop="shelf" data-shelf="${i}" style="height:${(spec.heightMm * scale.v).toFixed(1)}px">` +
        ids.map((id) => bookHTML(stage.books[id] as StageBook, vs, 'shelf', broken.has(id))).join('') +
        `</div>` +
        `<div class="plank">${label}<span class="remain">${remainText}</span></div>` +
        `</div>`
      );
    })
    .join('');
}

export function renderCart(el: HTMLElement, vs: ViewState): void {
  const { stage, placement } = vs;
  el.innerHTML = placement.cart.length
    ? placement.cart.map((id) => bookHTML(stage.books[id] as StageBook, vs, 'cart', false)).join('')
    : '<p class="empty">ブックトラックは空っぽ。並びがよければ「片付け完了」へ</p>';
}

export function renderInfo(el: HTMLElement, vs: ViewState, hint: string | null): void {
  const b = vs.selectedId ? vs.stage.books[vs.selectedId] : undefined;
  if (b) {
    el.innerHTML =
      `<b>『${esc(b.title)}』</b>` +
      `<em>${esc(b.author)}</em><em>${b.year}年</em><em>${esc(b.genre)}</em><em>${b.format}</em><em>厚さ ${b.thicknessMm}mm</em>` +
      (hint ? `<strong class="hint">${esc(hint)}</strong>` : '');
    return;
  }
  el.innerHTML =
    `<em>ブックトラック 残り${vs.placement.cart.length}冊</em>` +
    `<em class="help">本をタップで、くわしい情報</em>`;
}

export function renderResult(el: HTMLElement, e: Evaluation): void {
  const stars = '★'.repeat(e.stars) + '☆'.repeat(3 - e.stars);
  const pct = (v: number) => `${Math.round(v * 100)}`;
  const rows = e.shelves
    .map((s) => {
      const fit = s.fit.exact ? 'ぴったり！' : `余り ${s.fit.remainingMm}mm`;
      const extra = s.fit.sameHeight ? '<small class="tag">背の高さそろい</small>' : '';
      return `<li><b>${shelfName(s.index)}</b><span>${esc(s.consistency.label)}</span><span class="fit">${fit}${extra}</span></li>`;
    })
    .join('');
  el.innerHTML =
    `<h2>片付け完了</h2>` +
    `<div class="stars" aria-label="星${e.stars}つ">${stars}</div>` +
    `<ul class="judges">${rows}</ul>` +
    `<dl class="points"><dt>一貫性</dt><dd>${pct(e.consistency)}</dd><dt>きっちり度</dt><dd>${pct(e.fit)}</dd>` +
    (e.bonus > 0 ? `<dt>背の高さボーナス</dt><dd>+${pct(e.bonus)}</dd>` : '') +
    `<dt>合計</dt><dd><b>${pct(e.total)}</b> / 100</dd></dl>` +
    `<p class="note">全部しまうと、余りはどこか1段に必ず出るよ。きっちり度の満点は「1段以外ぴったり」。</p>` +
    `<div class="btns"><button class="ghostbtn" type="button" data-act="close">棚を見る・並べ直す</button>` +
    `<button class="btn" type="button" data-act="new">新しい本棚</button></div>`;
}
