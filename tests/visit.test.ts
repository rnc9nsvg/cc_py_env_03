import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ROOM } from '../src/data/room';
import { createRng } from '../src/lib/rng';
import { initialState } from '../src/state/room';
import { visitTick, type Visit, type VisitConfig } from '../src/state/visit';
import type { RoomState } from '../src/types';
import { cleanRoom } from './helpers';

const cfg: VisitConfig = { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird };
const tick = (s: RoomState, v: Visit, now: number, seed = 1, c = cfg) => visitTick(ROOM, s, v, now, createRng(seed), c, null, 'bird1');

describe('猫か鳥が来るタイミング', () => {
  it('散らかっている間は来ない', () => {
    const s = initialState(ROOM, 1);
    const rng = createRng(1);
    let v: Visit = { mode: 'rest' };
    for (let t = 0; t < 600_000; t += 10_000) v = visitTick(ROOM, s, v, t, rng, cfg, null, 'b').visit;
    expect(v.mode).toBe('rest');
  });

  it('きれいになると待ち始め、決めた時間がたったら猫か鳥が来る', () => {
    const s = cleanRoom();
    const a = tick(s, { mode: 'rest' }, 1000);
    expect(a.visit.mode).toBe('wait');
    const at = (a.visit as { at: number }).at;
    expect(at).toBeGreaterThanOrEqual(1000 + cfg.waitSec[0] * 1000);
    expect(at).toBeLessThanOrEqual(1000 + cfg.waitSec[1] * 1000);
    expect(tick(s, a.visit, at - 1).started).toBeUndefined();
    const b = tick(s, a.visit, at);
    expect(['cat', 'bird']).toContain(b.visit.mode);
    expect(b.started).toBe(b.visit);
  });

  it('待っている間に散らかったら、待つのをやめる', () => {
    const s = cleanRoom();
    const a = tick(s, { mode: 'rest' }, 0);
    expect(tick(initialState(ROOM, 1), a.visit, 1).visit.mode).toBe('rest');
  });

  it('猫も鳥も来る（だいたい半々）', () => {
    const s = cleanRoom();
    let cat = 0;
    let bird = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const m = tick(s, { mode: 'wait', at: 0 }, 0, seed).visit.mode;
      if (m === 'cat') cat++;
      if (m === 'bird') bird++;
    }
    expect(cat + bird).toBe(200);
    expect(cat).toBeGreaterThan(60);
    expect(bird).toBeGreaterThan(60);
  });

  it('?who= で決めたほうが来る。猫が落とせる物がなければ鳥が来る', () => {
    const s = cleanRoom();
    for (let seed = 1; seed <= 20; seed++) {
      expect(tick(s, { mode: 'wait', at: 0 }, 0, seed, { ...cfg, who: 'bird' }).visit.mode).toBe('bird');
      expect(tick(s, { mode: 'wait', at: 0 }, 0, seed, { ...cfg, who: 'cat' }).visit.mode).toBe('cat');
    }
    const bare: RoomState = { levels: [[], [], []], spots: {}, floor: {}, trash: {} };
    expect(tick(bare, { mode: 'wait', at: 0 }, 0, 1, { ...cfg, who: 'cat' }).visit.mode).toBe('bird');
  });

  it('散らかし終わったら休む', () => {
    const s = cleanRoom();
    for (const who of ['cat', 'bird'] as const) {
      const v = tick(s, { mode: 'wait', at: 0 }, 0, 1, { ...cfg, who }).visit;
      const end = (v as { plan: { end: number } }).plan.end;
      expect(tick(s, v, end - 1).visit.mode).toBe(who);
      expect(tick(s, v, end).visit.mode).toBe('rest');
    }
  });
});
