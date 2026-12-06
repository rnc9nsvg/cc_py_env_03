import './style.css';
import { CONFIG } from './config';
import { KIND_NAME, ROOM, spotOf } from './data/room';
import { installPointer } from './input/pointer';
import { project } from './iso/project';
import { createRng, randomSeed } from './lib/rng';
import { isSoundOn, play, setSoundOn, unlock } from './sound';
import { birdPose } from './state/bird';
import { catPose } from './state/cat';
import { addTrash, floorPose, fold, initialState, insertBook, isClean, isSpread, kindOf, liftOut, locate, placeOnFloor, putInSpot, storedPose, throwAway } from './state/room';
import { isVisiting, visitNow, visitTick, type Visit, type VisitConfig } from './state/visit';
import type { Kind, RoomState, TrashKind } from './types';
import { clampCamera, edgePush, initialCamera, panBy, viewOf, zoomAround, type Camera } from './view/camera';
import { roomViewBox } from './view/layout';
import { renderScene, type Anim, type Toss } from './view/render';
import { pickAt, targetAt, type Target } from './view/targets';

const $ = <T extends Element>(sel: string) => document.querySelector(sel) as T;
const svg = $<SVGSVGElement>('#room');
const infoEl = $<HTMLElement>('#info');
const toastEl = $<HTMLElement>('#toast');
const messBtn = $<HTMLButtonElement>('#mess');
const soundBtn = $<HTMLButtonElement>('#sound');
const fitBtn = $<HTMLButtonElement>('#fit');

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
/** ゴミ箱に吸い込まれている途中のゴミと、最後にゴミ箱に入った時刻 */
let tosses: Toss[] = [];
let binBump: number | null = null;
let drag: { id: string; X: number; Y: number; lift: number; target: Target } | null = null;
let selected: string | null = null;
let cleanAt: number | null = null;
let dirty = true;

// 部屋の拡大・移動（カメラ）。拡大・移動は viewBox を変えるだけ（部屋を描き直さない）
const FULL = roomViewBox(ROOM);
const MAX_ZOOM = CONFIG.view.maxZoom;
let cam: Camera = initialCamera(FULL);
let aspect = FULL.w / FULL.h;
/** 「全体」ボタンで、部屋全体に戻っている途中 */
let camAnim: { from: Camera; to: Camera; start: number; dur: number } | null = null;

function applyView(): void {
  const v = viewOf(FULL, aspect, cam);
  svg.setAttribute('viewBox', `${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.w.toFixed(2)} ${v.h.toFixed(2)}`);
  fitBtn.hidden = cam.zoom <= 1.001 && !camAnim;
}

function measure(): void {
  const r = svg.getBoundingClientRect();
  if (r.width > 0 && r.height > 0) aspect = r.width / r.height;
  cam = clampCamera(FULL, aspect, cam, MAX_ZOOM);
  applyView();
}
measure();
new ResizeObserver(measure).observe(svg);

/** 画面の 1px が SVG の何単位か */
function svgPerPx(): number {
  const r = svg.getBoundingClientRect();
  return r.width > 0 ? viewOf(FULL, aspect, cam).w / r.width : 1;
}

fitBtn.addEventListener('click', () => {
  camAnim = { from: cam, to: initialCamera(FULL), start: performance.now(), dur: 260 };
});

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
  cloth: '服：服の棚の空いているマスへ',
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
    else if (k === 'cloth' && isSpread(state, id)) text = '服：タップしてたたんでから、服の棚へ';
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
    const dur = CONFIG.feel.tumbleMs * Math.sqrt(Math.max(0.25, q.z - p.z));
    anims.set(id, { kind: 'fall', from: floorPose(ROOM, prev, id, q), start: now, dur });
    play('drop', dur / 1000);
  }
}

function settle(id: string): void {
  anims.set(id, { kind: 'settle', start: performance.now(), dur: CONFIG.feel.settleMs });
}

/** しまったときに、ポンと弾む */
function pop(id: string): void {
  anims.set(id, { kind: 'pop', start: performance.now(), dur: CONFIG.feel.popMs });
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
  if (t.why === 'spread') return 'たたんでからしまう';
  if (t.kind === 'level') return 'ここは本の段';
  const sp = spotOf(ROOM, t.spot);
  return sp ? `ここは${KIND_NAME[sp.kind]}の場所` : null;
}

/** 広げてある服をたたむ（タップしたとき）。たためたら true */
function foldCloth(id: string): boolean {
  if (!isSpread(state, id) || locate(state, id).at !== 'floor') return false;
  selected = null;
  setState(fold(ROOM, state, id));
  pop(id);
  play('fold');
  return true;
}

/** ゴミをゴミ箱に捨てる。離した所（タップで捨てたときは、床のゴミの所）から、ゴミ箱に吸い込まれていく */
function toss(id: string, from: { X: number; Y: number } | null): void {
  const trash = state.trash[id];
  const l = locate(state, id);
  const start = from ?? (l.at === 'floor' ? { X: project(l.pos.x, l.pos.y, l.pos.z)[0], Y: project(l.pos.x, l.pos.y, l.pos.z)[1] } : null);
  setState(throwAway(ROOM, state, id));
  if (!trash || !start) return;
  const dur = CONFIG.feel.tossMs;
  tosses.push({ trash, from: start, start: performance.now(), dur });
  play('bin', dur / 1000);
  if (trash.kind === 'can' || trash.kind === 'bottle') play('clink', dur / 1000 + 0.02);
}

function drop(id: string, t: Target, from: { X: number; Y: number } | null): void {
  selected = null;
  if (t.kind === 'level' || t.kind === 'spot') {
    if (t.ok) {
      setState(t.kind === 'level' ? insertBook(ROOM, state, id, t.level, t.index) : putInSpot(ROOM, state, id, t.spot));
      pop(id);
      play('put');
      return;
    }
    // しまえない所で離したら、その前の床に落ちる（失敗っぽい音は鳴らさない。床の音だけ）
    const msg = whyText(t);
    if (msg) toast(msg);
    setState(placeOnFloor(ROOM, state, id, t.below.x, t.below.y, floorTurn(id)));
    settle(id);
    play('floor');
    return;
  }
  if (t.kind === 'bin') {
    if (t.ok) toss(id, from);
    return;
  }
  setState(placeOnFloor(ROOM, state, id, t.x, t.y, floorTurn(id)));
  settle(id);
  play('floor');
}

const pointer = installPointer(svg, {
  enabled: () => true,
  selected: () => selected,
  select: (id) => {
    selected = id;
    dirty = true;
  },
  fold: foldCloth,
  pickAt: (X, Y, tol) => pickAt(ROOM, state, X, Y, tol),
  targetAt: (id, X, Y, snap) => targetAt(ROOM, lifted(id), id, X, Y, snap),
  dragMove: (id, X, Y, lift, target) => {
    drag = { id, X, Y, lift, target };
    dirty = true;
  },
  dragEnd: () => {
    drag = null;
    dirty = true;
  },
  drop,
  panBy: (dx, dy) => {
    camAnim = null;
    const k = svgPerPx();
    cam = panBy(FULL, aspect, cam, -dx * k, -dy * k, MAX_ZOOM);
    applyView();
  },
  zoomBy: (factor, clientX, clientY) => {
    const m = svg.getScreenCTM();
    if (!m) return;
    camAnim = null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    cam = zoomAround(FULL, aspect, cam, factor, p.x, p.y, MAX_ZOOM);
    applyView();
  },
});

/** 物を運んでいるとき、画面のはしに近づいたら、部屋をその向きに動かす（拡大しているときだけ動く） */
function edgePan(dt: number): void {
  const dc = pointer.dragClient();
  if (!dc || cam.zoom <= 1.001) return;
  const r = svg.getBoundingClientRect();
  const push = edgePush(dc.x, dc.y, r, CONFIG.view.edgePx);
  if (!push.dx && !push.dy) return;
  const step = CONFIG.view.edgeSpeed * dt * svgPerPx();
  const next = panBy(FULL, aspect, cam, push.dx * step, push.dy * step, MAX_ZOOM);
  if (next.cx === cam.cx && next.cy === cam.cy) return;
  cam = next;
  applyView();
  pointer.refresh();
}

/** 「全体」ボタンで、部屋全体に戻る動き */
function stepCamAnim(now: number): void {
  if (!camAnim) return;
  const a = camAnim;
  const u = Math.min(1, (now - a.start) / a.dur);
  const e = 1 - (1 - u) * (1 - u);
  const lerp = (p: number, q: number) => p + (q - p) * e;
  cam = clampCamera(FULL, aspect, { zoom: lerp(a.from.zoom, a.to.zoom), cx: lerp(a.from.cx, a.to.cx), cy: lerp(a.from.cy, a.to.cy) }, MAX_ZOOM);
  if (u >= 1) camAnim = null;
  applyView();
  if (drag) pointer.refresh();
}

// 音：ブラウザのきまりで、画面にさわってから鳴らせるようになる。
// 部屋の操作より先に呼ぶ（capture）ので、さわった1回目の音から鳴る
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const) window.addEventListener(type, unlock, { capture: true, passive: true });

function renderSoundBtn(): void {
  const isOn = isSoundOn();
  soundBtn.setAttribute('aria-pressed', String(isOn));
  soundBtn.setAttribute('aria-label', isOn ? '音を消す' : '音を出す');
  soundBtn.title = isOn ? '音を消す' : '音を出す';
  soundBtn.classList.toggle('off', !isOn);
}
soundBtn.addEventListener('click', () => {
  setSoundOn(!isSoundOn());
  renderSoundBtn();
  if (isSoundOn()) play('put');
});
renderSoundBtn();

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
      // 服は広がって落ちる
      setState(placeOnFloor(ROOM, state, st.id, st.to.x, st.to.y, st.to.turn, st.to.spread));
      anims.set(st.id, { kind: 'fall', from, start: now, dur: CONFIG.feel.fallMs });
      play('drop', CONFIG.feel.fallMs / 1000);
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
      play('drop', CONFIG.feel.fallMs / 1000);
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
let lastNow = performance.now();

function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  stepCamAnim(now);
  edgePan(dt);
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
  // ゴミ箱に入りきったゴミは消して、ゴミ箱をゆらす
  const landed = tosses.filter((t) => now >= t.start + t.dur);
  if (landed.length > 0) {
    binBump = Math.max(...landed.map((t) => t.start + t.dur));
    tosses = tosses.filter((t) => now < t.start + t.dur);
    dirty = true;
  }
  const sparkling = cleanAt !== null && now - cleanAt < 1500;
  const moving = isVisiting(visit);
  // ゆれ終わったあとにもう一度描いて、まっすぐに戻す
  const tossing = tosses.length > 0 || (binBump !== null && now - binBump <= CONFIG.feel.binWobbleMs + 100);
  if (dirty || anims.size > 0 || moving || sparkling || tossing) {
    svg.innerHTML = renderScene(ROOM, view, {
      now,
      drag,
      selected,
      cat: catPose(ROOM, visit.mode === 'cat' ? visit.plan : null, now, CONFIG.cat),
      bird: visit.mode === 'bird' ? birdPose(visit.plan, now) : null,
      anims,
      cleanAt,
      tosses,
      binBump,
    });
    renderInfo();
    dirty = false;
  }
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);
