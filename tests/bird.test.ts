import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ROOM } from '../src/data/room';
import { createRng } from '../src/lib/rng';
import { birdPose, planBird, windowPoint } from '../src/state/bird';
import { addTrash, clampToFloor, hiddenOnFloor, initialState, isClean, locate, throwAway } from '../src/state/room';
import { cleanRoom } from './helpers';

const cfg = CONFIG.bird;

describe('鳥が置いていくゴミ', () => {
  it('小枝か葉っぱを2〜3個。id は来るたびに変えられる', () => {
    const s = cleanRoom();
    for (let seed = 1; seed <= 60; seed++) {
      const plan = planBird(ROOM, s, 0, createRng(seed), cfg, `bird${seed}`);
      expect(plan.steps.length).toBeGreaterThanOrEqual(cfg.trash[0]);
      expect(plan.steps.length).toBeLessThanOrEqual(cfg.trash[1]);
      plan.steps.forEach((st, i) => {
        expect(st.trash.id).toBe(`bird${seed}-${i + 1}`);
        expect(['twig', 'leaf']).toContain(st.trash.kind);
      });
    }
  });

  it('ゴミは、そのまま床に置ける場所に、ほかの物や猫の休む場所から少し離して置く', () => {
    const s = initialState(ROOM, 4);
    for (let seed = 1; seed <= 60; seed++) {
      const plan = planBird(ROOM, s, 0, createRng(seed), cfg, 'b');
      for (const st of plan.steps) {
        const q = clampToFloor(ROOM, st.to.x, st.to.y, st.trash.r);
        expect(q.x).toBeCloseTo(st.to.x, 6);
        expect(q.y).toBeCloseTo(st.to.y, 6);
      }
    }
  });

  it('ゴミは、休んでいる猫やゴミ箱の後ろ（見えなくなる所）には置かない', () => {
    for (const s of [cleanRoom(), initialState(ROOM, 4), initialState(ROOM, 11)]) {
      for (let seed = 1; seed <= 200; seed++) {
        const plan = planBird(ROOM, s, 0, createRng(seed), cfg, 'b');
        for (const st of plan.steps) expect(hiddenOnFloor(ROOM, st.to.x, st.to.y, st.trash.r), `${seed}`).toBe(false);
      }
    }
  });

  it('置いたゴミは床に増え、ゴミ箱に捨てると消える', () => {
    let s = cleanRoom();
    const plan = planBird(ROOM, s, 0, createRng(1), cfg, 'bird1');
    for (const st of plan.steps) s = addTrash(ROOM, s, st.trash, st.to.x, st.to.y, st.to.turn);
    expect(isClean(s)).toBe(false);
    expect(Object.keys(s.trash)).toHaveLength(plan.steps.length);
    for (const st of plan.steps) s = throwAway(ROOM, s, st.trash.id);
    expect(isClean(s)).toBe(true);
    expect(locate(s, plan.steps[0]!.trash.id)).toEqual({ at: 'gone' });
  });

  it('同じ乱数なら同じ計画になる', () => {
    const s = cleanRoom();
    expect(planBird(ROOM, s, 0, createRng(9), cfg, 'x')).toEqual(planBird(ROOM, s, 0, createRng(9), cfg, 'x'));
  });
});

describe('鳥のいる場所', () => {
  it('窓から入ってきて、ゴミを置く場所の上で止まって落とし、窓から出ていく', () => {
    const s = cleanRoom();
    const plan = planBird(ROOM, s, 1000, createRng(2), cfg, 'b');
    const win = windowPoint(ROOM);
    const start = birdPose(plan, 1000);
    expect(start.x).toBeCloseTo(win.x, 6);
    expect(start.y).toBeCloseTo(win.y, 6);
    expect(start.alpha).toBe(0);
    for (const st of plan.steps) {
      const p = birdPose(plan, st.at);
      expect(p.x).toBeCloseTo(st.to.x, 6);
      expect(p.y).toBeCloseTo(st.to.y, 6);
      expect(p.peep).toBe(true);
    }
    const end = birdPose(plan, plan.end);
    expect(end.x).toBeCloseTo(win.x, 6);
    expect(end.y).toBeCloseTo(win.y, 6);
    for (let i = 1; i < plan.legs.length; i++) expect(plan.legs[i]!.start).toBeGreaterThanOrEqual(plan.legs[i - 1]!.end);
    expect(plan.end).toBeGreaterThan(plan.steps[plan.steps.length - 1]!.at);
  });
});
