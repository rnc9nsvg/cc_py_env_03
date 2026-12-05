import './style.css';
import { CONFIG } from './config';
import { ROOM } from './data/room';
import { installPointer } from './input/pointer';
import { createRng, randomSeed } from './lib/rng';
import { catPose, catTick, type CatConfig, type CatState } from './state/cat';
import { bookOf, canPlace, initialState, insertBook, isClean, locate, placeOnFloor, slotsOf, throwAway } from './state/room';
import type { RoomState } from './types';
import { roomViewBox } from './view/layout';
import { renderScene, type Anim } from './view/render';
import { targetAt, type Target } from './view/targets';

const $ = <T extends Element>(sel: string) => document.querySelector(sel) as T;
const svg = $<SVGSVGElement>('#room');
const infoEl = $<HTMLElement>('#info');
const toastEl = $<HTMLElement>('#toast');

// URL：?seed=数字 で同じ散らかり方、?wait=秒 で猫が来るまでの時間を固定（確かめる用）
const url = new URL(window.location.href);
const seedParam = Number(url.searchParams.get('seed'));
const seed = Number.isInteger(seedParam) && seedParam > 0 ? seedParam : randomSeed();
url.searchParams.set('seed', String(seed));
window.history.replaceState(null, '', url);
const waitParam = Number(url.searchParams.get('wait'));
const catCfg: CatConfig = { ...CONFIG.cat, waitSec: waitParam > 0 ? [waitParam, waitParam] : CONFIG.cat.waitSec };
$<HTMLElement>('#seed').textContent = String(seed);

let state: RoomState = initialState(ROOM, seed);
let cat: CatState = { mode: 'rest' };
const catRng = createRng(seed ^ 0x5bd1e995);
const anims = new Map<string, Anim>();
const doneSteps = new Set<string>();
let drag: { id: string; X: number; Y: number; target: Target } | null = null;
let selected: string | null = null;
let cleanAt: number | null = null;
let dirty = true;

const vb = roomViewBox(ROOM);
svg.setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);

function toast(text: string): void {
  toastEl.textContent = text;
  toastEl.classList.add('on');
  window.clearTimeout(Number(toastEl.dataset.t));
  toastEl.dataset.t = String(window.setTimeout(() => toastEl.classList.remove('on'), CONFIG.feel.toastMs));
}

function catName(id: string): string {
  return ROOM.categories.find((c) => c.id === id)?.name ?? id;
}

/** 選んでいる・つまんでいる物の説明（画面の下） */
function renderInfo(): void {
  const id = drag?.id ?? selected;
  let text = '物をつまんで、あるべき場所へ。紙くずはゴミ箱へ';
  if (id && state.trash[id]) text = '紙くず：ゴミ箱へ';
  else if (id) {
    const b = bookOf(ROOM, id);
    if (b) text = `${catName(b.category)}：同じマークの札の段へ`;
  }
  if (infoEl.textContent !== text) infoEl.textContent = text;
}

function setState(next: RoomState): void {
  const was = isClean(state);
  state = next;
  if (!was && isClean(state)) {
    cleanAt = performance.now();
    toast('きれいになった');
  }
  dirty = true;
}

function settle(id: string): void {
  anims.set(id, { kind: 'settle', start: performance.now(), dur: CONFIG.feel.settleMs });
}

function floorTurn(id: string): boolean {
  const l = locate(state, id);
  return l.at === 'floor' ? l.pos.turn : false;
}

function drop(id: string, t: Target): void {
  selected = null;
  if (t.kind === 'level') {
    if (t.ok) {
      setState(insertBook(state, id, t.level, t.index));
      settle(id);
      return;
    }
    // 入らない段で離したら、その段の前の床に落ちる
    const c = canPlace(ROOM, state, id, t.level);
    const lv = ROOM.shelf.levels[t.level];
    if (!c.ok && lv) {
      if (c.reason === 'category' || c.reason === 'tooTall') toast(`ここは${catName(lv.category)}の段`);
      else if (c.reason === 'full') toast('この段はいっぱい');
    }
    setState(placeOnFloor(ROOM, state, id, t.below.x, t.below.y, floorTurn(id)));
    settle(id);
    return;
  }
  if (t.kind === 'bin') {
    if (t.ok) setState(throwAway(state, id));
    return;
  }
  setState(placeOnFloor(ROOM, state, id, t.x, t.y, floorTurn(id)));
  settle(id);
}

installPointer(svg, {
  enabled: () => true,
  selected: () => selected,
  select: (id) => {
    selected = id;
    dirty = true;
  },
  targetAt: (id, X, Y, snap) => targetAt(ROOM, state, id, X, Y, snap),
  dragMove: (id, X, Y, target) => {
    drag = { id, X, Y, target };
    dirty = true;
  },
  dragEnd: () => {
    drag = null;
    dirty = true;
  },
  drop,
});

/** 猫の計画のうち、時間が来た分の本を落とす */
function runCatSteps(now: number): void {
  if (cat.mode !== 'mess') return;
  const plan = cat.plan;
  for (const st of plan.steps) {
    const key = `${plan.start}:${st.id}`;
    if (st.at > now || doneSteps.has(key)) continue;
    doneSteps.add(key);
    const l = locate(state, st.id);
    // もうその段に無い本や、つまんでいる本は落とさない
    if (l.at !== 'shelf' || l.level !== st.level || drag?.id === st.id) continue;
    const lv = ROOM.shelf.levels[st.level];
    const b = bookOf(ROOM, st.id);
    const slot = slotsOf(ROOM, state.levels[st.level] ?? []).find((sl) => sl.id === st.id);
    if (!lv || !b || !slot) continue;
    const from = [ROOM.shelf.depth - 0.06 - b.depth, slot.y0, lv.z] as const;
    if (selected === st.id) selected = null;
    setState(placeOnFloor(ROOM, state, st.id, st.to.x, st.to.y, st.to.turn));
    anims.set(st.id, { kind: 'fall', from, start: now, dur: CONFIG.feel.fallMs });
  }
}

function frame(now: number): void {
  const r = catTick(ROOM, state, cat, now, catRng, catCfg, drag?.id ?? null);
  if (r.cat !== cat) dirty = true;
  cat = r.cat;
  runCatSteps(now);

  for (const [id, a] of anims) if (now > a.start + a.dur) anims.delete(id);
  const sparkling = cleanAt !== null && now - cleanAt < 1500;
  if (dirty || anims.size > 0 || cat.mode === 'mess' || sparkling) {
    svg.innerHTML = renderScene(ROOM, state, {
      now,
      drag,
      selected,
      cat: catPose(ROOM, cat, now, catCfg),
      anims,
      cleanAt,
    });
    renderInfo();
    dirty = false;
  }
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);
