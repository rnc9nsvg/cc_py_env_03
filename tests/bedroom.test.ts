import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { checkRoom, footprints, kindName, ROOMS, spotsOf } from '../src/data/room';
import { placesOnTap } from '../src/input/pointer';
import { project } from '../src/iso/project';
import { createRng } from '../src/lib/rng';
import { planBird } from '../src/state/bird';
import { planMess } from '../src/state/cat';
import { callNow, makeHome, makeHouse, roomSeed, tickHome } from '../src/state/house';
import {
  canPlace,
  clampToFloor,
  floorRadius,
  hangGarment,
  hiddenOnFloor,
  initialState,
  isClean,
  liftOut,
  locate,
  makeBed,
  messCount,
  placeOnFloor,
  putInSpot,
  railSlots,
  rumpleBed,
  storedPose,
} from '../src/state/room';
import type { VisitConfig } from '../src/state/visit';
import type { RoomDef, RoomState } from '../src/types';
import { roomViewBox } from '../src/view/layout';
import { duvetHit, pickAt, railQuad, spotQuad, targetAt } from '../src/view/targets';
import { cleanRoom, ROOM } from './helpers';

const BEDROOM = ROOMS.find((r) => r.id === 'bedroom') as RoomDef & Required<Pick<RoomDef, 'bookshelf' | 'bed' | 'closet' | 'hooks'>>;
const cfg: VisitConfig = { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird, wind: CONFIG.wind };
const ofShape = (shape: string) => BEDROOM.items.filter((it) => it.shape === shape);
const ofKind = (kind: string) => BEDROOM.items.filter((it) => BEDROOM.shapes[it.shape].kind === kind);
const spotsOfKind = (kind: string) => spotsOf(BEDROOM).filter((sp) => sp.kind === kind);
const startOf = (r: RoomDef) => {
  const { _comment, ...start } = r.start as typeof r.start & { _comment?: string };
  return start;
};
const GARMENTS = ofKind('garment').map((it) => it.id);
/** 何もしまっていない寝室（棒は空、布団は整えてある） */
const empty = (): RoomState => ({ levels: [[]], spots: {}, floor: {}, trash: {}, rail: [], messyBed: false });
/** 部屋の座標の点の、画面の位置 */
const P = (x: number, y: number, z: number) => project(x, y, z);
/** 画面の四角の真ん中 */
const mid = (q: readonly (readonly number[])[]) => [(q[0]![0]! + q[2]![0]!) / 2, (q[0]![1]! + q[2]![1]!) / 2] as const;

describe('寝室の中身', () => {
  it('5つめの部屋（キッチンと庭のあいだ）。シードをずらす番号は6番目（5）。問題なく読み込めて、おもちゃ棚・マグの棚・ソファ・窓辺・服の棚はない', () => {
    expect(ROOMS.map((r) => r.id)).toEqual(['living', 'kids', 'study', 'kitchen', 'bedroom', 'garden']);
    expect(ROOMS[4]).toBe(BEDROOM);
    expect(BEDROOM.name).toBe('寝室');
    expect(BEDROOM.seedNo).toBe(5);
    expect(checkRoom(BEDROOM)).toEqual([]);
    for (const f of ['toyShelf', 'mugShelf', 'sofa', 'windowsill', 'clothShelf', 'brickStand', 'plantStand', 'outdoor', 'cupboard', 'counter', 'spiceRack'] as const) expect(BEDROOM[f]).toBeUndefined();
    expect(BEDROOM.bin.bag).toBeUndefined();
    // ほかの部屋には、ベッド・クローゼット・フックはない
    for (const r of ROOMS.filter((r) => r !== BEDROOM)) for (const f of ['bed', 'closet', 'hooks'] as const) expect(r[f], `${r.id} ${f}`).toBeUndefined();
  });

  it('枕2つはベッドの頭のほう（2か所）、ぬいぐるみ3つ（くま2・うさぎ1）は布団の上の足のほう（3か所）', () => {
    expect(ofShape('pillow')).toHaveLength(2);
    expect(ofKind('plush').map((it) => it.shape)).toEqual(['bear', 'bear', 'rabbit']);
    const b = BEDROOM.bed;
    const pillows = spotsOfKind('pillow');
    expect(pillows.map((sp) => [sp.id, sp.furniture])).toEqual([['pillow1', 'bed'], ['pillow2', 'bed']]);
    for (const sp of pillows) {
      expect(sp.z).toBeCloseTo(b.mattressZ, 9);
      expect(sp.x).toBeGreaterThan(b.head);
      expect(sp.x).toBeLessThan(b.duvetX0);
    }
    const plush = spotsOfKind('plush');
    expect(plush.map((sp) => [sp.id, sp.furniture])).toEqual([1, 2, 3].map((i) => [`plush${i}`, 'bed']));
    for (const sp of plush) {
      // 布団の上（マットレスより高い）、足のほう
      expect(sp.z).toBeGreaterThan(b.mattressZ);
      expect(sp.x).toBeGreaterThan(b.duvetX0);
      expect(sp.x).toBeLessThan(b.length);
      expect(sp.y).toBeGreaterThan(b.y0);
      expect(sp.y).toBeLessThan(b.y1);
    }
  });

  it('洋服5着（ワンピース1・シャツ2・ジャケット2）はクローゼットの棒（7着ぶん）。本3冊はナイトテーブルの棚、時計はナイトテーブルの天板', () => {
    expect(BEDROOM.size).toEqual({ w: 7, d: 7, h: 6.5 });
    expect(ofKind('garment').map((it) => it.shape)).toEqual(['dress', 'blouse', 'blouse', 'jacket', 'jacket']);
    expect(BEDROOM.closet.slots).toBe(7);
    expect(ofShape('book')).toHaveLength(3);
    // ナイトテーブルは1段で、本3冊がぴったり入る
    expect(BEDROOM.bookshelf.levels).toHaveLength(1);
    let s = empty();
    for (const it of ofShape('book')) {
      expect(canPlace(BEDROOM, s, it.id, { at: 'shelf', level: 0 }).ok).toBe(true);
      s = { ...s, levels: [[...s.levels[0]!, it.id]] };
    }
    expect(ofShape('clock')).toHaveLength(1);
    const clock = spotsOfKind('clock');
    expect(clock.map((sp) => [sp.id, sp.furniture])).toEqual([['clock1', 'bookshelf']]);
    expect(clock[0]!.z).toBeCloseTo(BEDROOM.bookshelf.height, 9);
  });

  it('かばん2つ・帽子1つは壁のフック（3か所）。つるした物は、上の端がフックの高さ', () => {
    expect(ofKind('bag').map((it) => it.shape)).toEqual(['bag', 'bag', 'hat']);
    const hooks = spotsOfKind('bag');
    expect(hooks.map((sp) => [sp.id, sp.furniture, sp.hang])).toEqual([1, 2, 3].map((i) => [`hook${i}`, 'hooks', true]));
    let s = empty();
    s = putInSpot(BEDROOM, s, 'bag1', 'hook1');
    s = putInSpot(BEDROOM, s, 'hat1', 'hook3');
    for (const id of ['bag1', 'hat1']) {
      const p = storedPose(BEDROOM, s, id)!;
      expect(p.z + BEDROOM.shapes[BEDROOM.items.find((it) => it.id === id)!.shape].h).toBeCloseTo(BEDROOM.hooks.z, 9);
    }
  });

  it('置き場はこの5種類だけ。床で家具が占めるのは、ナイトテーブル・クローゼット・ベッド（足のほうと頭のほうの2つ）', () => {
    expect(new Set(spotsOf(BEDROOM).map((sp) => sp.kind))).toEqual(new Set(['clock', 'pillow', 'plush', 'bag']));
    expect(footprints(BEDROOM)).toHaveLength(4);
  });

  it('種類の名前（「ここは◯◯の場所」に使う）', () => {
    expect(['pillow', 'plush', 'garment', 'clock', 'bag'].map((k) => kindName(BEDROOM, k as never))).toEqual(['枕', 'ぬいぐるみ', '洋服', '時計', 'かばん・帽子']);
  });

  it('最初に床に出すのは10個（枕1・ぬいぐるみ1・洋服3・本1・かばんか帽子1・ゴミ3）と、乱れた布団。山は1〜2個。床の物は家具にめり込まず、隠れる所にじかに置かない', () => {
    expect(startOf(BEDROOM)).toEqual({ pillow: 1, plush: 1, garment: 3, book: 1, clock: 0, bag: 1, trash: 3 });
    expect(BEDROOM.pile).toEqual({ count: [1, 2], share: 0.5 });
    for (let seed = 1; seed <= 30; seed++) {
      const s = initialState(BEDROOM, seed);
      expect(s.messyBed).toBe(true);
      expect(Object.keys(s.floor)).toHaveLength(10);
      expect(messCount(s)).toBe(11);
      const out = Object.keys(s.floor).filter((id) => !s.trash[id]);
      for (const [k, n] of [['pillow', 1], ['plush', 1], ['garment', 3], ['book', 1], ['clock', 0], ['bag', 1]] as const) expect(out.filter((id) => ofKind(k).some((it) => it.id === id)), `${seed} ${k}`).toHaveLength(n);
      // 床に出していない洋服は、棒にかけてある（物の並びの順）
      expect(s.rail).toEqual(GARMENTS.filter((id) => !(id in s.floor)));
      for (const [id, p] of Object.entries(s.floor)) {
        const q = clampToFloor(BEDROOM, p.x, p.y, floorRadius(BEDROOM, s, id));
        expect(Math.hypot(q.x - p.x, q.y - p.y), `${seed} ${id}`).toBeLessThan(1e-6);
        if (p.z < 1e-9) expect(hiddenOnFloor(BEDROOM, p.x, p.y, floorRadius(BEDROOM, s, id)), `${seed} ${id}`).toBe(false);
        // ベッドの下・後ろには置かない
        expect(p.x - floorRadius(BEDROOM, s, id) >= BEDROOM.bed.length - 1e-9 || p.y - floorRadius(BEDROOM, s, id) >= BEDROOM.bed.y1 - 1e-9, `${seed} ${id}`).toBe(true);
      }
    }
  });

  it('同じシードなら、最初の状態は同じ。家では、寝室は seedNo（5）でシードをずらす。ほかの部屋は前と同じシードのまま', () => {
    expect(initialState(BEDROOM, 5)).toEqual(initialState(BEDROOM, 5));
    const homes = makeHouse(ROOMS, 12);
    expect(homes[4]!.state).toEqual(initialState(BEDROOM, roomSeed(12, 5)));
    const garden = ROOMS.find((r) => r.id === 'garden') as RoomDef;
    expect(homes[5]!.state).toEqual(initialState(garden, roomSeed(12, 3)));
    const kitchen = ROOMS.find((r) => r.id === 'kitchen') as RoomDef;
    expect(homes[3]!.state).toEqual(initialState(kitchen, roomSeed(12, 4)));
    // ほかの部屋の状態には、棒も布団もない
    for (const h of homes.filter((h) => h.room !== BEDROOM)) {
      expect(h.state.rail, h.room.id).toBeUndefined();
      expect(h.state.messyBed, h.room.id).toBeUndefined();
    }
  });

  it('猫が乗る家具（ベッドの布団の上・クローゼットの上）も、部屋の絵に入る', () => {
    const vb = roomViewBox(BEDROOM);
    const [, top] = P(0, 0, BEDROOM.size.h);
    expect(vb.y).toBeLessThan(top);
  });
});

describe('クローゼットの棒（ハンガーにかける）', () => {
  it('棒にかけられるのは洋服だけ。洋服は、ほかの置き場には入らない', () => {
    const s = empty();
    for (const it of BEDROOM.items) {
      const kind = BEDROOM.shapes[it.shape].kind;
      expect(canPlace(BEDROOM, s, it.id, { at: 'rail' }).ok, it.id).toBe(kind === 'garment');
      if (kind !== 'garment') expect(canPlace(BEDROOM, s, it.id, { at: 'rail' })).toEqual({ ok: false, reason: 'kind' });
    }
    for (const sp of spotsOf(BEDROOM)) expect(canPlace(BEDROOM, s, 'dress1', { at: 'spot', spot: sp.id }).ok).toBe(false);
    // クローゼットのない部屋では、どこにもかけられない
    expect(canPlace(ROOM, s, 'book01', { at: 'rail' }).ok).toBe(false);
  });

  it('どこにでも差し込める。奥から1着ぶんずつ詰めて並ぶ。抜くと残りが奥に詰まる', () => {
    let s = empty();
    s = hangGarment(BEDROOM, s, 'dress1', 0);
    s = hangGarment(BEDROOM, s, 'jacket1', 1);
    s = hangGarment(BEDROOM, s, 'blouse2', 1);
    s = hangGarment(BEDROOM, s, 'blouse1', 0);
    expect(s.rail).toEqual(['blouse1', 'dress1', 'blouse2', 'jacket1']);
    s.rail!.forEach((id, i) => expect(locate(s, id)).toEqual({ at: 'rail', index: i }));
    const cl = BEDROOM.closet;
    const pitch = (cl.x1 - cl.x0 - cl.side * 2) / cl.slots;
    expect(railSlots(BEDROOM, s.rail!).map((sl) => sl.x)).toEqual([0, 1, 2, 3].map((i) => expect.closeTo(cl.x0 + cl.side + pitch * (i + 0.5), 9)));
    // 洋服の上の端（ハンガー）が棒の高さ
    for (const id of s.rail!) {
      const p = storedPose(BEDROOM, s, id)!;
      expect(p.z + BEDROOM.shapes[BEDROOM.items.find((it) => it.id === id)!.shape].h).toBeCloseTo(cl.railZ, 9);
      expect(p.z).toBeGreaterThan(cl.board);
    }
    // 同じ棒の中で並べ替える
    const moved = hangGarment(BEDROOM, s, 'jacket1', 0);
    expect(moved.rail).toEqual(['jacket1', 'blouse1', 'dress1', 'blouse2']);
    // 抜くと詰まる。床に下ろしても同じ
    expect(liftOut(BEDROOM, s, 'dress1').rail).toEqual(['blouse1', 'blouse2', 'jacket1']);
    const down = placeOnFloor(BEDROOM, s, 'dress1', 5, 5);
    expect(down.rail).toEqual(['blouse1', 'blouse2', 'jacket1']);
    expect(locate(down, 'dress1').at).toBe('floor');
    expect(storedPose(BEDROOM, down, 'jacket1')!.x).toBeCloseTo(cl.x0 + cl.side + pitch * 2.5, 9);
  });

  it('いっぱいなら「full」。いっぱいでも、かけてある洋服をかけ直すのはいい', () => {
    const r = JSON.parse(JSON.stringify(BEDROOM)) as typeof BEDROOM;
    r.closet.slots = 5;
    r.items.push({ id: 'dress3', shape: 'dress', color: '#336699' });
    let s = empty();
    GARMENTS.forEach((id, i) => (s = hangGarment(r, s, id, i)));
    expect(canPlace(r, s, 'dress3', { at: 'rail' })).toEqual({ ok: false, reason: 'full' });
    expect(canPlace(r, s, 'jacket2', { at: 'rail' }).ok).toBe(true);
    expect(canPlace(BEDROOM, s, 'jacket2', { at: 'rail' }).ok).toBe(true);
  });

  it('棒の前で離すと、その位置の順番にかかる。洋服でない物は「kind」で、クローゼットの前の床に落ちる。タップ2回でも置ける', () => {
    let s = empty();
    for (const [i, id] of ['dress1', 'blouse1', 'jacket1', 'blouse2'].entries()) s = hangGarment(BEDROOM, s, id, i);
    s = placeOnFloor(BEDROOM, s, 'jacket2', 5, 5);
    s = placeOnFloor(BEDROOM, s, 'bear1', 6, 6);
    const cl = BEDROOM.closet;
    // 2着目と3着目のあいだ
    const xs = railSlots(BEDROOM, s.rail!).map((sl) => sl.x);
    const [X, Y] = P((xs[1]! + xs[2]!) / 2, cl.depth, (cl.board + cl.railZ) / 2);
    const t = targetAt(BEDROOM, liftOut(BEDROOM, s, 'jacket2'), 'jacket2', X, Y, CONFIG.feel.snapPx);
    expect(t).toMatchObject({ kind: 'rail', index: 2, ok: true });
    expect(placesOnTap(t)).toBe(true);
    // 棒の真ん中で、くまを離す
    const [mx, my] = mid(railQuad(BEDROOM));
    const tb = targetAt(BEDROOM, liftOut(BEDROOM, s, 'bear1'), 'bear1', mx, my, CONFIG.feel.snapPx);
    expect(tb).toMatchObject({ kind: 'rail', ok: false, why: 'kind' });
    if (tb.kind === 'rail') expect(tb.below.y).toBeCloseTo(cl.depth, 9);
    expect(placesOnTap(tb)).toBe(false);
    // かけてある洋服を、棒のいちばん手前へ移す（自分のぶんは数えない）
    const [ex, ey] = P(cl.x1 - cl.side - 0.05, cl.depth, (cl.board + cl.railZ) / 2);
    expect(targetAt(BEDROOM, liftOut(BEDROOM, s, 'dress1'), 'dress1', ex, ey, CONFIG.feel.snapPx)).toMatchObject({ kind: 'rail', index: 3, ok: true });
  });

  it('かけてある洋服は、どれもどこかをさわればつかめる（奥の洋服は、次の洋服からはみ出している所）', () => {
    const s = cleanRoom(3, BEDROOM);
    expect(s.rail).toHaveLength(5);
    const q = railQuad(BEDROOM);
    const xs = q.map((p) => p[0]!);
    const ys = q.map((p) => p[1]!);
    const got = new Set<string>();
    for (let X = Math.min(...xs) - 20; X <= Math.max(...xs) + 20; X += 1)
      for (let Y = Math.min(...ys) - 60; Y <= Math.max(...ys) + 20; Y += 1) {
        const id = pickAt(BEDROOM, s, X, Y, 0);
        if (id && locate(s, id).at === 'rail') got.add(id);
      }
    expect([...got].sort()).toEqual([...s.rail!].sort());
  });

  it('つかむ物：かけてある洋服をつまむと棒から抜ける。床の洋服は、寝かせて置く', () => {
    let s = empty();
    s = hangGarment(BEDROOM, s, 'jacket2', 0);
    s = placeOnFloor(BEDROOM, s, 'jacket2', 5, 6);
    expect(s.rail).toEqual([]);
    expect(storedPose(BEDROOM, s, 'jacket2')).toBeNull();
    // 寝かせると、高さは洋服の厚み（w）
    const f = s.floor.jacket2!;
    expect(f.z).toBe(0);
  });
});

describe('布団', () => {
  it('乱れた布団は、散らかっている物1つと数える。整えると、きれい', () => {
    let s = cleanRoom(3, BEDROOM);
    expect(isClean(s)).toBe(true);
    s = rumpleBed(BEDROOM, s);
    expect(s.messyBed).toBe(true);
    expect(messCount(s)).toBe(1);
    expect(isClean(s)).toBe(false);
    s = makeBed(s);
    expect(isClean(s)).toBe(true);
    // 整えてある布団を整えても、同じ状態のまま
    expect(makeBed(s)).toBe(s);
    // ベッドのない部屋では、布団は乱れない
    const living = cleanRoom(3);
    expect(rumpleBed(ROOM, living)).toBe(living);
  });

  it('布団をさわったかは、布団の上の面と、手前の横の面で決まる。ベッドの頭の板や床は布団ではない', () => {
    const b = BEDROOM.bed;
    const cy = (b.y0 + b.y1) / 2;
    const cx = (b.duvetX0 + b.length) / 2;
    // 布団の上の面の真ん中
    expect(duvetHit(BEDROOM, ...P(cx, cy, b.mattressZ + 0.12), 0)).toBe(true);
    // 手前の横の面
    expect(duvetHit(BEDROOM, ...P(cx, b.y1 - 0.1, b.mattressZ + 0.05), 0)).toBe(true);
    // 枕のあたり（頭の板と布団のあいだ）は布団ではない
    expect(duvetHit(BEDROOM, ...P((b.head + b.duvetX0) / 2 - 0.2, cy, b.mattressZ), 0)).toBe(false);
    // ベッドの手前の床
    expect(duvetHit(BEDROOM, ...P(cx, b.y1 + 1.5, 0), 0)).toBe(false);
    // ベッドのない部屋
    expect(duvetHit(ROOM, ...P(cx, cy, b.mattressZ), 10)).toBe(false);
  });

  it('布団の上のぬいぐるみをさわったら、布団ではなく、ぬいぐるみをつかむ', () => {
    let s = cleanRoom(3, BEDROOM);
    s = rumpleBed(BEDROOM, s);
    const sp = spotsOfKind('plush')[1]!;
    const id = s.spots[sp.id]!;
    const p = storedPose(BEDROOM, s, id)!;
    const [X, Y] = P(p.x, p.y, p.z + 0.3);
    expect(pickAt(BEDROOM, s, X, Y, CONFIG.feel.pickPx, CONFIG.feel.floorFirstPx)).toBe(id);
  });

  it('枕・ぬいぐるみ・時計・フックの置き場の真ん中で離すと、そこに入る。合わない物は「kind」', () => {
    let s = empty();
    for (const [id, x] of [['pillow1', 5], ['rabbit1', 5.5], ['clock1', 6], ['hat1', 6.5]] as const) s = placeOnFloor(BEDROOM, s, id, x, 6);
    for (const [id, spot] of [['pillow1', 'pillow2'], ['rabbit1', 'plush1'], ['clock1', 'clock1'], ['hat1', 'hook3']] as const) {
      const sp = spotsOf(BEDROOM).find((x) => x.id === spot)!;
      const [X, Y] = mid(spotQuad(sp));
      expect(targetAt(BEDROOM, liftOut(BEDROOM, s, id), id, X, Y, CONFIG.feel.snapPx), id).toMatchObject({ kind: 'spot', spot, ok: true });
      expect(putInSpot(BEDROOM, s, id, spot).spots[spot]).toBe(id);
    }
    // フックに枕は、かからない
    const [X, Y] = mid(spotQuad(spotsOf(BEDROOM).find((x) => x.id === 'hook2')!));
    expect(targetAt(BEDROOM, liftOut(BEDROOM, s, 'pillow1'), 'pillow1', X, Y, CONFIG.feel.snapPx)).toMatchObject({ kind: 'spot', spot: 'hook2', ok: false, why: 'kind' });
  });
});

describe('寝室の猫と鳥', () => {
  it('猫は、ベッド・クローゼット・ナイトテーブル・フックのうち3つに乗る。落とした物は、家具の前の床（ベッドの下・後ろには落ちない）', () => {
    const s = cleanRoom(3, BEDROOM);
    const b = BEDROOM.bed;
    const seen = new Set<string>();
    let fromRail = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const plan = planMess(BEDROOM, s, 1000, createRng(seed), CONFIG.cat)!;
      expect(plan.stops).toHaveLength(3);
      for (const st of plan.stops) {
        seen.add(st.furniture);
        expect(['bed', 'closet', 'bookshelf', 'hooks']).toContain(st.furniture);
      }
      for (const st of plan.steps) {
        if (st.from.at === 'rail') fromRail++;
        const r = floorRadius(BEDROOM, s, st.id);
        const q = clampToFloor(BEDROOM, st.to.x, st.to.y, r);
        expect(Math.hypot(q.x - st.to.x, q.y - st.to.y), `${seed} ${st.id}`).toBeLessThan(1e-6);
        expect(st.to.x - r >= b.length - 1e-9 || st.to.y - r >= b.y1 - 1e-9, `${seed} ${st.id}`).toBe(true);
        // ナイトテーブルから落とした本・時計は、ベッドを飛びこえない（ナイトテーブルの前、ベッドの横）
        const stop = plan.stops.find((x) => x.furniture === 'bookshelf');
        if (stop && (st.from.at === 'shelf' || (st.from.at === 'spot' && st.from.spot === 'clock1'))) expect(st.to.x, `${seed} ${st.id}`).toBeLessThan(b.length);
      }
    }
    expect(seen).toEqual(new Set(['bed', 'closet', 'bookshelf', 'hooks']));
    expect(fromRail).toBeGreaterThan(0);
  });

  it('猫が乗る所：ベッドは布団の上、クローゼットは上の面、ナイトテーブルは天板、フックは前の床', () => {
    const s = cleanRoom(3, BEDROOM);
    const { bed: b, closet: c, bookshelf: ns, hooks: h } = BEDROOM;
    const tops: Record<string, number> = { bed: b.mattressZ + 0.12, closet: c.height, bookshelf: ns.height, hooks: 0 };
    for (let seed = 1; seed <= 30; seed++) {
      const plan = planMess(BEDROOM, s, 0, createRng(seed), CONFIG.cat)!;
      for (const st of plan.stops) {
        expect(st.spot.z, st.furniture).toBeCloseTo(tops[st.furniture]!, 9);
        if (st.furniture === 'hooks') {
          expect(st.spot.y).toBeGreaterThanOrEqual(h.y0);
          expect(st.spot.y).toBeLessThanOrEqual(h.y1);
        }
      }
    }
  });

  it('整えた布団のベッドに乗ると、布団が乱れる（落とす物がなくても乗る）。乱れた布団で、ベッドに物がなければ乗らない', () => {
    let rumpled = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const h = { ...makeHome(BEDROOM, seed), state: cleanRoom(seed, BEDROOM) };
      callNow(h, 0, { ...cfg, who: 'cat' }, null);
      if (h.visit.mode !== 'cat') throw new Error('猫が来ない');
      const plan = h.visit.plan;
      const onBed = plan.stops.some((st) => st.furniture === 'bed');
      expect(plan.rumpleAt !== undefined, `${seed}`).toBe(onBed);
      if (plan.rumpleAt !== undefined) {
        tickHome(h, plan.rumpleAt - 1, cfg, null);
        expect(h.state.messyBed).toBe(false);
        rumpled++;
      }
      tickHome(h, plan.end + 1, cfg, null);
      expect(h.state.messyBed, `${seed}`).toBe(onBed);
      for (const st of plan.steps) expect(locate(h.state, st.id).at, `${seed} ${st.id}`).toBe('floor');
      expect(messCount(h.state)).toBe(plan.steps.length + (onBed ? 1 : 0));
    }
    expect(rumpled).toBeGreaterThan(0);
    // ベッドの物をぜんぶ床に下ろして、布団が乱れているとき
    let s = cleanRoom(3, BEDROOM);
    for (const sp of [...spotsOfKind('pillow'), ...spotsOfKind('plush')]) s = placeOnFloor(BEDROOM, s, s.spots[sp.id]!, 6, 7);
    s = rumpleBed(BEDROOM, s);
    for (let seed = 1; seed <= 30; seed++) {
      const plan = planMess(BEDROOM, s, 0, createRng(seed), CONFIG.cat)!;
      expect(plan.stops.map((st) => st.furniture)).not.toContain('bed');
      expect(plan.rumpleAt).toBeUndefined();
    }
    // 整えてあれば、物がなくても乗って乱す
    const made = makeBed(s);
    let bedOnly = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const plan = planMess(BEDROOM, made, 0, createRng(seed), CONFIG.cat)!;
      if (plan.stops.some((st) => st.furniture === 'bed')) {
        bedOnly++;
        expect(plan.rumpleAt).toBeDefined();
        expect(plan.steps.filter((st) => st.from.at === 'spot' && /^(pillow|plush)/.test(st.from.spot))).toEqual([]);
      }
    }
    expect(bedOnly).toBeGreaterThan(0);
  });

  it('つまんでいる洋服は、クローゼットから落とさない', () => {
    const s = cleanRoom(4, BEDROOM);
    const busy = s.rail![2]!;
    for (let seed = 1; seed <= 30; seed++) {
      const plan = planMess(BEDROOM, s, 0, createRng(seed), CONFIG.cat, busy)!;
      for (const st of plan.steps) expect(st.id).not.toBe(busy);
    }
  });

  it('鳥は、寝室の床の、隠れない所（ベッドの下・後ろでもない所）にゴミを置く', () => {
    const s = cleanRoom(3, BEDROOM);
    const b = BEDROOM.bed;
    for (let seed = 1; seed <= 40; seed++) {
      const plan = planBird(BEDROOM, s, 0, createRng(seed), CONFIG.bird, 'b');
      for (const st of plan.steps) {
        expect(hiddenOnFloor(BEDROOM, st.to.x, st.to.y, st.trash.r)).toBe(false);
        expect(st.to.x - st.trash.r >= b.length - 1e-9 || st.to.y - st.trash.r >= b.y1 - 1e-9, `${seed}`).toBe(true);
      }
    }
  });
});

describe('寝室の定義のチェック', () => {
  const broken = (f: (r: RoomDef) => void) => {
    const r = JSON.parse(JSON.stringify(BEDROOM)) as RoomDef;
    f(r);
    return checkRoom(r);
  };

  it('家具がない・入りきらない・重なっているなどを知らせる', () => {
    expect(broken((r) => delete r.closet)).toContain('洋服があるのにクローゼットがない');
    expect(broken((r) => (r.closet!.slots = 4))).toContain('洋服がクローゼットに入りきらない');
    expect(broken((r) => delete r.bed)).toEqual(expect.arrayContaining(['枕があるのにベッドがない', 'ぬいぐるみがあるのにベッドがない']));
    expect(broken((r) => delete r.hooks)).toContain('かばん・帽子があるのにフックがない');
    expect(broken((r) => delete r.bookshelf!.clockSpots)).toContain('時計があるのにナイトテーブルがない');
    expect(broken((r) => (r.hooks!.y0 = 3.0))).toContain('フックと、左の壁のほかの家具が重なっている');
    expect(broken((r) => (r.bed!.y1 = 3.8))).toContain('ベッドと、左の壁のほかの家具が重なっている');
    expect(broken((r) => (r.closet!.x0 = 2.0))).toContain('クローゼットが窓にかかる');
    expect(broken((r) => (r.closet!.railZ = 2.45))).toContain('クローゼットの棒の形がおかしい');
    expect(broken((r) => (r.closet!.railZ = 1.4))).toEqual(expect.arrayContaining([expect.stringMatching(/^洋服（.+）がクローゼットに入らない$/)]));
    expect(broken((r) => (r.bed!.duvetX0 = 0.5))).toEqual(expect.arrayContaining([expect.stringMatching(/^枕（.+）がベッドの頭のほうに入らない$/)]));
  });
});
