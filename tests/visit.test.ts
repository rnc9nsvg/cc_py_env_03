import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ROOM } from '../src/data/room';
import { createRng } from '../src/lib/rng';
import { initialState, messCount, placeOnFloor } from '../src/state/room';
import { visitNow, visitTick, type Visit, type VisitConfig } from '../src/state/visit';
import type { RoomState } from '../src/types';
import { cleanRoom } from './helpers';

const cfg: VisitConfig = { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird };
const tick = (s: RoomState, v: Visit, now: number, seed = 1, c = cfg) => visitTick(ROOM, s, v, now, createRng(seed), c, null, 'bird1');

describe('猫か鳥が来るタイミング', () => {
  it('散らかっていても、決めた時間がたったら来る', () => {
    // 床に1冊だけ出ている部屋
    const s = placeOnFloor(ROOM, cleanRoom(), 'b01', 5, 5);
    expect(messCount(s)).toBe(1);
    const a = tick(s, { mode: 'rest' }, 1000);
    expect(a.visit.mode).toBe('rest');
    const at = (a.visit as { at: number }).at;
    expect(at).toBeGreaterThanOrEqual(1000 + cfg.messySec[0] * 1000);
    expect(at).toBeLessThanOrEqual(1000 + cfg.messySec[1] * 1000);
    expect(tick(s, a.visit, at - 1).visit).toBe(a.visit);
    const b = tick(s, a.visit, at);
    expect(['cat', 'bird']).toContain(b.visit.mode);
    expect(b.started).toBe(b.visit);
  });

  it('床の物とゴミが上限以上なら、時間がたっても来ないで、もう一度待つ', () => {
    const s = initialState(ROOM, 1);
    expect(messCount(s)).toBeGreaterThanOrEqual(cfg.maxMess);
    const rng = createRng(1);
    let v: Visit = { mode: 'rest' };
    const ats: number[] = [];
    for (let t = 0; t < 600_000; t += 1000) {
      const r = visitTick(ROOM, s, v, t, rng, cfg, null, 'b');
      expect(r.started).toBeUndefined();
      v = r.visit;
      expect(v.mode).toBe('rest');
      const at = (v as { at?: number }).at;
      if (at !== undefined && ats[ats.length - 1] !== at) ats.push(at);
    }
    // 待ち直すたびに、次の時刻が決まり直す
    expect(ats.length).toBeGreaterThan(3);
  });

  it('上限ちょうど手前なら来る', () => {
    let s = cleanRoom();
    const ids = s.levels.flat().slice(0, cfg.maxMess - 1);
    ids.forEach((id, i) => {
      s = placeOnFloor(ROOM, s, id, 3 + (i % 4), 3 + Math.floor(i / 4));
    });
    expect(messCount(s)).toBe(cfg.maxMess - 1);
    const b = tick(s, { mode: 'rest', at: 0 }, 0);
    expect(b.started).toBeDefined();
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

  it('「散らかす」ボタン：散らかっていても、上限以上でも、すぐ来る。来ている間は何もしない', () => {
    const messy = initialState(ROOM, 1);
    expect(messCount(messy)).toBeGreaterThanOrEqual(cfg.maxMess);
    for (const s of [cleanRoom(), messy]) {
      for (const v of [{ mode: 'rest' }, { mode: 'rest', at: 99_999 }, { mode: 'wait', at: 99_999 }] as Visit[]) {
        const r = visitNow(ROOM, s, v, 500, createRng(1), cfg, null, 'b1');
        expect(['cat', 'bird']).toContain(r.visit.mode);
        expect(r.started).toBe(r.visit);
        expect((r.visit as { plan: { start: number } }).plan.start).toBe(500);
        const again = visitNow(ROOM, s, r.visit, 600, createRng(2), cfg, null, 'b2');
        expect(again.visit).toBe(r.visit);
        expect(again.started).toBeUndefined();
      }
    }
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
