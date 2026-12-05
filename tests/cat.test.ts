import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ROOM } from '../src/data/room';
import { createRng } from '../src/lib/rng';
import { catPose, catTick, planMess, type CatState } from '../src/state/cat';
import { canPlace, clampToFloor, initialState, insertBook, isClean, locate, throwAway } from '../src/state/room';
import type { RoomState } from '../src/types';

const cfg = CONFIG.cat;

function cleanRoom(seed = 3): RoomState {
  let s = initialState(ROOM, seed);
  for (const id of Object.keys(s.floor)) {
    if (s.trash[id]) s = throwAway(s, id);
    else s = insertBook(s, id, ROOM.shelf.levels.findIndex((_, i) => canPlace(ROOM, s, id, i).ok), 0);
  }
  expect(isClean(s)).toBe(true);
  return s;
}

describe('猫が来るタイミング', () => {
  it('散らかっている間は来ない', () => {
    const s = initialState(ROOM, 1);
    const rng = createRng(1);
    let cat: CatState = { mode: 'rest' };
    for (let t = 0; t < 600_000; t += 10_000) cat = catTick(ROOM, s, cat, t, rng, cfg).cat;
    expect(cat.mode).toBe('rest');
  });

  it('きれいになると待ち始め、決めた時間がたったら散らかしに来る', () => {
    const s = cleanRoom();
    const rng = createRng(2);
    const a = catTick(ROOM, s, { mode: 'rest' }, 1000, rng, cfg);
    expect(a.cat.mode).toBe('wait');
    const at = (a.cat as { at: number }).at;
    expect(at).toBeGreaterThanOrEqual(1000 + cfg.waitSec[0] * 1000);
    expect(at).toBeLessThanOrEqual(1000 + cfg.waitSec[1] * 1000);
    expect(catTick(ROOM, s, a.cat, at - 1, rng, cfg).started).toBeUndefined();
    const b = catTick(ROOM, s, a.cat, at, rng, cfg);
    expect(b.cat.mode).toBe('mess');
    expect(b.started).toBeDefined();
  });

  it('待っている間に散らかったら、待つのをやめる', () => {
    const s = cleanRoom();
    const messy = initialState(ROOM, 1);
    const a = catTick(ROOM, s, { mode: 'rest' }, 0, createRng(1), cfg);
    expect(catTick(ROOM, messy, a.cat, 1, createRng(1), cfg).cat.mode).toBe('rest');
  });

  it('散らかし終わったら休む', () => {
    const s = cleanRoom();
    const plan = planMess(ROOM, s, 0, createRng(4), cfg)!;
    expect(catTick(ROOM, s, { mode: 'mess', plan }, plan.end - 1, createRng(1), cfg).cat.mode).toBe('mess');
    expect(catTick(ROOM, s, { mode: 'mess', plan }, plan.end, createRng(1), cfg).cat.mode).toBe('rest');
  });
});

describe('何を落とすか', () => {
  it('同じ段の本を1〜3冊、順番に、本棚の前の床に落とす', () => {
    const s = cleanRoom();
    for (let seed = 1; seed <= 50; seed++) {
      const plan = planMess(ROOM, s, 1000, createRng(seed), cfg)!;
      expect(plan.steps.length).toBeGreaterThanOrEqual(cfg.books[0]);
      expect(plan.steps.length).toBeLessThanOrEqual(cfg.books[1]);
      const levels = new Set(plan.steps.map((st) => st.level));
      expect(levels.size).toBe(1);
      const ids = plan.steps.map((st) => st.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (let i = 0; i < plan.steps.length; i++) {
        const st = plan.steps[i]!;
        const l = locate(s, st.id);
        expect(l.at === 'shelf' && l.level === st.level).toBe(true);
        if (i > 0) expect(st.at).toBeGreaterThan(plan.steps[i - 1]!.at);
        // 落ちる先は、そのまま床に置ける場所
        const q = clampToFloor(ROOM, st.to.x, st.to.y, 0.3);
        expect(q.x).toBeCloseTo(st.to.x, 6);
        expect(st.to.x).toBeGreaterThan(ROOM.shelf.depth);
      }
      expect(plan.start).toBe(1000);
      expect(plan.leaveAt).toBeGreaterThan(plan.steps[plan.steps.length - 1]!.at);
      expect(plan.end).toBeGreaterThan(plan.leaveAt);
    }
  });

  it('つまんでいる本は落とさない', () => {
    let s: RoomState = { levels: [[], ['n01'], []], floor: {}, trash: {} };
    expect(planMess(ROOM, s, 0, createRng(1), cfg, 'n01')).toBeNull();
    s = { levels: [[], ['n01', 'n02'], []], floor: {}, trash: {} };
    for (let seed = 1; seed <= 20; seed++) {
      const plan = planMess(ROOM, s, 0, createRng(seed), cfg, 'n01')!;
      expect(plan.steps.map((st) => st.id)).toEqual(['n02']);
    }
  });

  it('同じ乱数なら同じ計画になる', () => {
    const s = cleanRoom();
    expect(planMess(ROOM, s, 0, createRng(9), cfg)).toEqual(planMess(ROOM, s, 0, createRng(9), cfg));
  });
});

describe('猫のいる場所', () => {
  it('休んでいるときは休む場所、散らかすときは本棚の上に乗って、また戻る', () => {
    const s = cleanRoom();
    const plan = planMess(ROOM, s, 0, createRng(5), cfg)!;
    const cat: CatState = { mode: 'mess', plan };
    expect(catPose(ROOM, { mode: 'rest' }, 0, cfg)).toMatchObject({ x: ROOM.catRest.x, y: ROOM.catRest.y, z: 0 });
    const onShelf = catPose(ROOM, cat, cfg.jumpMs + 10, cfg);
    expect(onShelf.z).toBeCloseTo(ROOM.shelf.height, 6);
    expect(catPose(ROOM, cat, plan.steps[0]!.at + 10, cfg).paw).toBe(true);
    const back = catPose(ROOM, cat, plan.end, cfg);
    expect(back.x).toBeCloseTo(ROOM.catRest.x, 6);
    expect(back.z).toBeCloseTo(0, 6);
  });
});
