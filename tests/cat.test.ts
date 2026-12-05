import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ROOM, spotOf } from '../src/data/room';
import { createRng } from '../src/lib/rng';
import { catPose, planMess, type Furniture } from '../src/state/cat';
import { clampToFloor, floorRadius, locate } from '../src/state/room';
import type { RoomState } from '../src/types';
import { cleanRoom } from './helpers';

const cfg = CONFIG.cat;

const FURNITURE_OF_KIND = { toy: 'toyShelf', mug: 'mugShelf', cushion: 'sofa' } as const;

describe('何を落とすか', () => {
  it('家具を1つ選んで、そこにある物を1〜3個、順番に、その家具の前の床に落とす', () => {
    const s = cleanRoom();
    for (let seed = 1; seed <= 80; seed++) {
      const plan = planMess(ROOM, s, 1000, createRng(seed), cfg)!;
      expect(plan.steps.length).toBeGreaterThanOrEqual(cfg.items[0]);
      expect(plan.steps.length).toBeLessThanOrEqual(cfg.items[1]);
      const ids = plan.steps.map((st) => st.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (let i = 0; i < plan.steps.length; i++) {
        const st = plan.steps[i]!;
        const l = locate(s, st.id);
        // 落とす前の場所が合っていて、その家具の物
        if (st.from.at === 'shelf') {
          expect(plan.furniture).toBe('bookshelf');
          expect(l).toMatchObject({ at: 'shelf', level: st.from.level });
          expect(st.from.level).toBe((plan.steps[0]!.from as { level: number }).level);
        } else {
          expect(l).toEqual({ at: 'spot', spot: st.from.spot });
          expect(FURNITURE_OF_KIND[spotOf(ROOM, st.from.spot)!.kind]).toBe(plan.furniture);
        }
        if (i > 0) expect(st.at).toBeGreaterThan(plan.steps[i - 1]!.at);
        // 落ちる先は、そのまま床に置ける場所で、家具の前
        const q = clampToFloor(ROOM, st.to.x, st.to.y, floorRadius(ROOM, s, st.id));
        expect(q.x).toBeCloseTo(st.to.x, 6);
        expect(q.y).toBeCloseTo(st.to.y, 6);
        if (plan.furniture === 'bookshelf') expect(st.to.x).toBeGreaterThan(ROOM.bookshelf.depth);
        if (plan.furniture === 'sofa') expect(st.to.x).toBeGreaterThan(ROOM.sofa.depth);
        if (plan.furniture === 'toyShelf') expect(st.to.y).toBeGreaterThan(ROOM.toyShelf.depth);
        if (plan.furniture === 'mugShelf') expect(st.to.y).toBeGreaterThan(ROOM.mugShelf.depth);
      }
      expect(plan.start).toBe(1000);
      expect(plan.leaveAt).toBeGreaterThan(plan.steps[plan.steps.length - 1]!.at);
      expect(plan.end).toBeGreaterThan(plan.leaveAt);
    }
  });

  it('本棚・おもちゃ棚・マグの棚・ソファのどれも選ばれることがある', () => {
    const s = cleanRoom();
    const seen = new Set<Furniture>();
    for (let seed = 1; seed <= 200; seed++) seen.add(planMess(ROOM, s, 0, createRng(seed), cfg)!.furniture);
    expect([...seen].sort()).toEqual(['bookshelf', 'mugShelf', 'sofa', 'toyShelf']);
  });

  it('つまんでいる物は落とさない。何もしまっていなければ落とさない', () => {
    const [b1, b2] = ['b01', 'b02'];
    let s: RoomState = { levels: [[], [b1], []], spots: {}, floor: {}, trash: {} };
    expect(planMess(ROOM, s, 0, createRng(1), cfg, b1)).toBeNull();
    expect(planMess(ROOM, { levels: [[], [], []], spots: {}, floor: {}, trash: {} }, 0, createRng(1), cfg)).toBeNull();
    s = { levels: [[], [b1, b2], []], spots: {}, floor: {}, trash: {} };
    for (let seed = 1; seed <= 20; seed++) {
      const plan = planMess(ROOM, s, 0, createRng(seed), cfg, b1)!;
      expect(plan.steps.map((st) => st.id)).toEqual([b2]);
    }
  });

  it('同じ乱数なら同じ計画になる', () => {
    const s = cleanRoom();
    expect(planMess(ROOM, s, 0, createRng(9), cfg)).toEqual(planMess(ROOM, s, 0, createRng(9), cfg));
  });
});

describe('猫のいる場所', () => {
  it('休んでいるときは休む場所、散らかすときは家具の上に乗って、また戻る', () => {
    const s = cleanRoom();
    expect(catPose(ROOM, null, 0, cfg)).toMatchObject({ x: ROOM.catRest.x, y: ROOM.catRest.y, z: 0 });
    const tops: Record<Furniture, number> = {
      bookshelf: ROOM.bookshelf.height,
      toyShelf: ROOM.toyShelf.height,
      mugShelf: ROOM.mugShelf.z + ROOM.mugShelf.board * 2 + ROOM.mugShelf.gap,
      sofa: ROOM.sofa.backH,
    };
    for (let seed = 1; seed <= 40; seed++) {
      const plan = planMess(ROOM, s, 0, createRng(seed), cfg)!;
      const on = catPose(ROOM, plan, cfg.jumpMs + 10, cfg);
      expect(on.z).toBeCloseTo(tops[plan.furniture], 6);
      expect(catPose(ROOM, plan, plan.steps[0]!.at + 10, cfg).paw).toBe(true);
      const back = catPose(ROOM, plan, plan.end, cfg);
      expect(back.x).toBeCloseTo(ROOM.catRest.x, 6);
      expect(back.z).toBeCloseTo(0, 6);
    }
  });
});
