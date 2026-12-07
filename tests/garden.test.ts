import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { checkRoom, footprints, kindName, LIVING, ROOMS, spotsOf } from '../src/data/room';
import { project } from '../src/iso/project';
import { createRng } from '../src/lib/rng';
import { planBird, windowPoint } from '../src/state/bird';
import { planMess } from '../src/state/cat';
import { callNow, makeHome, tickHome } from '../src/state/house';
import { canPlace, clampToFloor, floorRadius, hiddenOnFloor, initialState, liftOut, messCount, placeOnFloor, putInSpot } from '../src/state/room';
import { visitTick, type Visit, type VisitConfig } from '../src/state/visit';
import { leafInAir, planWind, windStrength } from '../src/state/wind';
import type { RoomDef, RoomState } from '../src/types';
import { roomViewBox } from '../src/view/layout';
import { targetAt } from '../src/view/targets';
import { cleanRoom } from './helpers';

const GARDEN = ROOMS.find((r) => r.id === 'garden') as RoomDef & Required<Pick<RoomDef, 'brickStand' | 'plantStand' | 'outdoor'>>;
const cfg: VisitConfig = { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird, wind: CONFIG.wind };
const ofShape = (shape: string) => GARDEN.items.filter((it) => it.shape === shape);
const spotsOfKind = (kind: string) => spotsOf(GARDEN).filter((sp) => sp.kind === kind);
const startOf = (r: RoomDef) => {
  const { _comment, ...start } = r.start as typeof r.start & { _comment?: string };
  return start;
};

describe('庭の中身', () => {
  it('6つめの部屋（いちばん右の部屋ボタン）。問題なく読み込めて、本棚・おもちゃ棚・マグの棚・ソファ・窓辺・服の棚はない', () => {
    expect(ROOMS[5]).toBe(GARDEN);
    expect(GARDEN.name).toBe('庭');
    expect(checkRoom(GARDEN)).toEqual([]);
    for (const f of ['bookshelf', 'toyShelf', 'mugShelf', 'sofa', 'windowsill', 'clothShelf'] as const) expect(GARDEN[f]).toBeUndefined();
    expect(GARDEN.bin.bag).toBe(true);
    expect(GARDEN.size).toEqual({ w: 7, d: 7, h: 4.2 });
    expect(GARDEN.maxMess).toBe(22);
  });

  it('鉢は大3・中4・小5。大はレンガの台（3か所）、中はひな壇の前の段（4か所）、小はひな壇の奥の段（5か所）', () => {
    expect(ofShape('bigPot')).toHaveLength(3);
    expect(ofShape('plant')).toHaveLength(4);
    expect(ofShape('smallPot')).toHaveLength(5);
    expect(GARDEN.items).toHaveLength(12);
    expect(spotsOfKind('bigPot').map((sp) => [sp.id, sp.furniture])).toEqual([1, 2, 3].map((i) => [`brick${i}`, 'brickStand']));
    expect(spotsOfKind('plant').map((sp) => [sp.id, sp.furniture])).toEqual([1, 2, 3, 4].map((i) => [`stand${i}`, 'plantStand']));
    expect(spotsOfKind('smallPot').map((sp) => [sp.id, sp.furniture])).toEqual([1, 2, 3, 4, 5].map((i) => [`standTop${i}`, 'plantStand']));
    // 大きさは、大 > 中 > 小
    const [L, M, S] = [GARDEN.shapes.bigPot, GARDEN.shapes.plant, GARDEN.shapes.smallPot];
    expect(L.w).toBeGreaterThan(M.w);
    expect(M.w).toBeGreaterThan(S.w);
    expect(L.h).toBeGreaterThan(M.h);
    expect(M.h).toBeGreaterThan(S.h);
  });

  it('鉢は、大きさに合う置き場にだけ入る', () => {
    const s: RoomState = { levels: [], spots: {}, floor: {}, trash: {} };
    for (const it of GARDEN.items) {
      const kind = GARDEN.shapes[it.shape].kind;
      for (const sp of spotsOf(GARDEN)) expect(canPlace(GARDEN, s, it.id, { at: 'spot', spot: sp.id }).ok, `${it.id} → ${sp.id}`).toBe(sp.kind === kind);
    }
  });

  it('合わない大きさの置き場の真ん中で離すと、入らずに「ここは中くらいの鉢の場所」などと出る（理由は種類ちがい）', () => {
    let s: RoomState = { levels: [], spots: {}, floor: {}, trash: {} };
    s = placeOnFloor(GARDEN, s, 'potS1', 4, 5);
    s = placeOnFloor(GARDEN, s, 'potL1', 6, 4);
    const low = spotsOfKind('plant')[1]!;
    const [X, Y] = project(low.x, low.y, low.z + 0.3);
    expect(targetAt(GARDEN, liftOut(GARDEN, s, 'potS1'), 'potS1', X, Y, 10)).toMatchObject({ kind: 'spot', spot: low.id, ok: false, why: 'kind' });
    expect(kindName(GARDEN, low.kind)).toBe('中くらいの鉢');
    expect(kindName(LIVING, 'plant')).toBe('植木鉢');
    expect(kindName(GARDEN, 'bigPot')).toBe('大きい鉢');
    expect(kindName(GARDEN, 'smallPot')).toBe('小さい鉢');
    // 合う大きさなら入る
    const top = spotsOfKind('smallPot')[2]!;
    const [X2, Y2] = project(top.x, top.y, top.z + 0.2);
    expect(targetAt(GARDEN, liftOut(GARDEN, s, 'potS1'), 'potS1', X2, Y2, 10)).toMatchObject({ kind: 'spot', spot: top.id, ok: true });
    const brick = spotsOfKind('bigPot')[0]!;
    const [X3, Y3] = project(brick.x, brick.y, brick.z + 0.5);
    expect(targetAt(GARDEN, liftOut(GARDEN, s, 'potL1'), 'potL1', X3, Y3, 10)).toMatchObject({ kind: 'spot', spot: brick.id, ok: true });
  });

  it('開いたときは、落ち葉15枚と鉢5個（大1・中2・小2）が床に出ている。ゴミは落ち葉だけで、山にしない', () => {
    expect(startOf(GARDEN)).toEqual({ bigPot: 1, plant: 2, smallPot: 2, trash: 15 });
    for (let seed = 1; seed <= 50; seed++) {
      const s = initialState(GARDEN, seed);
      expect(messCount(s)).toBe(20);
      const trash = Object.values(s.trash);
      expect(trash).toHaveLength(15);
      for (const t of trash) expect(t.kind).toBe('fallen');
      const out = Object.keys(s.floor).filter((id) => !s.trash[id]);
      expect(out.filter((id) => id.startsWith('potL'))).toHaveLength(1);
      expect(out.filter((id) => id.startsWith('potM'))).toHaveLength(2);
      expect(out.filter((id) => id.startsWith('potS'))).toHaveLength(2);
      for (const [id, p] of Object.entries(s.floor)) {
        const r = floorRadius(GARDEN, s, id);
        const q = clampToFloor(GARDEN, p.x, p.y, r);
        // 台・袋・木にめり込まない。猫・袋・台の後ろに隠れない
        expect(Math.hypot(q.x - p.x, q.y - p.y), `${seed} ${id}`).toBeLessThan(1e-6);
        if (p.z === 0) expect(hiddenOnFloor(GARDEN, p.x, p.y, r), `${seed} ${id}`).toBe(false);
      }
    }
  });

  it('木は奥の角（物を置かない所）に立っていて、枝葉のてっぺんまで画面に入る', () => {
    const t = GARDEN.outdoor.tree;
    const corner = footprints(GARDEN).find((f) => f.x0 === 0 && f.y0 === 0)!;
    expect(t.x + t.r).toBeLessThanOrEqual(corner.x1);
    expect(t.y + t.r).toBeLessThanOrEqual(corner.y1);
    const vb = roomViewBox(GARDEN);
    const [, top] = project(t.x, t.y, t.trunkH + t.crown * 0.9);
    expect(top).toBeGreaterThan(vb.y);
  });
});

describe('庭の風', () => {
  it('木から落ち葉が5〜8枚、1枚ずつ離れて舞い落ちる。着く所は、そのまま置けて隠れない所', () => {
    const s = initialState(GARDEN, 3);
    for (let seed = 1; seed <= 40; seed++) {
      const plan = planWind(GARDEN, s, 1000, createRng(seed), CONFIG.wind, 'wind1');
      expect(plan.steps.length).toBeGreaterThanOrEqual(CONFIG.wind.leaves[0]);
      expect(plan.steps.length).toBeLessThanOrEqual(CONFIG.wind.leaves[1]);
      plan.steps.forEach((st, i) => {
        expect(st.trash.id).toBe(`wind1-${i + 1}`);
        expect(st.trash.kind).toBe('fallen');
        expect(st.at - st.leaveAt).toBe(CONFIG.wind.fallMs);
        if (i > 0) expect(st.leaveAt).toBeGreaterThan(plan.steps[i - 1]!.leaveAt);
        const q = clampToFloor(GARDEN, st.to.x, st.to.y, st.trash.r);
        expect(Math.hypot(q.x - st.to.x, q.y - st.to.y)).toBeLessThan(1e-6);
        expect(hiddenOnFloor(GARDEN, st.to.x, st.to.y, st.trash.r)).toBe(false);
        // 枝を離れる所は、木の枝葉のあたり
        expect(st.from.z).toBeGreaterThan(GARDEN.outdoor.tree.trunkH - GARDEN.outdoor.tree.crown);
      });
      expect(plan.end).toBe(plan.steps[plan.steps.length - 1]!.at + CONFIG.wind.calmMs);
    }
  });

  it('舞っている落ち葉は、枝を離れてから着くまでのあいだだけ。だんだん下りる', () => {
    const plan = planWind(GARDEN, initialState(GARDEN, 1), 0, createRng(5), CONFIG.wind, 'w');
    const st = plan.steps[0]!;
    expect(leafInAir(st, st.leaveAt - 1, 0.4)).toBeNull();
    expect(leafInAir(st, st.at, 0.4)).toBeNull();
    let z = Infinity;
    for (let k = 0; k < 10; k++) {
      const p = leafInAir(st, st.leaveAt + ((st.at - st.leaveAt) * k) / 10, 0.4)!;
      expect(p.z).toBeLessThanOrEqual(z);
      z = p.z;
    }
    expect(windStrength(plan, plan.start - 1)).toBe(0);
    expect(windStrength(plan, (plan.start + plan.end) / 2)).toBeGreaterThan(0.9);
    expect(windStrength(plan, plan.end)).toBe(0);
  });

  it('落ち葉は地面に着いたときに庭に増える（舞っているあいだはまだ無い）。風のたびに id が変わる', () => {
    const h = { ...makeHome(GARDEN, 3), state: cleanRoom(3, GARDEN) };
    const ids = new Set<string>();
    let t = 0;
    for (let k = 0; k < 3; k++) {
      expect(callNow(h, t, { ...cfg, who: 'wind' }, null)).toBe(true);
      if (h.visit.mode !== 'wind') throw new Error('風が吹いていない');
      const plan = h.visit.plan;
      const first = plan.steps[0]!;
      const before = messCount(h.state);
      expect(tickHome(h, first.leaveAt + 10, cfg, null).falls).toEqual([]);
      expect(messCount(h.state)).toBe(before);
      const falls = tickHome(h, first.at, cfg, null).falls;
      expect(falls.map((f) => f.id)).toEqual([first.trash.id]);
      expect(falls[0]!.leaf).toBe(true);
      expect(h.state.floor[first.trash.id]).toBeDefined();
      t = plan.end + 10;
      tickHome(h, t, cfg, null);
      expect(h.visit.mode).toBe('rest');
      for (const st of plan.steps) {
        expect(ids.has(st.trash.id)).toBe(false);
        ids.add(st.trash.id);
        expect(h.state.trash[st.trash.id]).toBeDefined();
      }
    }
    expect(h.windVisits).toBe(3);
  });

  it('庭に来るのは、風がだいたい半分、猫と鳥がだいたい4分の1ずつ', () => {
    const s = cleanRoom(3, GARDEN);
    const n: Record<string, number> = { wind: 0, cat: 0, bird: 0 };
    for (let seed = 1; seed <= 400; seed++) n[visitTick(GARDEN, s, { mode: 'wait', at: 0 }, 0, createRng(seed), cfg, null, 'b', 'w').visit.mode]!++;
    expect(n.wind! / 400).toBeGreaterThan(0.42);
    expect(n.wind! / 400).toBeLessThan(0.58);
    expect(n.cat! / 400).toBeGreaterThan(0.18);
    expect(n.bird! / 400).toBeGreaterThan(0.18);
  });

  it('木がない部屋には風は吹かない。来る動物も、風を足す前と同じ（同じシードなら同じ）', () => {
    for (const r of ROOMS.filter((x) => !x.outdoor)) {
      const s = cleanRoom(3, r);
      for (let seed = 1; seed <= 60; seed++) {
        const wait: Visit = { mode: 'wait', at: 0 };
        const withWind = visitTick(r, s, wait, 0, createRng(seed), { ...cfg, windChance: 1 }, null, 'b', 'w');
        const without = visitTick(r, s, wait, 0, createRng(seed), { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird }, null, 'b');
        expect(withWind.visit.mode).not.toBe('wind');
        expect(withWind).toEqual(without);
      }
      expect(visitTick(r, s, { mode: 'wait', at: 0 }, 0, createRng(1), { ...cfg, who: 'wind' }, null, 'b', 'w').visit.mode).not.toBe('wind');
    }
  });

  it('庭は、床の物とゴミが22以上なら、散らかっていても来ない（ほかの部屋は20のまま）', () => {
    let s = cleanRoom(3, GARDEN);
    for (let i = 0; i < 21; i++) s = placeOnFloor(GARDEN, { ...s, trash: { ...s.trash, [`trash${i}`]: { id: `trash${i}`, kind: 'fallen', r: 0.4, tint: 0.5 } } }, `trash${i}`, 2 + (i % 5), 2.5 + Math.floor(i / 5));
    expect(messCount(s)).toBe(21);
    const due: Visit = { mode: 'rest', at: 0 };
    expect(visitTick(GARDEN, s, due, 0, createRng(1), cfg, null, 'b', 'w').started).toBeDefined();
    s = placeOnFloor(GARDEN, { ...s, trash: { ...s.trash, trashX: { id: 'trashX', kind: 'fallen', r: 0.4, tint: 0.5 } } }, 'trashX', 6, 5);
    expect(messCount(s)).toBe(22);
    expect(visitTick(GARDEN, s, due, 0, createRng(1), cfg, null, 'b', 'w').started).toBeUndefined();
    expect(LIVING.maxMess).toBeUndefined();
  });
});

describe('庭の猫と鳥', () => {
  it('猫はレンガの台とひな壇に乗って、鉢をその前の地面に落とす', () => {
    const s = cleanRoom(3, GARDEN);
    for (let seed = 1; seed <= 40; seed++) {
      const plan = planMess(GARDEN, s, 0, createRng(seed), CONFIG.cat)!;
      expect(plan.stops.length).toBe(2);
      expect(new Set(plan.stops.map((st) => st.furniture))).toEqual(new Set(['brickStand', 'plantStand']));
      for (const st of plan.steps) {
        const f = plan.stops[st.stop]!.furniture;
        if (f === 'brickStand') expect(st.to.x).toBeGreaterThan(GARDEN.brickStand.depth);
        else expect(st.to.y).toBeGreaterThan(GARDEN.plantStand.depth);
        const q = clampToFloor(GARDEN, st.to.x, st.to.y, floorRadius(GARDEN, s, st.id, false));
        expect(Math.hypot(q.x - st.to.x, q.y - st.to.y)).toBeLessThan(1e-6);
      }
      for (const stop of plan.stops) {
        if (stop.furniture === 'plantStand') expect(stop.spot.z).toBe(GARDEN.plantStand.topZ);
        else expect(stop.spot.z).toBe(GARDEN.brickStand.height);
      }
    }
  });

  it('鳥は塀の上の空から出入りして、隠れない所に小枝・葉っぱを置く', () => {
    expect(windowPoint(GARDEN)).toEqual(GARDEN.outdoor.birdGate);
    const s = cleanRoom(3, GARDEN);
    for (let seed = 1; seed <= 20; seed++) {
      const plan = planBird(GARDEN, s, 0, createRng(seed), CONFIG.bird, 'b');
      expect(plan.legs[0]!.from).toEqual(GARDEN.outdoor.birdGate);
      for (const st of plan.steps) expect(hiddenOnFloor(GARDEN, st.to.x, st.to.y, st.trash.r)).toBe(false);
    }
  });

  it('しまった鉢は、猫が落としたあとも、もう一度しまえる', () => {
    let s = cleanRoom(3, GARDEN);
    const plan = planMess(GARDEN, s, 0, createRng(2), CONFIG.cat)!;
    for (const st of plan.steps) s = placeOnFloor(GARDEN, s, st.id, st.to.x, st.to.y, st.to.turn);
    for (const st of plan.steps) {
      const free = spotsOf(GARDEN).find((sp) => canPlace(GARDEN, s, st.id, { at: 'spot', spot: sp.id }).ok)!;
      s = putInSpot(GARDEN, s, st.id, free.id);
    }
    expect(messCount(s)).toBe(0);
  });
});
