import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { footprints, ROOMS } from '../src/data/room';
import { project } from '../src/iso/project';
import { createSavableRng } from '../src/lib/rng';
import { checkState, fromSave, toSave } from '../src/save';
import { callNow, catRelaxes, makeHome, makeHouse, spillSeed, tickHome, type Fall, type Home } from '../src/state/house';
import { hiddenOnFloor, isClean, messCount, placeOnFloor } from '../src/state/room';
import { cellCenter, makeSpill, maybeSpill, spillAt, spillCount, spillId, wetCount, wipe, type SpillConfig } from '../src/state/spill';
import { maxMessOf, type VisitConfig } from '../src/state/visit';
import type { RoomDef, RoomState, Spill } from '../src/types';
import { renderScene, type SceneUi } from '../src/view/render';
import { cleanRoom } from './helpers';

const room = (id: string) => ROOMS.find((r) => r.id === id) as RoomDef;
const LIVING = room('living');
const STUDY = room('study');
const KITCHEN = room('kitchen');
const KIDS = room('kids');

/** いつもこぼれる設定 */
const always: SpillConfig = { ...CONFIG.spill, chance: 1 };
const base: VisitConfig = { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird, wind: CONFIG.wind };

/** 床の (x, y) に水たまりを作った部屋（seed で形が決まる） */
function withSpill(r: RoomDef, s: RoomState, x: number, y: number, seed = 1, id = 'mug1'): RoomState {
  const sp = makeSpill(r, s, x, y, 'water', createSavableRng(seed), CONFIG.spill);
  expect(sp).not.toBeNull();
  return { ...s, spills: { ...s.spills, [spillId(id)]: sp as Spill } };
}

/** 濡れているマスの真ん中（部屋の座標） */
function wetCells(sp: Spill): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < sp.wet.length; k++) if (sp.wet[k] === '1') out.push(cellCenter(sp, k));
  return out;
}

/** 片付けた部屋に猫を呼んで、帰るまで進める。落ちた物と、こぼれた水たまり */
function catVisit(r: RoomDef, seed: number, cfg: VisitConfig): { h: Home; falls: Fall[] } {
  const h: Home = { ...makeHome(r, seed), state: cleanRoom(seed, r) };
  callNow(h, 0, { ...cfg, who: 'cat' }, null);
  const v = h.visit;
  const end = v.mode === 'cat' ? v.plan.end : 0;
  const falls: Fall[] = [];
  for (let t = 0; t <= end + 100; t += 50) falls.push(...tickHome(h, t, cfg, null).falls);
  return { h, falls };
}

describe('こぼれた水・しょうゆ（水たまり）', () => {
  it('設定：マグは水、調味料のびんはしょうゆ。半分の割合で、1部屋に2つまで', () => {
    expect(CONFIG.spill.chance).toBe(0.5);
    expect(CONFIG.spill.max).toBe(2);
    expect(CONFIG.spill.shapes).toEqual({ mug: 'water', bottle: 'soy' });
    expect(CONFIG.spill.doneRatio).toBe(0.9);
  });

  it('水たまりは、部屋の床の中で、家具の下・ゴミ箱の下・見えない所には広がらない', () => {
    for (const r of [LIVING, STUDY, KITCHEN])
      for (let seed = 1; seed <= 40; seed++) {
        const rng = createSavableRng(seed);
        const s = cleanRoom(seed, r);
        const x = 0.3 + rng() * (r.size.w - 0.6);
        const y = 0.3 + rng() * (r.size.d - 0.6);
        const sp = makeSpill(r, s, x, y, 'water', rng, CONFIG.spill);
        if (!sp) continue;
        expect(wetCount(sp)).toBe(sp.n0);
        expect(sp.n0).toBeGreaterThanOrEqual(20);
        for (const p of wetCells(sp)) {
          expect(p.x > 0 && p.x < r.size.w && p.y > 0 && p.y < r.size.d, `${r.id} ${seed}`).toBe(true);
          expect(footprints(r).some((f) => p.x > f.x0 && p.x < f.x1 && p.y > f.y0 && p.y < f.y1)).toBe(false);
          expect(Math.hypot(p.x - r.bin.x, p.y - r.bin.y)).toBeGreaterThan(r.bin.r);
          expect(hiddenOnFloor(r, p.x, p.y, sp.c / 2)).toBe(false);
        }
      }
  });

  it('同じ乱数なら同じ形。ほかの水たまりの所には広がらない', () => {
    const s = cleanRoom(2, LIVING);
    const a = makeSpill(LIVING, s, 3.5, 3.5, 'water', createSavableRng(7), CONFIG.spill);
    const b = makeSpill(LIVING, s, 3.5, 3.5, 'water', createSavableRng(7), CONFIG.spill);
    expect(a).toEqual(b);
    const s2 = withSpill(LIVING, s, 3.5, 3.5, 7, 'mug1');
    const c = makeSpill(LIVING, s2, 3.7, 3.6, 'water', createSavableRng(8), CONFIG.spill);
    const wet1 = wetCells(s2.spills?.[spillId('mug1')] as Spill);
    for (const p of c ? wetCells(c) : []) expect(wet1.some((q) => Math.abs(q.x - p.x) < 0.049 && Math.abs(q.y - p.y) < 0.049)).toBe(false);
  });

  it('水たまり1つで、散らかっている数に1つ入る（きれいでなくなる。休んでいる猫もくつろがない）', () => {
    const s = cleanRoom(3, LIVING);
    expect(messCount(s)).toBe(0);
    const s2 = withSpill(LIVING, s, 3.5, 3.5);
    expect(messCount(s2)).toBe(1);
    expect(isClean(s2)).toBe(false);
    expect(catRelaxes({ ...makeHome(LIVING, 3), state: s2 })).toBe(false);
    const s3 = withSpill(LIVING, s2, 2.2, 5.6, 2, 'mug2');
    expect(spillCount(s3)).toBe(2);
    expect(messCount(s3)).toBe(2);
  });

  it('こぼれるのは、こぼれる物（マグ・びん）が床に着いたときだけ。割合が 0 なら、乱数も使わない', () => {
    const s0 = cleanRoom(4, LIVING);
    const mug = LIVING.items.find((it) => it.shape === 'mug')!.id;
    const book = LIVING.items.find((it) => it.shape === 'book')!.id;
    const s = placeOnFloor(LIVING, placeOnFloor(LIVING, s0, mug, 3.5, 4, false), book, 2, 5.5, false);
    const rng = createSavableRng(5);
    expect(maybeSpill(LIVING, s, book, rng, always).spill).toBeNull();
    expect(maybeSpill(LIVING, s, mug, rng, { ...always, chance: 0 }).spill).toBeNull();
    expect(rng.state()).toBe(createSavableRng(5).state());
    const r = maybeSpill(LIVING, s, mug, rng, always);
    expect(r.spill).toBe(spillId(mug));
    expect(r.state.spills?.[spillId(mug)]?.liquid).toBe('water');
    // 同じマグの水たまりがまだあれば、こぼれない
    expect(maybeSpill(LIVING, r.state, mug, rng, always).spill).toBeNull();
    // キッチンの調味料のびんは、しょうゆ
    const bottle = KITCHEN.items.find((it) => it.shape === 'bottle')!.id;
    const k = placeOnFloor(KITCHEN, cleanRoom(4, KITCHEN), bottle, 3.5, 4.5, false);
    expect(maybeSpill(KITCHEN, k, bottle, createSavableRng(1), always).state.spills?.[spillId(bottle)]?.liquid).toBe('soy');
  });

  it('1部屋に max（2つ）まで', () => {
    const s0 = cleanRoom(4, STUDY);
    const mugs = STUDY.items.filter((it) => it.shape === 'mug').map((it) => it.id);
    let s = s0;
    const rng = createSavableRng(9);
    mugs.forEach((id, i) => {
      s = placeOnFloor(STUDY, s, id, 1.5 + i * 1.4, 5.5, false);
      s = maybeSpill(STUDY, s, id, rng, always).state;
    });
    expect(mugs.length).toBeGreaterThan(2);
    expect(spillCount(s)).toBe(2);
  });

  it('なぞった所が拭ける。はじめの 9割を拭いたら、残りも消える', () => {
    const s = withSpill(LIVING, cleanRoom(3, LIVING), 3.5, 3.5);
    const sp = s.spills?.[spillId('mug1')] as Spill;
    const cells = wetCells(sp);
    // 1点だけ（半径 4）拭く
    const p = cells[Math.floor(cells.length / 2)]!;
    const [X, Y] = project(p.x, p.y, 0);
    const a = wipe(s, X, Y, X, Y, 4, 0.9);
    expect(a.wiped).toBeGreaterThan(0);
    expect(a.done).toEqual([]);
    const left = wetCount(a.state.spills?.[spillId('mug1')] as Spill);
    expect(left).toBe(sp.n0 - a.wiped);
    // 拭いていない所の近くでは拭けない
    expect(wipe(a.state, X, Y, X, Y, 4, 0.9).wiped).toBe(0);
    // 水たまりの外でなぞっても何もしない（状態も変わらない）
    const far = wipe(s, -500, -500, -400, -500, 10, 0.9);
    expect(far.wiped).toBe(0);
    expect(far.state).toBe(s);
    // 端から順にマスを拭いていくと、残りが 1割以下になったところで消える
    let st = s;
    let wiped = 0;
    for (const q of cells) {
      const [qx, qy] = project(q.x, q.y, 0);
      const r = wipe(st, qx, qy, qx, qy, 0.5, 0.9);
      wiped += r.wiped;
      st = r.state;
      if (r.done.length > 0) {
        expect(r.done[0]?.id).toBe(spillId('mug1'));
        break;
      }
    }
    expect(st.spills).toBeUndefined();
    expect(isClean(st)).toBe(true);
    expect(wiped).toBe(Math.ceil(sp.n0 * 0.9 - 1e-9));
  });

  it('拭きはじめられるのは、濡れているマスの近く', () => {
    const s = withSpill(LIVING, cleanRoom(3, LIVING), 3.5, 3.5);
    const sp = s.spills?.[spillId('mug1')] as Spill;
    const p = wetCells(sp)[0]!;
    const [X, Y] = project(p.x, p.y, 0);
    expect(spillAt(s, X, Y, 2)).toBe(spillId('mug1'));
    expect(spillAt(s, X - 200, Y, 7)).toBeNull();
    expect(spillAt(cleanRoom(3, LIVING), X, Y, 7)).toBeNull();
  });

  it('猫が落としたマグ・びんからこぼれる（こぼれる部屋だけ）。落ちた物には、こぼれた水たまりの id がつく', () => {
    const got: Record<string, number> = {};
    for (const r of [LIVING, STUDY, KITCHEN, KIDS])
      for (let seed = 1; seed <= 30; seed++) {
        const { h, falls } = catVisit(r, seed, { ...base, spill: always });
        const spilled = falls.filter((f) => f.spill);
        for (const f of spilled) {
          expect(f.spill).toBe(spillId(f.id));
          expect(h.state.spills?.[f.spill as string]).toBeDefined();
        }
        expect(spillCount(h.state)).toBeLessThanOrEqual(2);
        got[r.id] = (got[r.id] ?? 0) + spilled.length;
      }
    expect(got.living).toBeGreaterThan(0);
    expect(got.study).toBeGreaterThan(0);
    expect(got.kitchen).toBeGreaterThan(0);
    expect(got.kids).toBe(0);
  });

  it('こぼれる割合が 0 なら、こぼれる設定がないときとまったく同じ（猫か鳥・乱数の続きも）', () => {
    for (let seed = 1; seed <= 3; seed++) {
      const a = makeHouse(ROOMS, seed);
      const b = makeHouse(ROOMS, seed);
      for (let t = 0; t <= 600_000; t += 250) {
        a.forEach((h) => tickHome(h, t, base, null));
        b.forEach((h) => tickHome(h, t, { ...base, spill: { ...CONFIG.spill, chance: 0 } }, null));
        if (t % 60_000 === 0) {
          a.forEach((h) => callNow(h, t, base, null));
          b.forEach((h) => callNow(h, t, { ...base, spill: { ...CONFIG.spill, chance: 0 } }, null));
        }
      }
      expect(b.map((h) => h.state)).toEqual(a.map((h) => h.state));
      expect(b.map((h) => h.visit)).toEqual(a.map((h) => h.visit));
      expect(b.map((h) => h.rng.state())).toEqual(a.map((h) => h.rng.state()));
      expect(b.map((h) => h.spillRng.state())).toEqual(a.map((h) => h.spillRng.state()));
    }
  });

  it('こぼれても、猫か鳥が来る順番は変わらない（こぼれる乱数は別）', () => {
    const a = makeHouse(ROOMS, 2);
    const b = makeHouse(ROOMS, 2);
    for (let t = 0; t <= 900_000; t += 250)
      for (let i = 0; i < a.length; i++) {
        tickHome(a[i]!, t, base, null);
        tickHome(b[i]!, t, { ...base, spill: always }, null);
        if (t % 45_000 === 0) {
          callNow(a[i]!, t, base, null);
          callNow(b[i]!, t, { ...base, spill: always }, null);
        }
      }
    // 来た回数と、猫か鳥かを決める乱数の続きは同じ（散らかっている数が違うと来ないこともあるので、来るのを決める乱数だけ比べる）
    expect(b.map((h) => h.birdVisits)).toEqual(a.map((h) => h.birdVisits));
    expect(b.some((h) => spillCount(h.state) > 0)).toBe(true);
  });

  it('水たまりは、散らかっていても来ない上限にも入る', () => {
    let s = cleanRoom(3, LIVING);
    const items = LIVING.items.filter((it) => it.shape === 'book').slice(0, maxMessOf(LIVING, base) - 1);
    items.forEach((it, i) => (s = placeOnFloor(LIVING, s, it.id, 2 + (i % 4) * 0.8, 3 + Math.floor(i / 4) * 0.8, false)));
    expect(messCount(s)).toBe(maxMessOf(LIVING, base) - 1);
    s = withSpill(LIVING, s, 2.2, 5.6);
    expect(messCount(s)).toBe(maxMessOf(LIVING, base));
  });

  it('保存して読み込んでも、水たまりとこぼれる乱数の続きは同じ。前の保存（水たまりも乱数の続きもない）も読める', () => {
    const homes = makeHouse(ROOMS, 6);
    const lv = homes[0]!;
    lv.state = withSpill(LIVING, lv.state, 3.4, 3.6);
    lv.spillRng();
    const data = JSON.parse(JSON.stringify(toSave(homes, lv, 6, 1000)));
    const r = fromSave(data, ROOMS, 5000);
    expect(r?.reset).toEqual([]);
    expect(r?.homes[0]?.state).toEqual(lv.state);
    expect(r?.homes.map((h) => h.spillRng.state())).toEqual(homes.map((h) => h.spillRng.state()));
    // 前の保存：乱数の続きがない → シードから
    for (const h of Object.values(data.homes) as { spill?: number }[]) delete h.spill;
    const old = fromSave(data, ROOMS, 5000);
    expect(old?.homes[0]?.spillRng.state()).toBe(createSavableRng(spillSeed(6)).state());
  });

  it('保存の中の水たまりがおかしければ、その部屋は作り直す', () => {
    const s = withSpill(LIVING, cleanRoom(3, LIVING), 3.5, 3.5);
    expect(checkState(LIVING, s)).toEqual([]);
    const sp = s.spills?.[spillId('mug1')] as Spill;
    const bad: unknown[] = [
      { ...sp, liquid: 'milk' },
      { ...sp, wet: sp.wet.slice(1) },
      { ...sp, wet: sp.wet.replace(/1/g, '0') },
      { ...sp, wet: sp.wet.replace('0', '2') },
      { ...sp, n0: 3 },
      { ...sp, x: -20 },
      { ...sp, c: 0 },
      'x',
    ];
    for (const b of bad) expect(checkState(LIVING, { ...s, spills: { [spillId('mug1')]: b } }).length, JSON.stringify(b).slice(0, 40)).toBeGreaterThan(0);
    expect(checkState(LIVING, { ...s, spills: { mug1: sp } }).length).toBeGreaterThan(0);
    expect(checkState(LIVING, { ...s, spills: [] }).length).toBeGreaterThan(0);
  });

  it('描く：濡れているマスの数だけ楕円を描いて、こぼれたばかりのときは広がる', () => {
    const s = withSpill(LIVING, cleanRoom(3, LIVING), 3.5, 3.5);
    const sp = s.spills?.[spillId('mug1')] as Spill;
    const ui: SceneUi = {
      now: 1000,
      drag: null,
      selected: null,
      cat: { x: LIVING.catRest.x, y: LIVING.catRest.y, z: 0, paw: false },
      bird: null,
      anims: new Map(),
      cleanAt: null,
      tosses: [],
      binBump: null,
      relax: false,
    };
    const svg = renderScene(LIVING, s, ui);
    const g = svg.match(/<g class="spill"[^>]*><path d="([^"]*)"/);
    expect(g).not.toBeNull();
    expect((g?.[1] ?? '').match(/M/g)?.length).toBe(sp.n0);
    // こぼれたばかり：広がりはじめる前は描かない、途中は小さく
    expect(renderScene(LIVING, s, { ...ui, spillGrow: new Map([[spillId('mug1'), 2000]]) })).not.toContain('class="spill"');
    expect(renderScene(LIVING, s, { ...ui, spillGrow: new Map([[spillId('mug1'), 900]]) })).toMatch(/class="spill"[^>]*scale\(/);
    // 拭き終わった所は光る
    expect(renderScene(LIVING, cleanRoom(3, LIVING), { ...ui, shines: [{ X: 0, Y: 100, start: 900 }] })).toContain('class="spark"');
  });
});
