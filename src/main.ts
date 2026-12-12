import './style.css';
import { CONFIG } from './config';
import { binName, guestOwner, itemOf, kindName, ROOMS, SHAPE_NAME, spotOf, stackOf } from './data/room';
import { installPointer } from './input/pointer';
import { project } from './iso/project';
import { randomSeed } from './lib/rng';
import { clearSave, fromSave, readSave, SAVE_INTERVAL_MS, toSave, writeSave } from './save';
import { isSoundOn, play, setSoundOn, unlock } from './sound';
import { birdPose } from './state/bird';
import { catPose } from './state/cat';
import { callNow, catRelaxes, makeHouse, sendHome, shoo, tickHome, type Home, type HouseCtx } from './state/house';
import { floorPose, fold, hangGarment, insertBook, isClean, isGuest, isSpread, kindOf, liftOut, locate, makeBed, messCount, placeOnFloor, putInSpot, putOnStack, throwAway } from './state/room';
import { spillAt, wipe } from './state/spill';
import { isVisiting, type Visit, type VisitConfig } from './state/visit';
import type { Kind, Pose, RoomState, TrashKind } from './types';
import { clampCamera, edgePush, initialCamera, panBy, viewOf, withInsets, zoomAround, type Camera } from './view/camera';
import { iconSvg } from './view/icons';
import { roomViewBox } from './view/layout';
import { BED_ANIM_KEY, renderScene, type Anim, type Homing, type Shine, type Toss } from './view/render';
import { birdHit, catHit, duvetHit, pickAt, targetAt, type Target } from './view/targets';

const $ = <T extends Element>(sel: string) => document.querySelector(sel) as T;
const svg = $<SVGSVGElement>('#room');
const infoEl = $<HTMLElement>('#info');
const toastEl = $<HTMLElement>('#toast');
const messBtn = $<HTMLButtonElement>('#mess');
const soundBtn = $<HTMLButtonElement>('#sound');
const fitBtn = $<HTMLButtonElement>('#fit');
const roomsEl = $<HTMLElement>('#rooms');
const resetBtn = $<HTMLButtonElement>('#reset');
const topEl = $<HTMLElement>('#top');
const dockEl = $<HTMLElement>('#dock');
const menuBtn = $<HTMLButtonElement>('#menu-btn');
const menuEl = $<HTMLElement>('#menu');
const roomNameEl = $<HTMLElement>('#room-name');
const leftEl = $<HTMLElement>('#left');
menuBtn.innerHTML = iconSvg('more');
fitBtn.innerHTML = iconSvg('fit');
($<HTMLElement>('#mess .paw')).innerHTML = iconSvg('paw');

// URL：?seed=数字 で同じ散らかり方、?room=部屋の id で開く部屋、?wait=秒 できれいになってから散らかしに来るまでの時間、
// ?who=cat か bird か wind で来る動物（庭は風も）を決める（確かめる用。wind は庭だけ）。
// 進み具合の保存があれば、続きから（?seed= と ?room= は使わないで、保存の部屋とシードにする）
const url = new URL(window.location.href);
const saved = readSave();
const restored = saved.found ? fromSave(saved.data, ROOMS, performance.now()) : null;
const seedParam = Number(url.searchParams.get('seed'));
const seed = restored?.seed ?? (Number.isInteger(seedParam) && seedParam > 0 ? seedParam : randomSeed());
url.searchParams.set('seed', String(seed));
window.history.replaceState(null, '', url);
const waitParam = Number(url.searchParams.get('wait'));
const whoParam = url.searchParams.get('who');
const visitCfg: VisitConfig = {
  waitSec: waitParam > 0 ? [waitParam, waitParam] : CONFIG.visit.waitSec,
  messySec: CONFIG.visit.messySec,
  maxMess: CONFIG.visit.maxMess,
  birdChance: CONFIG.visit.birdChance,
  windChance: CONFIG.visit.windChance,
  cat: CONFIG.cat,
  bird: CONFIG.bird,
  wind: CONFIG.wind,
  carry: CONFIG.cat.carry,
  spill: CONFIG.spill,
  ...(whoParam === 'cat' || whoParam === 'bird' || whoParam === 'wind' ? { who: whoParam } : {}),
};
$<HTMLElement>('#seed').textContent = String(seed);

// 家の部屋。見ていない部屋にも時間を進めるので、ほかの部屋を片付けている間に、その部屋も散らかっていく
const homes: Home[] = restored?.homes ?? makeHouse(ROOMS, seed);
const roomParam = homes.findIndex((h) => h.room.id === url.searchParams.get('room'));
/** いま見ている部屋 */
let home: Home = homes[restored ? restored.room : Math.max(0, roomParam)] as Home;
url.searchParams.set('room', home.room.id);
window.history.replaceState(null, '', url);
/** 家全体（猫がほかの部屋の物を持ってくるのに使う。見ている部屋からは持っていかない） */
const house = (): HouseCtx => ({ homes, viewing: home });
const anims = new Map<string, Anim>();
/** 布団を整えたときの動き（anims のキー） */
const BED_ANIM = BED_ANIM_KEY;
/** ゴミ箱に吸い込まれている途中のゴミと、最後にゴミ箱に入った時刻 */
let tosses: Toss[] = [];
let binBump: number | null = null;
/** 持ち主の部屋に戻っていく途中の、よその部屋の物（部屋ボタンへ吸い込まれていく） */
let homing: Homing[] = [];
/** よその部屋の物を運んでいて、持ち主の部屋のボタンの上にいる */
let overHome = false;
/** こぼれたばかりの水たまり（id → 広がりはじめる時刻）と、拭き終わって光っている所 */
const spillGrow = new Map<string, number>();
let shines: Shine[] = [];
let drag: { id: string; X: number; Y: number; lift: number; target: Target } | null = null;
let selected: string | null = null;
let cleanAt: number | null = null;
let dirty = true;

// 部屋の拡大・移動（カメラ）。拡大・移動は viewBox を変えるだけ（部屋を描き直さない）
let FULL = roomViewBox(home.room);
const MAX_ZOOM = CONFIG.view.maxZoom;
let cam: Camera = initialCamera(FULL);
let aspect = FULL.w / FULL.h;
/** 「全体」ボタンで、部屋全体に戻っている途中 */
let camAnim: { from: Camera; to: Camera; start: number; dur: number } | null = null;

/**
 * 部屋の絵は画面いっぱいで、上のバーと下の部屋タブが重なる。
 * カメラ（拡大・移動）はバーのあいだ（上から top px、下から bottom px をのぞいた、高さ safe px）を画面として考える
 */
let insets = { top: 0, bottom: 0, safe: 0 };

function applyView(): void {
  const v = withInsets(viewOf(FULL, aspect, cam), insets.safe, insets.top, insets.bottom);
  svg.setAttribute('viewBox', `${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.w.toFixed(2)} ${v.h.toFixed(2)}`);
  fitBtn.hidden = cam.zoom <= 1.001 && !camAnim;
}

function measure(): void {
  const r = svg.getBoundingClientRect();
  if (r.width > 0 && r.height > 0) {
    const gap = 8; // バーと部屋のあいだ
    const top = Math.max(0, topEl.getBoundingClientRect().bottom - r.top + gap);
    const bottom = Math.max(0, r.bottom - dockEl.getBoundingClientRect().top + gap);
    const safe = r.height - top - bottom;
    // バーのあいだがせますぎる画面は、重ねずに画面全体を使う
    insets = safe > 80 ? { top, bottom, safe } : { top: 0, bottom: 0, safe: 0 };
    aspect = r.width / (insets.safe || r.height);
  }
  cam = clampCamera(FULL, aspect, cam, MAX_ZOOM);
  applyView();
}
measure();
const resizeObs = new ResizeObserver(measure);
for (const el of [svg, topEl, dockEl]) resizeObs.observe(el);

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

// 保存があったのに使えなかった・データが変わった部屋を最初からにしたときは、知らせる
if (saved.found && !restored) toast('保存が読めなかったので、最初から');
else if (restored && restored.reset.length > 0) toast(`部屋のつくりが変わったので、${restored.reset.map((r) => r.name).join('・')}は最初から`);

// 進み具合の保存：状態が変わったら保存する（SAVE_INTERVAL_MS に1回まで）。画面を離れるときは、すぐ保存する
/** 最後に保存したときの、部屋ごとの状態・猫か鳥・済んだ手順の数と、見ていた部屋（変わったかを見る） */
let savedSnap: { states: RoomState[]; visits: Visit[]; done: number[]; home: Home } | null = null;
let lastSaveAt = -Infinity;
let saveFailed = false;
/** 「最初から」を押したあと（読み込み直すまで、保存しない） */
let resetting = false;

function unsaved(): boolean {
  const p = savedSnap;
  return !p || p.home !== home || homes.some((h, i) => h.state !== p.states[i] || h.visit !== p.visits[i] || h.done.size !== p.done[i]);
}

function saveNow(): void {
  if (resetting) return;
  const now = performance.now();
  lastSaveAt = now;
  savedSnap = { states: homes.map((h) => h.state), visits: homes.map((h) => h.visit), done: homes.map((h) => h.done.size), home };
  if (writeSave(toSave(homes, home, seed, now))) return;
  // 保存できなくても遊べる。知らせるのは1回だけ
  if (!saveFailed) toast('保存できなかった（このまま遊べる）');
  saveFailed = true;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveNow();
});
window.addEventListener('pagehide', saveNow);

// 「最初から」：確かめてから、保存を消して、新しいシードで読み込み直す
resetBtn.addEventListener('click', () => {
  if (!window.confirm('最初からやり直す？\nいまの片付けの続きは消えます')) return;
  resetting = true;
  clearSave();
  url.searchParams.set('seed', String(randomSeed()));
  url.searchParams.delete('room');
  window.location.replace(url);
});

const HINT: Record<Kind, string> = {
  book: '本：本棚のどの段でも',
  toy: 'おもちゃ：おもちゃ棚の空いているマスへ',
  mug: 'マグ：窓の右の棚へ',
  cushion: 'クッション：ソファの空いている席へ',
  plant: '植木鉢：窓辺の空いている所へ',
  cloth: '服：服の棚の空いているマスへ',
  bigPot: '大きい鉢：レンガの台の空いている所へ',
  smallPot: '小さい鉢：ひな壇の上の段へ',
  plate: 'お皿：食器棚の下の2段に重ねる',
  bowl: 'お椀：食器棚のいちばん上の段に重ねる',
  pan: '鍋・フライパン：コンロの空いている口へ',
  fruit: '果物：果物かごの空いている所へ',
  spice: '調味料：調味料ラックの空いている所へ',
  pillow: '枕：ベッドの頭のほうへ',
  plush: 'ぬいぐるみ：ベッドの足のほうへ',
  garment: '洋服：クローゼットのハンガーへ',
  clock: '時計：ナイトテーブルの上へ',
  bag: 'かばん・帽子：壁のフックへ',
};
const TRASH_NAME: Record<TrashKind, string> = { paper: '紙くず', snack: 'お菓子の袋', twig: '小枝', leaf: '葉っぱ', fallen: '落ち葉' };

/** 選んでいる・つまんでいる物の説明（画面の下） */
function renderInfo(): void {
  const id = drag?.id ?? selected;
  const room = home.room;
  let text = room.bin.bag ? '鉢は大きさに合う台へ。落ち葉は落ち葉の袋へ' : room.bed ? '物はあるべき場所へ。布団はタップで整える' : '物をつまんで、あるべき場所へ。ゴミはゴミ箱へ';
  const owner = id && isGuest(id) ? guestOwner(id) : undefined;
  const it = id ? itemOf(room, id) : undefined;
  // 水たまりがあって、何も選んでいないときは、拭き方
  const liquids = new Set(Object.values(home.state.spills ?? {}).map((sp) => sp.liquid));
  if (!id && liquids.size > 0) text = `こぼれた${liquids.size > 1 ? '水としょうゆ' : liquids.has('soy') ? 'しょうゆ' : '水'}は、なぞって拭く`;
  if (owner && it) text = `${SHAPE_NAME[it.shape]}：${owner.name}の物。下の「${owner.name}」のタブへ`;
  else if (id) {
    const k = kindOf(room, home.state, id);
    const t = home.state.trash[id];
    if (t) text = `${TRASH_NAME[t.kind]}：${binName(room.bin)}へ`;
    else if (k === 'cloth' && isSpread(home.state, id)) text = '服：タップしてたたんでから、服の棚へ';
    // 庭の植木鉢は、ひな壇の下の段
    else if (k === 'plant' && room.plantStand) text = `${kindName(room, k)}：ひな壇の下の段へ`;
    // 寝室の本は、ナイトテーブルの棚
    else if (k === 'book' && room.bookshelf?.clockSpots) text = '本：ナイトテーブルの棚へ';
    else if (k && k !== 'trash') text = HINT[k];
  }
  if (infoEl.textContent !== text) infoEl.textContent = text;
}

function setState(next: RoomState): void {
  const was = isClean(home.state);
  home.state = next;
  changed(was);
}

/** 見ている部屋の状態が変わったあと。was は変わる前にきれいだったか */
function changed(was: boolean): void {
  if (!was && isClean(home.state)) {
    cleanAt = performance.now();
    toast('きれいになった');
  }
  dirty = true;
}

let liftMemo: { id: string; base: RoomState; view: RoomState } | null = null;
/** id の物をつまんでいるあいだの部屋（山から抜いたら、上に乗っていた物は落ちている） */
function lifted(id: string): RoomState {
  if (!liftMemo || liftMemo.id !== id || liftMemo.base !== home.state) liftMemo = { id, base: home.state, view: liftOut(home.room, home.state, id) };
  return liftMemo.view;
}

/** 前に描いた部屋より下にある床の物（山の下の物を抜いたので落ちた物）に、落ちる動きをつける */
function tumble(prev: RoomState, next: RoomState, now: number): void {
  for (const [id, p] of Object.entries(next.floor)) {
    const q = prev.floor[id];
    if (!q || anims.has(id) || q.z - p.z < 0.01) continue;
    const dur = CONFIG.feel.tumbleMs * Math.sqrt(Math.max(0.25, q.z - p.z));
    anims.set(id, { kind: 'fall', from: floorPose(home.room, prev, id, q), start: now, dur });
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
  const l = locate(home.state, id);
  return l.at === 'floor' ? l.pos.turn : false;
}

/** しまえなかったときの、短いひとこと */
function whyText(t: Target, id: string): string | null {
  if ((t.kind !== 'level' && t.kind !== 'spot' && t.kind !== 'stack' && t.kind !== 'rail') || t.ok) return null;
  // よその部屋の物は、この部屋の家具にはしまえない
  if (t.why === 'away') return `これは${guestOwner(id)?.name ?? 'よその部屋'}の物`;
  if (t.why === 'full') return t.kind === 'level' ? 'この段はいっぱい' : 'ここはもういっぱい';
  if (t.why === 'taken') return 'ここはもう入ってる';
  if (t.why === 'spread') return 'たたんでからしまう';
  if (t.kind === 'level') return 'ここは本の段';
  if (t.kind === 'rail') return 'ここは洋服の場所';
  const sp = t.kind === 'stack' ? stackOf(home.room, t.stack) : spotOf(home.room, t.spot);
  return sp ? `ここは${kindName(home.room, sp.kind)}の場所` : null;
}

/** 広げてある服をたたむ（タップしたとき）。たためたら true */
function foldCloth(id: string): boolean {
  if (!isSpread(home.state, id) || locate(home.state, id).at !== 'floor') return false;
  selected = null;
  setState(fold(home.room, home.state, id));
  pop(id);
  play('fold');
  return true;
}

/** 乱れた布団を整える（布団をタップしたとき）。整えたら true */
function smoothBed(X: number, Y: number, tol: number): boolean {
  if (!home.state.messyBed || !duvetHit(home.room, X, Y, tol)) return false;
  setState(makeBed(home.state));
  pop(BED_ANIM);
  play('fold');
  return true;
}

/**
 * 水たまりを拭く（なぞった所。SVG の座標の線分から r 以内）。拭き終わった水たまりは、ピカッと光って「キュッ」
 */
function wipeSpill(X0: number, Y0: number, X1: number, Y1: number, r: number): void {
  const res = wipe(home.state, X0, Y0, X1, Y1, r, CONFIG.spill.doneRatio);
  if (res.wiped === 0) return;
  const now = performance.now();
  for (const d of res.done) {
    const sp = d.spill;
    const half = (sp.n * sp.c) / 2;
    const [X, Y] = project(sp.x + half, sp.y + half, 0);
    shines.push({ X, Y, start: now });
    spillGrow.delete(d.id);
    play('wipe');
  }
  setState(res.state);
}

/**
 * 来ている猫・鳥にさわったか（SVG の座標 X, Y。tol は SVG の単位）。さわったら、猫はなでられて（「ゴロゴロ」）、
 * 鳥はおどろいて、残りを散らかさないで帰る（もう帰っている途中なら、そのまま）。選んでいる物はそのまま。
 * さわったかは、いま描いてある猫・鳥（最後に描いた時刻の位置）で決める
 */
function shooVisitor(X: number, Y: number, tol: number): boolean {
  const v = home.visit;
  const hit =
    v.mode === 'cat' ? catHit(catPose(home.room, v.plan, lastNow, CONFIG.cat), X, Y, tol) : v.mode === 'bird' ? birdHit(birdPose(v.plan, lastNow), X, Y, tol) : false;
  if (!hit) return false;
  const who = shoo(home, performance.now(), visitCfg);
  if (who === 'cat') play('purr');
  if (who) dirty = true;
  return true;
}

/** ゴミをゴミ箱に捨てる。離した所（タップで捨てたときは、床のゴミの所）から、ゴミ箱に吸い込まれていく */
function toss(id: string, from: { X: number; Y: number } | null): void {
  const trash = home.state.trash[id];
  const l = locate(home.state, id);
  const start = from ?? (l.at === 'floor' ? { X: project(l.pos.x, l.pos.y, l.pos.z)[0], Y: project(l.pos.x, l.pos.y, l.pos.z)[1] } : null);
  setState(throwAway(home.room, home.state, id));
  if (!trash || !start) return;
  const dur = CONFIG.feel.tossMs;
  tosses.push({ trash, from: start, start: performance.now(), dur });
  // 落ち葉の袋（庭）は「カサッ」
  play(home.room.bin.bag ? 'leaf' : 'bin', dur / 1000);
}

function drop(id: string, t: Target, from: { X: number; Y: number } | null): void {
  selected = null;
  if (t.kind === 'level' || t.kind === 'spot' || t.kind === 'stack' || t.kind === 'rail') {
    if (t.ok) {
      if (t.kind === 'level') setState(insertBook(home.room, home.state, id, t.level, t.index));
      else if (t.kind === 'spot') setState(putInSpot(home.room, home.state, id, t.spot));
      else if (t.kind === 'rail') setState(hangGarment(home.room, home.state, id, t.index));
      else setState(putOnStack(home.room, home.state, id, t.stack));
      pop(id);
      // お皿・お椀を重ねたときは「カチャッ」
      play(t.kind === 'stack' ? 'dish' : 'put');
      return;
    }
    // しまえない所で離したら、その前の床に落ちる（失敗っぽい音は鳴らさない。床の音だけ）
    const msg = whyText(t, id);
    if (msg) toast(msg);
    setState(placeOnFloor(home.room, home.state, id, t.below.x, t.below.y, floorTurn(id)));
    settle(id);
    play('floor');
    return;
  }
  if (t.kind === 'bin') {
    if (t.ok) toss(id, from);
    return;
  }
  setState(placeOnFloor(home.room, home.state, id, t.x, t.y, floorTurn(id)));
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
  makeBed: smoothBed,
  pickAt: (X, Y, tol, floorTol) => pickAt(home.room, home.state, X, Y, tol, floorTol),
  targetAt: (id, X, Y, snap) => targetAt(home.room, lifted(id), id, X, Y, snap),
  dragMove: (id, X, Y, lift, target) => {
    drag = { id, X, Y, lift, target };
    dirty = true;
  },
  dragEnd: () => {
    drag = null;
    overHome = false;
    dirty = true;
  },
  drop,
  outside: (id, points, release) => {
    // よその部屋の物を、持ち主の部屋のボタンの上で離したら、持ち主の部屋に戻す
    const owner = isGuest(id) ? homes.findIndex((h) => h.room.id === guestOwner(id)?.id) : -1;
    const b = roomBtns[owner];
    const over = !!b && points.some((p) => onButton(b, p));
    if (over !== overHome) {
      overHome = over;
      renderRoomBtns();
    }
    if (!release || !over) return false;
    overHome = false;
    returnGuest(id, release);
    return true;
  },
  shoo: shooVisitor,
  spillAt: (X, Y, r) => spillAt(home.state, X, Y, r) !== null,
  wipe: wipeSpill,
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

/** 画面の点 p が、ボタン b の上か（少し外れていても、上とみなす） */
function onButton(b: HTMLElement, p: { x: number; y: number }): boolean {
  const r = b.getBoundingClientRect();
  const pad = 6;
  return p.x >= r.left - pad && p.x <= r.right + pad && p.y >= r.top - pad && p.y <= r.bottom + pad;
}

/** ボタン b の真ん中の、SVG の座標 */
function buttonInSvg(b: HTMLElement): { X: number; Y: number } | null {
  const m = svg.getScreenCTM();
  if (!m) return null;
  const r = b.getBoundingClientRect();
  const p = new DOMPoint(r.left + r.width / 2, r.top + r.height / 2).matrixTransform(m.inverse());
  return { X: p.x, Y: p.y };
}

/**
 * よその部屋の物 gid を、見ている部屋の床から持ち主の部屋に戻す（持ち主の部屋の空いている所にしまう）。
 * 離した所（タップで戻したときは、床の物の所）から、持ち主の部屋のボタンへ吸い込まれていって、ボタンがポンと弾む
 */
function returnGuest(gid: string, from: { X: number; Y: number } | null): void {
  const it = itemOf(home.room, gid);
  const l = locate(home.state, gid);
  if (!it || l.at !== 'floor') return;
  const [px, py] = project(l.pos.x, l.pos.y, l.pos.z);
  const start = from ?? { X: px, Y: py };
  const was = isClean(home.state);
  const owner = sendHome(homes, home, gid);
  if (!owner) return;
  selected = null;
  changed(was);
  const b = roomBtns[homes.indexOf(owner)];
  if (!b) return;
  const dur = CONFIG.feel.homeMs;
  homing.push({ item: it, from: start, to: buttonInSvg(b) ?? start, start: performance.now(), dur });
  play('put', dur / 1000);
  window.setTimeout(() => {
    b.classList.remove('pop');
    void b.offsetWidth; // もう一度弾ませるために、いったん外したのを反映させる
    b.classList.add('pop');
  }, dur);
}

/**
 * 物を運んでいるとき、画面のはしに近づいたら、部屋をその向きに動かす（拡大しているときだけ動く）。
 * よその部屋の物を運んでいるときは、下のはしでは動かさない（下の部屋のタブへ持っていくので）
 */
function edgePan(dt: number): void {
  const dc = pointer.dragClient();
  if (!dc || cam.zoom <= 1.001) return;
  // はしは、バーに隠れていない所のはし
  const r = svg.getBoundingClientRect();
  const area = insets.safe > 0 ? { left: r.left, top: r.top + insets.top, width: r.width, height: insets.safe } : r;
  const push = edgePush(dc.x, dc.y, area, CONFIG.view.edgePx, drag && isGuest(drag.id) ? 'down' : null);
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

/** 見ている部屋で、猫が落とした物・鳥が置いたゴミに、落ちる動きと音をつける（風の落ち葉は、舞うところは描いてあるので、着いて落ち着くだけ。音なし） */
function showFalls(falls: readonly { id: string; from: Pose; leaf?: boolean; carried?: boolean; spill?: string }[], now: number): void {
  for (const f of falls) {
    if (selected === f.id) selected = null;
    // マグ・びんからこぼれたら、物が床に着くころから水たまりが広がる
    if (f.spill) spillGrow.set(f.spill, now + CONFIG.feel.fallMs * 0.8);
    // ほかの部屋から持ってきた物
    if (f.carried) {
      const owner = guestOwner(f.id);
      const it = itemOf(home.room, f.id);
      if (owner && it) toast(`猫が${owner.name}の${SHAPE_NAME[it.shape]}を持ってきた`);
    }
    if (f.leaf) {
      anims.set(f.id, { kind: 'settle', start: now, dur: CONFIG.feel.settleMs });
      dirty = true;
      continue;
    }
    anims.set(f.id, { kind: 'fall', from: f.from, start: now, dur: CONFIG.feel.fallMs });
    play('drop', CONFIG.feel.fallMs / 1000);
    dirty = true;
  }
}

messBtn.addEventListener('click', () => {
  if (callNow(home, performance.now(), visitCfg, drag?.id ?? null, house())) dirty = true;
  messBtn.disabled = isVisiting(home.visit);
});
// 保存の続きから開いたときは、猫か鳥が来ている途中のことがある
messBtn.disabled = isVisiting(home.visit);

// 部屋のタブ：押した部屋を見る。タブには、部屋のアイコンと、その部屋の床に出ている物とゴミの数を出す
const roomBtns = homes.map((h, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'room-btn';
  b.innerHTML = `${iconSvg(h.room.id)}<span class="name"></span><span class="n" aria-hidden="true"></span>`;
  (b.querySelector('.name') as HTMLElement).textContent = h.room.name;
  b.addEventListener('click', () => {
    // よその部屋の物を選んでいて、持ち主の部屋のボタンを押したら、持ち主の部屋に戻す（タップ2回）
    if (selected && !drag && isGuest(selected) && guestOwner(selected)?.id === h.room.id) {
      returnGuest(selected, null);
      return;
    }
    goRoom(i);
  });
  roomsEl.append(b);
  return b;
});
const shownCount: (number | null)[] = homes.map(() => null);

function renderRoomBtns(): void {
  renderTitle();
  // よその部屋の物をつまんでいる・選んでいるときは、持ち主の部屋のボタンを光らせる（運んでいて、その上にいたら、もっと）
  const held = drag?.id ?? selected;
  const ownerId = held && isGuest(held) ? guestOwner(held)?.id : undefined;
  homes.forEach((h, i) => {
    const b = roomBtns[i] as HTMLButtonElement;
    const on = h === home;
    if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
    const glow = h.room.id === ownerId;
    if (b.classList.contains('home-of') !== glow) b.classList.toggle('home-of', glow);
    const over = glow && overHome && !!drag;
    if (b.classList.contains('over') !== over) b.classList.toggle('over', over);
    const n = messCount(h.state);
    if (shownCount[i] === n) return;
    shownCount[i] = n;
    const el = b.querySelector('.n') as HTMLElement;
    el.textContent = n === 0 ? '✓' : String(n);
    b.classList.toggle('clean', n === 0);
    b.setAttribute('aria-label', `${h.room.name}（${n === 0 ? 'きれい' : `床に${n}個`}）`);
  });
}

/** 上のバー：見ている部屋の名前と、床に残っている数（きれいなら「きれい」） */
let shownTitle = '';
function renderTitle(): void {
  const n = messCount(home.state);
  const key = `${home.room.id}:${n}`;
  if (shownTitle === key) return;
  shownTitle = key;
  roomNameEl.textContent = home.room.name;
  leftEl.textContent = n === 0 ? 'きれい' : `あと ${n} 個`;
  leftEl.classList.toggle('clean', n === 0);
}

// メニュー（「…」）：開くと、ゲームの名前・部屋 No.・「最初から」。外を押すか Esc で閉じる
function setMenu(open: boolean): void {
  menuEl.hidden = !open;
  menuBtn.setAttribute('aria-expanded', String(open));
}
menuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setMenu(menuEl.hidden);
});
document.addEventListener('pointerdown', (e) => {
  if (!menuEl.hidden && !menuEl.contains(e.target as Node) && e.target !== menuBtn && !menuBtn.contains(e.target as Node)) setMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !menuEl.hidden) {
    setMenu(false);
    menuBtn.focus();
  }
});

/** i 番目の部屋に移る。つまんでいた物・選んでいた物はやめて、部屋全体が見える大きさから */
function goRoom(i: number): void {
  const next = homes[i];
  if (!next || next === home) return;
  pointer.cancel();
  drag = null;
  selected = null;
  liftMemo = null;
  anims.clear();
  tosses = [];
  binBump = null;
  homing = [];
  overHome = false;
  spillGrow.clear();
  shines = [];
  cleanAt = null;
  toastEl.classList.remove('on');
  home = next;
  shown = home.state;
  FULL = roomViewBox(home.room);
  camAnim = null;
  cam = initialCamera(FULL);
  measure();
  messBtn.disabled = isVisiting(home.visit);
  url.searchParams.set('room', home.room.id);
  window.history.replaceState(null, '', url);
  renderRoomBtns();
  dirty = true;
}

let shown: RoomState = home.state;
let lastNow = performance.now();

function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  stepCamAnim(now);
  edgePan(dt);
  // 家のどの部屋にも時間を進める（見ていない部屋は、動きも音もなしで散らかる。猫は、ほかの部屋の物を持ってくることもある）
  const ctx = house();
  for (const h of homes) {
    const looking = h === home;
    const r = tickHome(h, now, visitCfg, looking ? (drag?.id ?? null) : null, ctx);
    if (!looking) continue;
    showFalls(r.falls, now);
    if (r.changed) {
      dirty = true;
      messBtn.disabled = isVisiting(h.visit);
    }
  }
  renderRoomBtns();
  if (now - lastSaveAt >= SAVE_INTERVAL_MS && unsaved()) saveNow();

  // つまんでいる物は部屋から抜いて描く（山の上の物は落ちる）
  const view = drag ? lifted(drag.id) : home.state;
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
  // 持ち主の部屋のボタンまで飛んでいったら消す
  if (homing.some((h) => now >= h.start + h.dur)) {
    homing = homing.filter((h) => now < h.start + h.dur);
    dirty = true;
  }
  // 広がり終わった水たまり・光り終わった所
  for (const [id, t] of spillGrow) if (now > t + CONFIG.spill.growMs) spillGrow.delete(id);
  if (shines.some((sh) => now > sh.start + CONFIG.spill.shineMs)) {
    shines = shines.filter((sh) => now <= sh.start + CONFIG.spill.shineMs);
    dirty = true;
  }
  const sparkling = cleanAt !== null && now - cleanAt < 1500;
  const moving = isVisiting(home.visit);
  // ゆれ終わったあとにもう一度描いて、まっすぐに戻す
  const tossing = tosses.length > 0 || (binBump !== null && now - binBump <= CONFIG.feel.binWobbleMs + 100);
  if (dirty || anims.size > 0 || moving || sparkling || tossing || homing.length > 0 || spillGrow.size > 0 || shines.length > 0) {
    const visit = home.visit;
    svg.innerHTML = renderScene(home.room, view, {
      now,
      drag,
      selected,
      cat: catPose(home.room, visit.mode === 'cat' ? visit.plan : null, now, CONFIG.cat),
      bird: visit.mode === 'bird' ? birdPose(visit.plan, now) : null,
      wind: visit.mode === 'wind' ? visit.plan : null,
      anims,
      cleanAt,
      tosses,
      binBump,
      relax: catRelaxes(home),
      homing,
      spillGrow,
      shines,
    });
    renderInfo();
    dirty = false;
  }
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);
