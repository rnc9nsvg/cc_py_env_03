import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { sillRange, spotOf, spotsOf } from '../src/data/room';
import { ROOM } from './helpers';
import { createRng } from '../src/lib/rng';
import { catPose, planMess, type CatConfig, type Furniture } from '../src/state/cat';
import { CAT_BODY, clampToFloor, floorRadius, locate } from '../src/state/room';
import type { RoomState } from '../src/types';
import { cleanRoom } from './helpers';

const cfg = CONFIG.cat;

const FURNITURE_OF_KIND = { toy: 'toyShelf', mug: 'mugShelf', cushion: 'sofa', plant: 'windowsill', cloth: 'clothShelf' } as const;
/** リビングにある家具（庭のレンガの台・ひな壇はない） */
/** リビングにある家具（庭とキッチンの家具はない） */
type RoomFurniture = Exclude<Furniture, 'brickStand' | 'plantStand' | 'cupboard' | 'stove' | 'fruitBasket' | 'spiceRack'>;

describe('何を落とすか', () => {
  it('家具を決めた数だけ（重ならないように）回って、家具ごとに1〜3個、順番に、その家具の前の床に落とす', () => {
    const s = cleanRoom();
    for (let seed = 1; seed <= 80; seed++) {
      const plan = planMess(ROOM, s, 1000, createRng(seed), cfg)!;
      expect(plan.stops.length).toBeGreaterThanOrEqual(cfg.stops[0]);
      expect(plan.stops.length).toBeLessThanOrEqual(cfg.stops[1]);
      const fs = plan.stops.map((st) => st.furniture);
      expect(new Set(fs).size).toBe(fs.length);
      const ids = plan.steps.map((st) => st.id);
      expect(new Set(ids).size).toBe(ids.length);
      plan.stops.forEach((stop, k) => {
        const mine = plan.steps.filter((st) => st.stop === k);
        expect(mine.length).toBeGreaterThanOrEqual(cfg.items[0]);
        expect(mine.length).toBeLessThanOrEqual(cfg.items[1]);
        // 飛び乗ってから落として、落とし終わってから次へ
        expect(stop.jumpAt).toBe(k === 0 ? 1000 : plan.stops[k - 1]!.leaveAt);
        for (const st of mine) {
          expect(st.at).toBeGreaterThan(stop.jumpAt + cfg.jumpMs);
          expect(st.at).toBeLessThan(stop.leaveAt);
        }
      });
      for (let i = 0; i < plan.steps.length; i++) {
        const st = plan.steps[i]!;
        const f = plan.stops[st.stop]!.furniture;
        const l = locate(s, st.id);
        // 落とす前の場所が合っていて、その家具の物
        if (st.from.at === 'shelf') {
          expect(f).toBe('bookshelf');
          expect(l).toMatchObject({ at: 'shelf', level: st.from.level });
          const first = plan.steps.find((x) => x.stop === st.stop)!;
          expect(st.from.level).toBe((first.from as { level: number }).level);
        } else {
          // リビングには重ねる所（食器棚）はないので、置き場から
          expect(st.from.at).toBe('spot');
          const spot = (st.from as { spot: string }).spot;
          expect(l).toEqual({ at: 'spot', spot });
          expect(FURNITURE_OF_KIND[spotOf(ROOM, spot)!.kind as keyof typeof FURNITURE_OF_KIND]).toBe(f);
          expect(spotOf(ROOM, spot)!.furniture).toBe(f);
        }
        if (i > 0) expect(st.at).toBeGreaterThan(plan.steps[i - 1]!.at);
        // 服だけ、広がって落ちる
        expect(st.to.spread).toBe(f === 'clothShelf');
        // 落ちる先は、そのまま床に置ける場所で、家具の前
        const q = clampToFloor(ROOM, st.to.x, st.to.y, floorRadius(ROOM, s, st.id, st.to.spread));
        expect(q.x).toBeCloseTo(st.to.x, 6);
        expect(q.y).toBeCloseTo(st.to.y, 6);
        if (f === 'bookshelf') expect(st.to.x).toBeGreaterThan(ROOM.bookshelf.depth);
        if (f === 'sofa') expect(st.to.x).toBeGreaterThan(ROOM.sofa.depth);
        if (f === 'toyShelf') expect(st.to.y).toBeGreaterThan(ROOM.toyShelf.depth);
        if (f === 'mugShelf') expect(st.to.y).toBeGreaterThan(ROOM.mugShelf.depth);
        if (f === 'windowsill') expect(st.to.y).toBeGreaterThan(ROOM.windowsill.depth);
        if (f === 'clothShelf') expect(st.to.y).toBeGreaterThan(ROOM.clothShelf.depth);
      }
      expect(plan.start).toBe(1000);
      const last = plan.stops[plan.stops.length - 1]!;
      expect(last.leaveAt).toBeGreaterThan(plan.steps[plan.steps.length - 1]!.at);
      expect(plan.end).toBe(last.leaveAt + cfg.jumpMs);
    }
  });

  it('本棚・おもちゃ棚・マグの棚・ソファ・窓辺・服の棚のどれも選ばれることがある', () => {
    const s = cleanRoom();
    const seen = new Set<Furniture>();
    for (let seed = 1; seed <= 200; seed++) for (const st of planMess(ROOM, s, 0, createRng(seed), cfg)!.stops) seen.add(st.furniture);
    expect([...seen].sort()).toEqual(['bookshelf', 'clothShelf', 'mugShelf', 'sofa', 'toyShelf', 'windowsill']);
    expect([...new Set(spotsOf(ROOM).map((sp) => sp.furniture))].sort()).toEqual(['clothShelf', 'mugShelf', 'sofa', 'toyShelf', 'windowsill']);
  });

  it('物がある家具が決めた数より少なければ、ある分だけ回る', () => {
    const s: RoomState = { levels: [['b01', 'b02'], [], []], spots: {}, floor: {}, trash: {} };
    const many: CatConfig = { ...cfg, stops: [3, 3] };
    for (let seed = 1; seed <= 20; seed++) {
      const plan = planMess(ROOM, s, 0, createRng(seed), many)!;
      expect(plan.stops.map((st) => st.furniture)).toEqual(['bookshelf']);
    }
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
  it('休んでいるときは休む場所、散らかすときは家具の上に順に乗って、また戻る', () => {
    const s = cleanRoom();
    expect(catPose(ROOM, null, 0, cfg)).toMatchObject({ x: ROOM.catRest.x, y: ROOM.catRest.y, z: 0 });
    const tops: Record<RoomFurniture, number> = {
      bookshelf: ROOM.bookshelf.height,
      toyShelf: ROOM.toyShelf.height,
      mugShelf: ROOM.mugShelf.z + ROOM.mugShelf.board * 2 + ROOM.mugShelf.gap,
      sofa: ROOM.sofa.backH,
      windowsill: ROOM.window.z0,
      clothShelf: ROOM.clothShelf.height,
    };
    for (let seed = 1; seed <= 40; seed++) {
      const plan = planMess(ROOM, s, 0, createRng(seed), cfg)!;
      plan.stops.forEach((stop, k) => {
        const on = catPose(ROOM, plan, stop.jumpAt + cfg.jumpMs + 10, cfg);
        expect(on.z).toBeCloseTo(tops[stop.furniture as RoomFurniture], 6);
        expect(on.x).toBeCloseTo(stop.spot.x, 6);
        expect(on.y).toBeCloseTo(stop.spot.y, 6);
        const first = plan.steps.find((st) => st.stop === k)!;
        expect(catPose(ROOM, plan, first.at + 10, cfg).paw).toBe(true);
        // 飛び移っている途中は、家具の上より高く跳ぶ
        if (k > 0) {
          const prev = plan.stops[k - 1]!.spot;
          const mid = catPose(ROOM, plan, stop.jumpAt + cfg.jumpMs / 2, cfg);
          expect(mid.z).toBeGreaterThan((prev.z + stop.spot.z) / 2);
        }
      });
      const back = catPose(ROOM, plan, plan.end, cfg);
      expect(back.x).toBeCloseTo(ROOM.catRest.x, 6);
      expect(back.z).toBeCloseTo(0, 6);
    }
  });
});

describe('猫の体', () => {
  it('家具に乗ったとき、体が家具の横からはみ出さず、壁にもめり込まない', () => {
    const s = cleanRoom();
    const sill = sillRange(ROOM);
    // 家具の長い向きの範囲（本棚とソファは y、ほかは x）
    const span: Record<RoomFurniture, ['x' | 'y', number, number]> = {
      bookshelf: ['y', ROOM.bookshelf.y0, ROOM.bookshelf.y1],
      sofa: ['y', ROOM.sofa.y0, ROOM.sofa.y1],
      toyShelf: ['x', ROOM.toyShelf.x0, ROOM.toyShelf.x1],
      mugShelf: ['x', ROOM.mugShelf.x0, ROOM.mugShelf.x1],
      windowsill: ['x', sill.x0, sill.x1],
      clothShelf: ['x', ROOM.clothShelf.x0, ROOM.clothShelf.x1],
    };
    const seen = new Set<Furniture>();
    for (let seed = 1; seed <= 60; seed++) {
      const plan = planMess(ROOM, s, 0, createRng(seed), cfg)!;
      for (const stop of plan.stops) {
        seen.add(stop.furniture);
        const { x, y } = stop.spot;
        const body = { x0: x + CAT_BODY.x0, x1: x + CAT_BODY.x1, y0: y + CAT_BODY.y0, y1: y + CAT_BODY.y1 };
        const [axis, a, b] = span[stop.furniture as RoomFurniture];
        const [lo, hi] = axis === 'x' ? [body.x0, body.x1] : [body.y0, body.y1];
        expect(lo).toBeGreaterThanOrEqual(a - 1e-9);
        expect(hi).toBeLessThanOrEqual(b + 1e-9);
        expect(body.x0).toBeGreaterThanOrEqual(-1e-9);
        expect(body.y0).toBeGreaterThanOrEqual(-1e-9);
      }
    }
    expect(seen.size).toBe(6);
  });

  it('大きさは CONFIG.cat.size に合わせて変わる', () => {
    expect(CAT_BODY.x1 - CAT_BODY.x0).toBeCloseTo(1.6 * CONFIG.cat.size, 9);
    expect(CAT_BODY.y1 - CAT_BODY.y0).toBeCloseTo(1.3 * CONFIG.cat.size, 9);
    expect(CAT_BODY.h).toBeCloseTo(1.1 * CONFIG.cat.size, 9);
  });
});
