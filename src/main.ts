import './style.css';
import { CONFIG } from './config';
import { KIND_NAME, ROOM, spotOf } from './data/room';
import { installPointer } from './input/pointer';
import { createRng, randomSeed } from './lib/rng';
import { birdPose } from './state/bird';
import { catPose } from './state/cat';
import { addTrash, floorPose, initialState, insertBook, isClean, kindOf, liftOut, locate, placeOnFloor, putInSpot, storedPose, throwAway } from './state/room';
import { isVisiting, visitNow, visitTick, type Visit, type VisitConfig } from './state/visit';
import type { Kind, RoomState, TrashKind } from './types';
import { roomViewBox } from './view/layout';
import { renderScene, type Anim } from './view/render';
import { pickAt, targetAt, type Target } from './view/targets';

const $ = <T extends Element>(sel: string) => document.querySelector(sel) as T;
const svg = $<SVGSVGElement>('#room');
const infoEl = $<HTMLElement>('#info');
const toastEl = $<HTMLElement>('#toast');
const messBtn = $<HTMLButtonElement>('#mess');

// URL：?seed=数字 で同じ散らかり方、?wait=秒 できれいになってから散らかしに来るまでの時間、?who=cat か bird で来る動物を決める（確かめる用）
const url = new URL(window.location.href);
const seedParam = Number(url.searchParams.get('seed'));
const seed = Number.isInteger(seedParam) && seedParam > 0 ? seedParam : randomSeed();
url.searchParams.set('seed', String(seed));
window.history.replaceState(null, '', url);
const waitParam = Number(url.searchParams.get('wait'));
const whoParam = url.searchParams.get('who');
const visitCfg: VisitConfig = {
  waitSec: waitParam > 0 ? [waitParam, waitParam] : CONFIG.visit.waitSec,
  messySec: CONFIG.visit.messySec,
  maxMess: CONFIG.visit.maxMess,
  birdChance: CONFIG.visit.birdChance,
  cat: CONFIG.cat,
  bird: CONFIG.bird,
  ...(whoParam === 'cat' || whoParam === 'bird' ? { who: whoParam } : {}),
};
$<HTMLElement>('#seed').textContent = String(seed);

let state: RoomState = initialState(ROOM, seed);
let visit: Visit = { mode: 'rest' };
let birdVisits = 0;
const visitRng = createRng(seed ^ 0x5bd1e995);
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

const HINT: Record<Kind, string> = {
  book: '本：本棚のどの段でも',
  toy: 'おもちゃ：おもちゃ棚の空いているマスへ',
  mug: 'マグ：窓の右の棚へ',
  cushion: 'クッション：ソファの空いている席へ',
  plant: '植木鉢：窓辺の空いている所へ',
  cloth: '服：洗濯かごの空いている所へ',
};
const TRASH_NAME: Record<TrashKind, string> = { paper: '紙くず', can: '空き缶', bottle: 'ペットボトル', snack: 'お菓子の袋', twig: '小枝', leaf: '葉っぱ' };

/** 選んでいる・つまんでいる物の説明（画面の下） */
function renderInfo(): void {
  const id = drag?.id ?? selected;
  let text = '物をつまんで、あるべき場所へ。ゴミはゴミ箱へ';
  if (id) {
    const k = kindOf(ROOM, state, id);
    const t = state.trash[id];
    if (t) text = `${TRASH_NAME[t.kind]}：ゴミ箱へ`;
    else if (k && k !== 'trash') text = HINT[k];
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

let liftMemo: { id: string; base: RoomState; view: RoomState } | null = null;
/** id の物をつまんでいるあいだの部屋（山から抜いたら、上に乗っていた物は落ちている） */
function lifted(id: string): RoomState {
  if (!liftMemo || liftMemo.id !== id || liftMemo.base !== state) liftMemo = { id, base: state, view: liftOut(ROOM, state, id) };
  return liftMemo.view;
}

/** 前に描いた部屋より下にある床の物（山の下の物を抜いたので落ちた物）に、落ちる動きをつける */
function tumble(prev: RoomState, next: RoomState, now: number): void {
  for (const [id, p] of Object.entries(next.floor)) {
    const q = prev.floor[id];
    if (!q || anims.has(id) || q.z - p.z < 0.01) continue;
    anims.set(id, { kind: 'fall', from: floorPose(ROOM, id, q), start: now, dur: CONFIG.feel.tumbleMs * Math.sqrt(Math.max(0.25, q.z - p.z)) });
  }
}

function settle(id: string): void {
  anims.set(id, { kind: 'settle', start: performance.now(), dur: CONFIG.feel.settleMs });
}

function floorTurn(id: string): boolean {
  const l = locate(state, id);
  return l.at === 'floor' ? l.pos.turn : false;
}

/** しまえなかったときの、短いひとこと */
function whyText(t: Target): string | null {
  if ((t.kind !== 'level' && t.kind !== 'spot') || t.ok) return null;
  if (t.why === 'full') return 'この段はいっぱい';
  if (t.why === 'taken') return 'ここはもう入ってる';
  if (t.kind === 'level') return 'ここは本の段';
  const sp = spotOf(ROOM, t.spot);
  return sp ? `ここは${KIND_NAME[sp.kind]}の場所` : null;
}

function drop(id: string, t: Target): void {
  selected = null;
  if (t.kind === 'level' || t.kind === 'spot') {
    if (t.ok) {
      setState(t.kind === 'level' ? insertBook(ROOM, state, id, t.level, t.index) : putInSpot(ROOM, state, id, t.spot));
      settle(id);
      return;
    }
    // しまえない所で離したら、その前の床に落ちる
    const msg = whyText(t);
    if (msg) toast(msg);
    setState(placeOnFloor(ROOM, state, id, t.below.x, t.below.y, floorTurn(id)));
    settle(id);
    return;
  }
  if (t.kind === 'bin') {
    if (t.ok) setState(throwAway(ROOM, state, id));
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
  pickAt: (X, Y, tol) => pickAt(ROOM, state, X, Y, tol),
  targetAt: (id, X, Y, snap) => targetAt(ROOM, lifted(id), id, X, Y, snap),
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

/** 猫・鳥の計画のうち、時間が来た分を進める（物を落とす・ゴミを置く） */
function runVisitSteps(now: number): void {
  if (visit.mode === 'cat') {
    const plan = visit.plan;
    for (const st of plan.steps) {
      const key = `cat${plan.start}:${st.id}`;
      if (st.at > now || doneSteps.has(key)) continue;
      doneSteps.add(key);
      const l = locate(state, st.id);
      // もうそこに無い物や、つまんでいる物は落とさない
      const same = st.from.at === 'shelf' ? l.at === 'shelf' && l.level === st.from.level : l.at === 'spot' && l.spot === st.from.spot;
      if (!same || drag?.id === st.id) continue;
      const from = storedPose(ROOM, state, st.id);
      if (!from) continue;
      if (selected === st.id) selected = null;
      setState(placeOnFloor(ROOM, state, st.id, st.to.x, st.to.y, st.to.turn));
      anims.set(st.id, { kind: 'fall', from, start: now, dur: CONFIG.feel.fallMs });
    }
  }
  if (visit.mode === 'bird') {
    const plan = visit.plan;
    for (const st of plan.steps) {
      const key = `bird${plan.start}:${st.trash.id}`;
      if (st.at > now || doneSteps.has(key)) continue;
      doneSteps.add(key);
      const b = birdPose(plan, st.at);
      setState(addTrash(ROOM, state, st.trash, st.to.x, st.to.y, st.to.turn));
      anims.set(st.trash.id, { kind: 'fall', from: { x: b.x, y: b.y, z: b.z, face: 'y', lying: false }, start: now, dur: CONFIG.feel.fallMs });
    }
  }
}

/** 猫か鳥が来るのを始める・終える（visitTick と「散らかす」ボタンの両方から） */
function applyVisit(r: { visit: Visit; started?: Visit }): void {
  if (r.started?.mode === 'bird') birdVisits++;
  if (r.visit !== visit) dirty = true;
  visit = r.visit;
  messBtn.disabled = isVisiting(visit);
}

messBtn.addEventListener('click', () => {
  applyVisit(visitNow(ROOM, state, visit, performance.now(), visitRng, visitCfg, drag?.id ?? null, `bird${birdVisits + 1}`));
});

let shown: RoomState = state;

function frame(now: number): void {
  applyVisit(visitTick(ROOM, state, visit, now, visitRng, visitCfg, drag?.id ?? null, `bird${birdVisits + 1}`));
  runVisitSteps(now);

  // つまんでいる物は部屋から抜いて描く（山の上の物は落ちる）
  const view = drag ? lifted(drag.id) : state;
  if (view !== shown) {
    tumble(shown, view, now);
    shown = view;
    dirty = true;
  }

  for (const [id, a] of anims) if (now > a.start + a.dur) anims.delete(id);
  const sparkling = cleanAt !== null && now - cleanAt < 1500;
  const moving = isVisiting(visit);
  if (dirty || anims.size > 0 || moving || sparkling) {
    svg.innerHTML = renderScene(ROOM, view, {
      now,
      drag,
      selected,
      cat: catPose(ROOM, visit.mode === 'cat' ? visit.plan : null, now, CONFIG.cat),
      bird: visit.mode === 'bird' ? birdPose(visit.plan, now) : null,
      anims,
      cleanAt,
    });
    renderInfo();
    dirty = false;
  }
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);
