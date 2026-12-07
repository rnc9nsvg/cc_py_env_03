import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { checkRoom, footprints, kindName, ROOMS, spotsOf, stacksOf } from '../src/data/room';
import { placesOnTap } from '../src/input/pointer';
import { project } from '../src/iso/project';
import { createRng } from '../src/lib/rng';
import { planBird } from '../src/state/bird';
import { planMess } from '../src/state/cat';
import { callNow, makeHome, makeHouse, roomSeed, tickHome } from '../src/state/house';
import {
  boxOf,
  canPlace,
  clampToFloor,
  floorRadius,
  hiddenOnFloor,
  initialState,
  liftOut,
  locate,
  messCount,
  placeOnFloor,
  putInSpot,
  putOnStack,
  stackIds,
  storedPose,
} from '../src/state/room';
import type { VisitConfig } from '../src/state/visit';
import type { RoomDef, RoomState } from '../src/types';
import { roomViewBox } from '../src/view/layout';
import { pickAt, spotQuad, targetAt } from '../src/view/targets';
import { cleanRoom } from './helpers';

const KITCHEN = ROOMS.find((r) => r.id === 'kitchen') as RoomDef & Required<Pick<RoomDef, 'cupboard' | 'counter' | 'spiceRack'>>;
const cfg: VisitConfig = { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird, wind: CONFIG.wind };
const ofShape = (shape: string) => KITCHEN.items.filter((it) => it.shape === shape);
const ofKind = (kind: string) => KITCHEN.items.filter((it) => KITCHEN.shapes[it.shape].kind === kind);
const spotsOfKind = (kind: string) => spotsOf(KITCHEN).filter((sp) => sp.kind === kind);
const startOf = (r: RoomDef) => {
  const { _comment, ...start } = r.start as typeof r.start & { _comment?: string };
  return start;
};
/** 何もしまっていないキッチン（重ねる所は空） */
const empty = (): RoomState => ({ levels: [], spots: {}, floor: {}, trash: {}, stacks: Object.fromEntries(stacksOf(KITCHEN).map((st) => [st.id, []])) });
/** 部屋の座標の点の、画面の位置 */
const P = (x: number, y: number, z: number) => project(x, y, z);

describe('キッチンの中身', () => {
  it('4つめの部屋（庭の前）。シードをずらす番号は5番目（4）。問題なく読み込めて、本棚・おもちゃ棚・マグの棚・ソファ・窓辺・服の棚はない', () => {
    expect(ROOMS[3]).toBe(KITCHEN);
    expect(KITCHEN.name).toBe('キッチン');
    expect(KITCHEN.seedNo).toBe(4);
    expect(checkRoom(KITCHEN)).toEqual([]);
    for (const f of ['bookshelf', 'toyShelf', 'mugShelf', 'sofa', 'windowsill', 'clothShelf', 'brickStand', 'plantStand', 'outdoor'] as const) expect(KITCHEN[f]).toBeUndefined();
    expect(KITCHEN.bin.bag).toBeUndefined();
  });

  it('お皿8枚・お椀4個は食器棚（下の2段がお皿で、2か所ずつ5枚まで。上の段がお椀で、2か所に4個まで）', () => {
    expect(KITCHEN.size).toEqual({ w: 7, d: 7, h: 6.5 });
    expect(ofShape('plate')).toHaveLength(8);
    expect(ofShape('bowl')).toHaveLength(4);
    const sts = stacksOf(KITCHEN);
    expect(sts.map((st) => [st.id, st.kind, st.cap, st.furniture])).toEqual([
      ['stack1', 'plate', 5, 'cupboard'],
      ['stack2', 'plate', 5, 'cupboard'],
      ['stack3', 'plate', 5, 'cupboard'],
      ['stack4', 'plate', 5, 'cupboard'],
      ['stack5', 'bowl', 4, 'cupboard'],
      ['stack6', 'bowl', 4, 'cupboard'],
    ]);
    // お椀は中に入るので、重ねたときに上がる高さは、お椀の高さより小さい
    expect(KITCHEN.shapes.bowl.nest).toBeLessThan(KITCHEN.shapes.bowl.h);
    expect(KITCHEN.shapes.plate.nest).toBe(KITCHEN.shapes.plate.h);
  });

  it('鍋1つ・フライパン1つはコンロの口（2か所）、果物3つは果物かご（3か所）、調味料のびん4本は調味料ラック（2段×3か所）', () => {
    expect(ofShape('pot')).toHaveLength(1);
    expect(ofShape('pan')).toHaveLength(1);
    expect(spotsOfKind('pan').map((sp) => [sp.id, sp.furniture])).toEqual([1, 2].map((i) => [`burner${i}`, 'stove']));
    expect(ofKind('fruit').map((it) => it.shape)).toEqual(['apple', 'orange', 'banana']);
    expect(spotsOfKind('fruit').map((sp) => [sp.id, sp.furniture])).toEqual([1, 2, 3].map((i) => [`basket${i}`, 'fruitBasket']));
    expect(ofShape('bottle')).toHaveLength(4);
    expect(spotsOfKind('spice').map((sp) => [sp.id, sp.furniture])).toEqual([1, 2, 3, 4, 5, 6].map((i) => [`spice${i}`, 'spiceRack']));
    // 置き場はこの3種類だけ。床で家具が占めるのは、食器棚とカウンター
    expect(new Set(spotsOf(KITCHEN).map((sp) => sp.kind))).toEqual(new Set(['pan', 'fruit', 'spice']));
    expect(footprints(KITCHEN)).toHaveLength(2);
  });

  it('種類の名前（「ここは◯◯の場所」に使う）', () => {
    expect(['plate', 'bowl', 'pan', 'fruit', 'spice'].map((k) => kindName(KITCHEN, k as never))).toEqual(['お皿', 'お椀', '鍋・フライパン', '果物', '調味料']);
  });

  it('最初に床に出すのは10個（お皿3・お椀1・鍋かフライパン1・果物1・びん1・ゴミ3）。山は1〜2個。床の物は家具にめり込まず、隠れる所にじかに置かない', () => {
    expect(startOf(KITCHEN)).toEqual({ plate: 3, bowl: 1, pan: 1, fruit: 1, spice: 1, trash: 3 });
    expect(KITCHEN.pile).toEqual({ count: [1, 2], share: 0.5 });
    for (let seed = 1; seed <= 30; seed++) {
      const s = initialState(KITCHEN, seed);
      expect(messCount(s)).toBe(10);
      const out = Object.keys(s.floor).filter((id) => !s.trash[id]);
      for (const [k, n] of [['plate', 3], ['bowl', 1], ['pan', 1], ['fruit', 1], ['spice', 1]] as const) expect(out.filter((id) => ofKind(k).some((it) => it.id === id))).toHaveLength(n);
      // しまってある物：お皿5枚・お椀3個は重ねる所に（入る数をこえない）、ほかは置き場に
      const stacked = Object.values(s.stacks ?? {}).flat();
      expect(stacked).toHaveLength(8);
      for (const st of stacksOf(KITCHEN)) expect(stackIds(s, st.id).length).toBeLessThanOrEqual(st.cap);
      expect(Object.keys(s.spots)).toHaveLength(9 - 3);
      for (const [id, p] of Object.entries(s.floor)) {
        const q = clampToFloor(KITCHEN, p.x, p.y, floorRadius(KITCHEN, s, id));
        expect(Math.hypot(q.x - p.x, q.y - p.y), `${seed} ${id}`).toBeLessThan(1e-6);
        if (p.z < 1e-9) expect(hiddenOnFloor(KITCHEN, p.x, p.y, floorRadius(KITCHEN, s, id)), `${seed} ${id}`).toBe(false);
      }
    }
  });

  it('同じシードなら、最初の状態は同じ。家（部屋ボタンの並び）では、キッチンは seedNo（4）でシードをずらす', () => {
    expect(initialState(KITCHEN, 5)).toEqual(initialState(KITCHEN, 5));
    const homes = makeHouse(ROOMS, 12);
    expect(homes[3]!.state).toEqual(initialState(KITCHEN, roomSeed(12, 4)));
    // 庭は前と同じ（3番目）のシードのまま（キッチン・寝室を前に入れても）
    const garden = ROOMS.find((r) => r.id === 'garden') as RoomDef;
    expect(homes[5]!.state).toEqual(initialState(garden, roomSeed(12, 3)));
  });

  it('猫が乗る家具（食器棚・調味料ラック）も、部屋の絵に入る', () => {
    const vb = roomViewBox(KITCHEN);
    const [, top] = P(0, 0, KITCHEN.size.h);
    expect(vb.y).toBeLessThan(top);
  });
});

describe('重ねるしまい方（食器棚）', () => {
  it('お皿はお皿の所、お椀はお椀の所にだけ重ねられる。ほかの物は入らない', () => {
    const s = empty();
    for (const it of KITCHEN.items) {
      const kind = KITCHEN.shapes[it.shape].kind;
      for (const st of stacksOf(KITCHEN)) expect(canPlace(KITCHEN, s, it.id, { at: 'stack', stack: st.id }).ok, `${it.id} → ${st.id}`).toBe(st.kind === kind);
    }
    // 重ねる物は、決まった置き場には入らない
    for (const sp of spotsOf(KITCHEN)) expect(canPlace(KITCHEN, s, 'plate01', { at: 'spot', spot: sp.id }).ok).toBe(false);
  });

  it('いちばん上に重なる。1つ上の物は、下の物の重ねる高さ（nest）だけ上に乗る。いっぱいなら「full」', () => {
    let s = empty();
    const ids = ['plate01', 'plate06', 'plate08', 'plate02', 'plate07'];
    for (const id of ids) {
      expect(canPlace(KITCHEN, s, id, { at: 'stack', stack: 'stack1' }).ok).toBe(true);
      s = putOnStack(KITCHEN, s, id, 'stack1');
    }
    expect(stackIds(s, 'stack1')).toEqual(ids);
    const st = stacksOf(KITCHEN)[0]!;
    ids.forEach((id, i) => {
      expect(locate(s, id)).toEqual({ at: 'stack', stack: 'stack1', index: i });
      expect(storedPose(KITCHEN, s, id)!.z).toBeCloseTo(st.z + i * KITCHEN.shapes.plate.nest!, 9);
    });
    expect(canPlace(KITCHEN, s, 'plate03', { at: 'stack', stack: 'stack1' })).toEqual({ ok: false, reason: 'full' });
    // いっぱいでも、そこに重ねてある物を同じ所に置き直すのはいい
    expect(canPlace(KITCHEN, s, 'plate07', { at: 'stack', stack: 'stack1' }).ok).toBe(true);
    // お椀は中に入る
    let b = empty();
    b = putOnStack(KITCHEN, b, 'bowl1', 'stack5');
    b = putOnStack(KITCHEN, b, 'bowl2', 'stack5');
    expect(storedPose(KITCHEN, b, 'bowl2')!.z - storedPose(KITCHEN, b, 'bowl1')!.z).toBeCloseTo(KITCHEN.shapes.bowl.nest!, 9);
  });

  it('途中の物を抜くと、上の物が下に詰まる。床に下ろしても同じ', () => {
    let s = empty();
    for (const id of ['plate01', 'plate02', 'plate03', 'plate04']) s = putOnStack(KITCHEN, s, id, 'stack2');
    const z3 = storedPose(KITCHEN, s, 'plate03')!.z;
    const lifted = liftOut(KITCHEN, s, 'plate02');
    expect(stackIds(lifted, 'stack2')).toEqual(['plate01', 'plate03', 'plate04']);
    expect(storedPose(KITCHEN, lifted, 'plate03')!.z).toBeLessThan(z3);
    const down = placeOnFloor(KITCHEN, s, 'plate02', 5, 5);
    expect(stackIds(down, 'stack2')).toEqual(['plate01', 'plate03', 'plate04']);
    expect(locate(down, 'plate02').at).toBe('floor');
    // ほかの重ねる所に移す
    const moved = putOnStack(KITCHEN, s, 'plate04', 'stack3');
    expect(stackIds(moved, 'stack2')).toEqual(['plate01', 'plate02', 'plate03']);
    expect(stackIds(moved, 'stack3')).toEqual(['plate04']);
  });

  it('重ねたお椀のつかむ箱は、下のお椀の上の端より上だけ（下のお椀の中に入っている所は見えないので）', () => {
    let s = empty();
    for (const id of ['bowl1', 'bowl2', 'bowl3']) s = putOnStack(KITCHEN, s, id, 'stack5');
    const [b1, b2, b3] = ['bowl1', 'bowl2', 'bowl3'].map((id) => boxOf(KITCHEN, s, id)!);
    expect(b2!.z0).toBeCloseTo(b1!.z1, 9);
    expect(b3!.z0).toBeCloseTo(b2!.z1, 9);
    expect(b3!.z1 - b3!.z0).toBeGreaterThan(0);
  });

  it('重ねた所は、どの物の帯をさわっても、いちばん上の物をつかむ（途中の物は取らない）', () => {
    let s = empty();
    const plates = ['plate01', 'plate02', 'plate03', 'plate04', 'plate05'];
    const bowls = ['bowl1', 'bowl2', 'bowl3', 'bowl4'];
    for (const id of plates) s = putOnStack(KITCHEN, s, id, 'stack3');
    for (const id of bowls) s = putOnStack(KITCHEN, s, id, 'stack5');
    // 前の面（x が大きい側）の、帯の真ん中
    const band = (st: RoomState, id: string) => {
      const b = boxOf(KITCHEN, st, id)!;
      return P(b.x1, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    };
    for (const [ids, top] of [[plates, 'plate05'], [bowls, 'bowl4']] as const) {
      for (const id of ids) {
        const [X, Y] = band(s, id);
        expect(pickAt(KITCHEN, s, X, Y, CONFIG.feel.pickPx, CONFIG.feel.floorFirstPx), id).toBe(top);
        expect(pickAt(KITCHEN, s, X, Y, 0), id).toBe(top);
      }
    }
    // いちばん上の物の上の面
    const t = boxOf(KITCHEN, s, 'plate05')!;
    const [X, Y] = P((t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2, t.z1);
    expect(pickAt(KITCHEN, s, X, Y, CONFIG.feel.pickPx)).toBe('plate05');
    // いちばん上を取ると、その下の物がいちばん上になる
    const s2 = liftOut(KITCHEN, s, 'plate05');
    const [X1, Y1] = band(s2, 'plate01');
    expect(pickAt(KITCHEN, s2, X1, Y1, CONFIG.feel.pickPx, CONFIG.feel.floorFirstPx)).toBe('plate04');
  });

  it('タップ2回：お皿を選んで、もうお皿が重なっている所をタップすると、選び直しにならずに、その上に重なる', () => {
    let s = empty();
    s = placeOnFloor(KITCHEN, s, 'plate01', 5, 6);
    s = placeOnFloor(KITCHEN, s, 'bowl1', 6, 7);
    for (const id of ['plate02', 'plate03']) s = putOnStack(KITCHEN, s, id, 'stack3');
    // 重なっているいちばん上のお皿の上の面をタップ
    const b = boxOf(KITCHEN, s, 'plate03')!;
    const [X, Y] = P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.z1);
    expect(pickAt(KITCHEN, s, X, Y, CONFIG.feel.pickPx, CONFIG.feel.floorFirstPx)).toBe('plate03');
    const tp = targetAt(KITCHEN, liftOut(KITCHEN, s, 'plate01'), 'plate01', X, Y, CONFIG.feel.snapPx);
    expect(tp).toMatchObject({ kind: 'stack', stack: 'stack3', ok: true });
    expect(placesOnTap(tp)).toBe(true);
    // 合わない物（お椀）を選んでいたら置かない（タップしたお皿を選び直す）
    const tb = targetAt(KITCHEN, liftOut(KITCHEN, s, 'bowl1'), 'bowl1', X, Y, CONFIG.feel.snapPx);
    expect(tb).toMatchObject({ kind: 'stack', ok: false, why: 'kind' });
    expect(placesOnTap(tb)).toBe(false);
    // いっぱいなら置かない
    for (const id of ['plate04', 'plate05', 'plate06']) s = putOnStack(KITCHEN, s, id, 'stack3');
    const tf = targetAt(KITCHEN, liftOut(KITCHEN, s, 'plate01'), 'plate01', X, Y, CONFIG.feel.snapPx);
    expect(tf).toMatchObject({ kind: 'stack', ok: false, why: 'full' });
    expect(placesOnTap(tf)).toBe(false);
  });

  it('重ねる所の真ん中で離すと、そこに重なる。種類がちがうと「kind」、いっぱいだと「full」（その前の床に落ちる）', () => {
    let s = empty();
    s = placeOnFloor(KITCHEN, s, 'plate01', 5, 6);
    s = placeOnFloor(KITCHEN, s, 'bowl1', 6, 7);
    const st = stacksOf(KITCHEN)[0]!;
    const q = spotQuad(st);
    const [X, Y] = [(q[0]![0] + q[2]![0]) / 2, (q[0]![1] + q[2]![1]) / 2];
    const tp = targetAt(KITCHEN, liftOut(KITCHEN, s, 'plate01'), 'plate01', X, Y, CONFIG.feel.snapPx);
    expect(tp).toMatchObject({ kind: 'stack', stack: st.id, ok: true });
    const tb = targetAt(KITCHEN, liftOut(KITCHEN, s, 'bowl1'), 'bowl1', X, Y, CONFIG.feel.snapPx);
    expect(tb).toMatchObject({ kind: 'stack', stack: st.id, ok: false, why: 'kind' });
    if (tb.kind === 'stack') expect(tb.below.x).toBeCloseTo(st.plane, 9);
    for (const id of ['plate02', 'plate03', 'plate04', 'plate05', 'plate06']) s = putOnStack(KITCHEN, s, id, st.id);
    expect(targetAt(KITCHEN, liftOut(KITCHEN, s, 'plate01'), 'plate01', X, Y, CONFIG.feel.snapPx)).toMatchObject({ kind: 'stack', ok: false, why: 'full' });
  });

  it('コンロの口・果物かご・調味料ラックの真ん中で離すと、そこに入る', () => {
    let s = empty();
    s = placeOnFloor(KITCHEN, s, 'pot1', 5, 6);
    s = placeOnFloor(KITCHEN, s, 'banana1', 6, 6);
    s = placeOnFloor(KITCHEN, s, 'spice1', 6, 7);
    for (const [id, spot] of [['pot1', 'burner2'], ['banana1', 'basket3'], ['spice1', 'spice6']] as const) {
      const sp = spotsOf(KITCHEN).find((x) => x.id === spot)!;
      const q = spotQuad(sp);
      const [X, Y] = [(q[0]![0] + q[2]![0]) / 2, (q[0]![1] + q[2]![1]) / 2];
      expect(targetAt(KITCHEN, liftOut(KITCHEN, s, id), id, X, Y, CONFIG.feel.snapPx), id).toMatchObject({ kind: 'spot', spot, ok: true });
      expect(putInSpot(KITCHEN, s, id, spot).spots[spot]).toBe(id);
    }
  });
});

describe('キッチンの猫と鳥', () => {
  it('猫は、食器棚・コンロ・果物かご・調味料ラックのうち3つに乗る。食器棚では、重ねてあるいちばん上の物から落とす', () => {
    const s = cleanRoom(3, KITCHEN);
    const seen = new Set<string>();
    let fromCupboard = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const plan = planMess(KITCHEN, s, 1000, createRng(seed), CONFIG.cat)!;
      expect(plan.stops).toHaveLength(3);
      for (const st of plan.stops) {
        seen.add(st.furniture);
        expect(['cupboard', 'stove', 'fruitBasket', 'spiceRack']).toContain(st.furniture);
      }
      // 手順の順に落としていくと、食器棚から落とす物は、そのときいちばん上
      let cur = s;
      for (const st of plan.steps) {
        if (st.from.at === 'stack') {
          fromCupboard++;
          const ids = stackIds(cur, st.from.stack);
          expect(ids[ids.length - 1], `${seed} ${st.id}`).toBe(st.id);
        }
        cur = placeOnFloor(KITCHEN, cur, st.id, st.to.x, st.to.y, st.to.turn);
        const q = clampToFloor(KITCHEN, st.to.x, st.to.y, floorRadius(KITCHEN, s, st.id));
        expect(Math.hypot(q.x - st.to.x, q.y - st.to.y)).toBeLessThan(1e-6);
      }
    }
    expect(seen).toEqual(new Set(['cupboard', 'stove', 'fruitBasket', 'spiceRack']));
    expect(fromCupboard).toBeGreaterThan(0);
  });

  it('猫が乗る所は、カウンターなら天板の上、調味料ラックなら上の板の上、食器棚なら上の面', () => {
    const s = cleanRoom(3, KITCHEN);
    const { cupboard: cb, counter: co, spiceRack: sr } = KITCHEN;
    const tops: Record<string, number> = { cupboard: cb.height, stove: co.height, fruitBasket: co.height, spiceRack: sr.z + sr.rows * (sr.board + sr.gap) + sr.board };
    for (let seed = 1; seed <= 30; seed++) {
      const plan = planMess(KITCHEN, s, 0, createRng(seed), CONFIG.cat)!;
      for (const st of plan.stops) expect(st.spot.z, st.furniture).toBeCloseTo(tops[st.furniture]!, 9);
    }
  });

  it('家の中で猫が来ると、食器棚のいちばん上から落ちる。つまんでいる物がある重ねる所からは落とさない', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const h = { ...makeHome(KITCHEN, seed), state: cleanRoom(seed, KITCHEN) };
      callNow(h, 0, { ...cfg, who: 'cat' }, null);
      expect(h.visit.mode).toBe('cat');
      if (h.visit.mode !== 'cat') continue;
      const before = h.state;
      const plan = h.visit.plan;
      tickHome(h, plan.end + 1, cfg, null);
      for (const st of plan.steps) expect(locate(h.state, st.id).at, `${seed} ${st.id}`).toBe('floor');
      for (const st of stacksOf(KITCHEN)) {
        const left = stackIds(h.state, st.id);
        expect(stackIds(before, st.id).slice(0, left.length)).toEqual(left);
      }
    }
    // つまんでいる物がある重ねる所
    const s = cleanRoom(4, KITCHEN);
    const busy = stackIds(s, 'stack1')[0]!;
    for (let seed = 1; seed <= 30; seed++) {
      const plan = planMess(KITCHEN, s, 0, createRng(seed), CONFIG.cat, busy)!;
      for (const st of plan.steps) if (st.from.at === 'stack') expect(st.from.stack).not.toBe('stack1');
    }
  });

  it('鳥は、キッチンの床の、隠れない所にゴミを置く', () => {
    const s = cleanRoom(3, KITCHEN);
    for (let seed = 1; seed <= 40; seed++) {
      const plan = planBird(KITCHEN, s, 0, createRng(seed), CONFIG.bird, 'b');
      for (const st of plan.steps) expect(hiddenOnFloor(KITCHEN, st.to.x, st.to.y, st.trash.r)).toBe(false);
    }
  });
});

describe('キッチンの定義のチェック', () => {
  const broken = (f: (r: RoomDef) => void) => {
    const r = JSON.parse(JSON.stringify(KITCHEN)) as RoomDef;
    f(r);
    return checkRoom(r);
  };

  it('重ねる所に入りきらない・重ねると段にぶつかる・家具がないなどを知らせる', () => {
    expect(broken((r) => r.items.push({ id: 'plate11', shape: 'plate', color: '#336699' }, ...Array.from({ length: 12 }, (_, i) => ({ id: `plate${20 + i}`, shape: 'plate' as const, color: '#336699' }))))).toContain('お皿が食器棚に入りきらない');
    expect(broken((r) => (r.cupboard!.levels[2]!.cap = 9))).toContain('食器棚の3段目に、お椀を9個重ねると入らない');
    expect(broken((r) => delete r.cupboard)).toContain('お皿があるのに食器棚がない');
    expect(broken((r) => delete r.counter)).toEqual(expect.arrayContaining(['鍋・フライパンがあるのにコンロがない', '果物があるのに果物かごがない']));
    expect(broken((r) => delete r.spiceRack)).toContain('調味料のびんがあるのに調味料ラックがない');
    expect(broken((r) => (r.spiceRack!.z = 1.9))).toContain('カウンターに乗った猫が調味料ラックにぶつかる');
    expect(broken((r) => (r.counter!.basket.x0 = 3.0))).toContain('コンロと果物かごが重なっている');
    expect(broken((r) => (r.seedNo = -1))).toContain('シードをずらす番号（seedNo）は0以上の整数にする');
  });
});
