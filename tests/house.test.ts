import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { LIVING, ROOMS } from '../src/data/room';
import { callNow, makeHome, makeHouse, roomSeed, runSteps, tickHome, type Home } from '../src/state/house';
import { initialState, locate, messCount } from '../src/state/room';
import { maxMessOf, type VisitConfig } from '../src/state/visit';
import { cleanRoom } from './helpers';

const cfg: VisitConfig = { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird, wind: CONFIG.wind };

/** 家の時間を、ms ごとに end まで進める（どの部屋も見ていない扱い） */
function run(homes: Home[], from: number, end: number, step = 50): void {
  for (let t = from; t <= end; t += step) for (const h of homes) tickHome(h, t, cfg, null);
}

describe('家（部屋ごとの状態と、猫か鳥）', () => {
  it('最初の部屋はシードそのまま（部屋が1つだったときと同じ散らかり方）。ほかの部屋はシードをずらす', () => {
    expect(roomSeed(42, 0)).toBe(42);
    const seeds = [0, 1, 2].map((i) => roomSeed(42, i));
    expect(new Set(seeds).size).toBe(3);
    expect(roomSeed(42, 1)).toBe(roomSeed(42, 1));
    const homes = makeHouse(ROOMS, 42);
    expect(homes[0]!.state).toEqual(initialState(LIVING, 42));
    expect(homes.map((h) => h.room.id)).toEqual(['living', 'kids', 'study', 'kitchen', 'bedroom', 'garden']);
  });

  it('同じシードなら、時間を進めたあとも同じ', () => {
    const a = makeHouse(ROOMS, 7);
    const b = makeHouse(ROOMS, 7);
    run(a, 0, 300_000, 100);
    run(b, 0, 300_000, 100);
    expect(a.map((h) => h.state)).toEqual(b.map((h) => h.state));
  });

  it('見ていない部屋も、きれいなら少したつと猫か鳥が来て散らかる', () => {
    const homes = ROOMS.map((r) => ({ ...makeHome(r, 5), state: cleanRoom(5, r) }));
    run(homes, 0, (cfg.waitSec[1] + 15) * 1000);
    for (const h of homes) expect(messCount(h.state), h.room.id).toBeGreaterThan(0);
  });

  it('放っておいても、床の物とゴミが上限をこえてどんどん増えることはない（上限以上なら来ない）', () => {
    // 1回で増えるのは、猫なら家具の数×落とす数まで、鳥なら置く数まで、風なら落ち葉の数まで。上限は部屋ごと（庭は 22、ほかは 12）
    const most = Math.max(CONFIG.cat.stops[1] * CONFIG.cat.items[1], CONFIG.bird.trash[1], CONFIG.wind.leaves[1]);
    for (const seed of [1, 2, 3]) {
      const homes = ROOMS.slice(1).map((r) => makeHome(r, roomSeed(seed, r.seedNo)));
      let visits = 0;
      for (let t = 0; t <= 30 * 60_000; t += 100) {
        for (const h of homes) {
          const was = h.visit.mode;
          tickHome(h, t, cfg, null);
          if (was !== h.visit.mode && (h.visit.mode === 'cat' || h.visit.mode === 'bird' || h.visit.mode === 'wind')) visits++;
          expect(messCount(h.state), h.room.id).toBeLessThan(maxMessOf(h.room, cfg) + most);
        }
      }
      expect(visits).toBeGreaterThan(0);
    }
  });

  it('猫が落とす手順は、時刻が来た分だけ1回ずつ当てはめる。つまんでいる物と、もうそこに無い物は落とさない', () => {
    const h = { ...makeHome(LIVING, 3), state: cleanRoom(3) };
    expect(callNow(h, 1000, { ...cfg, who: 'cat' }, null)).toBe(true);
    if (h.visit.mode !== 'cat') throw new Error('猫が来ていない');
    const steps = h.visit.plan.steps;
    const [first, second] = steps;
    expect(runSteps(h, (first?.at ?? 0) - 1, null)).toEqual([]);
    // 2個目はつまんでいることにする
    const falls = runSteps(h, second!.at, second!.id);
    expect(falls.map((f) => f.id)).toEqual([first!.id]);
    expect(locate(h.state, first!.id).at).toBe('floor');
    expect(locate(h.state, second!.id).at).not.toBe('floor');
    // 同じ時刻でもう一度呼んでも、もう落とさない
    expect(runSteps(h, second!.at, null)).toEqual([]);
  });

  it('しばらく時間が飛んで、来るのが終わる時刻を過ぎていても、落とす分は落としてから終わる', () => {
    const h = { ...makeHome(LIVING, 3), state: cleanRoom(3) };
    callNow(h, 1000, { ...cfg, who: 'bird' }, null);
    if (h.visit.mode !== 'bird') throw new Error('鳥が来ていない');
    const n = h.visit.plan.steps.length;
    const r = tickHome(h, h.visit.plan.end + 60_000, cfg, null);
    expect(r.falls).toHaveLength(n);
    expect(messCount(h.state)).toBe(n);
    expect(h.visit.mode).toBe('rest');
    expect(h.done.size).toBe(0);
  });

  it('「散らかす」ボタンは、その部屋にだけ来る。来ている間は何もしない', () => {
    const homes = makeHouse(ROOMS, 9);
    expect(callNow(homes[1]!, 0, cfg, null)).toBe(true);
    expect(['cat', 'bird']).toContain(homes[1]!.visit.mode);
    expect(homes[0]!.visit.mode).toBe('rest');
    expect(homes[2]!.visit.mode).toBe('rest');
    expect(callNow(homes[1]!, 10, cfg, null)).toBe(false);
  });

  it('鳥が置くゴミの id は、来るたびに変わる', () => {
    const h = { ...makeHome(LIVING, 3), state: cleanRoom(3) };
    const ids = new Set<string>();
    let t = 0;
    for (let k = 0; k < 3; k++) {
      callNow(h, t, { ...cfg, who: 'bird' }, null);
      if (h.visit.mode !== 'bird') throw new Error('鳥が来ていない');
      t = h.visit.plan.end + 10;
      for (const f of tickHome(h, t, cfg, null).falls) {
        expect(ids.has(f.id)).toBe(false);
        ids.add(f.id);
      }
    }
    expect(h.birdVisits).toBe(3);
  });
});
