import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { BOOK_GAP, checkRoom, footprints, innerRange, levelCapacity, ROOMS, spotsOf } from '../src/data/room';
import { createRng } from '../src/lib/rng';
import { planBird } from '../src/state/bird';
import { planMess } from '../src/state/cat';
import { clampToFloor, floorRadius, hiddenOnFloor, initialState, messCount } from '../src/state/room';
import type { RoomDef } from '../src/types';
import { cleanRoom } from './helpers';

const byId = (id: string) => ROOMS.find((r) => r.id === id) as RoomDef;
const KIDS = byId('kids');
const STUDY = byId('study');
const count = (r: RoomDef, kind: string) => r.items.filter((it) => r.shapes[it.shape].kind === kind).length;
const spotCount = (r: RoomDef, kind: string) => spotsOf(r).filter((s) => s.kind === kind).length;
const startOf = (r: RoomDef) => {
  const { _comment, ...start } = r.start as typeof r.start & { _comment?: string };
  return start;
};

describe('家の部屋', () => {
  it('リビング・子ども部屋・書斎・キッチン・寝室・庭の6つ。どれも問題なく読み込めて、id はちがう', () => {
    expect(ROOMS.map((r) => r.id)).toEqual(['living', 'kids', 'study', 'kitchen', 'bedroom', 'garden']);
    expect(ROOMS.map((r) => r.name)).toEqual(['リビング', '子ども部屋', '書斎', 'キッチン', '寝室', '庭']);
    for (const r of ROOMS) expect(checkRoom(r), r.id).toEqual([]);
  });

  it('物の形と大きさは、どの部屋も同じ（data/shapes.json）', () => {
    for (const r of ROOMS) expect(r.shapes).toEqual(ROOMS[0]!.shapes);
  });

  it('どの部屋も、本棚の段の幅は本がちょうど入る幅（満杯にしても、段のはしにすき間が残らない）', () => {
    for (const r of ROOMS) {
      if (!r.bookshelf) continue;
      const [a, b] = innerRange(r);
      const n = levelCapacity(r);
      const used = n * r.shapes.book.w + (n - 1) * BOOK_GAP;
      expect(b - a - used, r.id).toBeGreaterThanOrEqual(-1e-9);
      expect(b - a - used, r.id).toBeLessThan(0.01);
    }
  });

  it('子ども部屋（7×7）：絵本の本棚2段（1段10冊）・本12冊、おもちゃ棚3列×3段・おもちゃ9個、服の棚2列×3段・服6個。ソファ・マグの棚・窓辺はない', () => {
    const r = KIDS;
    expect(r.size).toEqual({ w: 7, d: 7, h: 6 });
    expect(r.bookshelf?.levels).toHaveLength(2);
    expect(levelCapacity(r)).toBe(10);
    expect(count(r, 'book')).toBe(12);
    expect([r.toyShelf?.cols, r.toyShelf?.rows]).toEqual([3, 3]);
    expect(spotCount(r, 'toy')).toBe(9);
    expect(count(r, 'toy')).toBe(9);
    for (const sh of ['ball', 'block', 'car']) expect(r.items.filter((it) => it.shape === sh)).toHaveLength(3);
    expect([r.clothShelf?.cols, r.clothShelf?.rows]).toEqual([2, 3]);
    expect(spotCount(r, 'cloth')).toBe(6);
    expect(r.items.filter((it) => it.shape === 'shirt')).toHaveLength(3);
    expect(r.items.filter((it) => it.shape === 'socks')).toHaveLength(3);
    expect(r.sofa).toBeUndefined();
    expect(r.mugShelf).toBeUndefined();
    expect(r.windowsill).toBeUndefined();
    expect(count(r, 'mug') + count(r, 'cushion') + count(r, 'plant')).toBe(0);
  });

  it('書斎（7×7）：本棚4段（1段10冊）・本30冊、マグの棚4か所・マグ4個、窓辺3か所・植木鉢3個、ソファ2席・クッション2個。おもちゃ棚・服の棚はない', () => {
    const r = STUDY;
    expect(r.size).toEqual({ w: 7, d: 7, h: 6.5 });
    expect(r.bookshelf?.levels).toHaveLength(4);
    expect(levelCapacity(r)).toBe(10);
    expect(count(r, 'book')).toBe(30);
    expect(spotCount(r, 'mug')).toBe(4);
    expect(count(r, 'mug')).toBe(4);
    expect(spotCount(r, 'plant')).toBe(3);
    expect(count(r, 'plant')).toBe(3);
    expect(spotCount(r, 'cushion')).toBe(2);
    expect(count(r, 'cushion')).toBe(2);
    expect(r.toyShelf).toBeUndefined();
    expect(r.clothShelf).toBeUndefined();
    expect(count(r, 'toy') + count(r, 'cloth')).toBe(0);
  });

  it('最初に床に出すのは、子ども部屋12個（本3・おもちゃ5・服2・ゴミ2）、書斎10個（本6・マグ1・植木鉢1・ゴミ2）。山は1〜2個', () => {
    expect(startOf(KIDS)).toEqual({ book: 3, toy: 5, mug: 0, cushion: 0, plant: 0, cloth: 2, trash: 2 });
    expect(startOf(STUDY)).toEqual({ book: 6, toy: 0, mug: 1, cushion: 0, plant: 1, cloth: 0, trash: 2 });
    for (const r of [KIDS, STUDY]) {
      expect(r.pile).toEqual({ count: [1, 2], share: 0.5 });
      for (let seed = 1; seed <= 20; seed++) {
        const s = initialState(r, seed);
        expect(messCount(s)).toBe(Object.values(startOf(r)).reduce((a, b) => a + b, 0));
        // 床の物は、壁・家具・ゴミ箱にめり込まない。休んでいる猫・ゴミ箱・服の棚の後ろに、じかに置いた物はない
        for (const [id, p] of Object.entries(s.floor)) {
          const rad = floorRadius(r, s, id);
          const q = clampToFloor(r, p.x, p.y, rad);
          expect(Math.hypot(q.x - p.x, q.y - p.y), `${r.id} ${seed} ${id}`).toBeLessThan(1e-6);
        }
      }
    }
  });

  it('家具がない部屋で、その家具の物があったら知らせる', () => {
    const r = JSON.parse(JSON.stringify(KIDS)) as RoomDef;
    r.items.push({ id: 'mugx', shape: 'mug', color: '#336699' });
    delete r.bookshelf;
    const errors = checkRoom(r);
    expect(errors).toContain('マグがあるのにマグの棚がない');
    expect(errors).toContain('本があるのに本棚がない');
  });

  it('家具がない部屋では、その家具の置き場・床の占める所はない', () => {
    expect(new Set(spotsOf(KIDS).map((s) => s.kind))).toEqual(new Set(['toy', 'cloth']));
    expect(new Set(spotsOf(STUDY).map((s) => s.kind))).toEqual(new Set(['mug', 'cushion', 'plant']));
    expect(footprints(KIDS)).toHaveLength(3);
    // 書斎：本棚・ソファと、そのあいだのすきま
    expect(footprints(STUDY)).toHaveLength(3);
  });
});

describe('子ども部屋・書斎の猫と鳥', () => {
  it('猫は、その部屋にある家具にだけ乗って、その前の床に落とす', () => {
    for (const r of [KIDS, STUDY]) {
      const s = cleanRoom(3, r);
      const has = new Set(['bookshelf', ...spotsOf(r).map((sp) => sp.furniture)]);
      for (let seed = 1; seed <= 40; seed++) {
        const plan = planMess(r, s, 1000, createRng(seed), CONFIG.cat)!;
        expect(plan).not.toBeNull();
        expect(plan.stops.length).toBe(Math.min(CONFIG.cat.stops[0], has.size));
        for (const st of plan.stops) {
          expect(has.has(st.furniture), `${r.id} ${st.furniture}`).toBe(true);
          // 乗る所は部屋の中
          expect(st.spot.x).toBeGreaterThan(0);
          expect(st.spot.y).toBeGreaterThan(0);
          expect(st.spot.x).toBeLessThan(r.size.w);
          expect(st.spot.y).toBeLessThan(r.size.d);
        }
        for (const st of plan.steps) {
          const q = clampToFloor(r, st.to.x, st.to.y, floorRadius(r, s, st.id, st.to.spread));
          expect(Math.hypot(q.x - st.to.x, q.y - st.to.y)).toBeLessThan(1e-6);
        }
      }
    }
  });

  it('鳥は、その部屋の床の、隠れない所にゴミを置く', () => {
    for (const r of [KIDS, STUDY]) {
      const s = cleanRoom(3, r);
      for (let seed = 1; seed <= 40; seed++) {
        const plan = planBird(r, s, 0, createRng(seed), CONFIG.bird, 'b');
        for (const st of plan.steps) {
          expect(hiddenOnFloor(r, st.to.x, st.to.y, st.trash.r)).toBe(false);
          expect(st.to.x).toBeLessThan(r.size.w);
          expect(st.to.y).toBeLessThan(r.size.d);
        }
      }
    }
  });
});
