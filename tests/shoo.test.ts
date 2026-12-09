import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { guestId, ROOMS } from '../src/data/room';
import { project } from '../src/iso/project';
import { createRng } from '../src/lib/rng';
import { checkVisit, fromSave, shiftVisit, toSave } from '../src/save';
import { birdPose, planBird, shooBird, windowPoint } from '../src/state/bird';
import { catPose, petCat, planMess, type MessPlan } from '../src/state/cat';
import { callNow, makeHome, runSteps, shoo, tickHome, type Home, type HouseCtx } from '../src/state/house';
import { initialState, locate } from '../src/state/room';
import { isVisiting, type VisitConfig } from '../src/state/visit';
import type { RoomDef } from '../src/types';
import { BIRD_PICTURE, CAT_PICTURE, birdHit, catHit } from '../src/view/targets';
import { cleanRoom, ROOM } from './helpers';

const room = (id: string) => ROOMS.find((r) => r.id === id) as RoomDef;
const BEDROOM = room('bedroom');
const GARDEN = room('garden');
const cat = CONFIG.cat;
const bird = CONFIG.bird;
const cfg: VisitConfig = { ...CONFIG.visit, cat, bird, wind: CONFIG.wind };

/** 6部屋とも片付けた家 */
function cleanHouse(seed: number): Home[] {
  return ROOMS.map((r) => ({ ...makeHome(r, seed), state: cleanRoom(seed, r) }));
}

/** 時刻 from から、来ているのが終わるまで 50ms ごとに進める。落ちた物の id を返す */
function finish(h: Home, from: number, ctx?: HouseCtx, c: VisitConfig = cfg): string[] {
  const ids: string[] = [];
  const v = h.visit;
  const end = isVisiting(v) ? v.plan.end : from;
  for (let t = from; t <= end + 100; t += 50) ids.push(...tickHome(h, t, c, null, ctx).falls.map((f) => f.id));
  return ids;
}

/** 片付けたリビングで、猫の計画をいくつか（シードごと） */
function catPlans(n = 40): { s: ReturnType<typeof cleanRoom>; plan: MessPlan }[] {
  const s = cleanRoom(3);
  const out: { s: ReturnType<typeof cleanRoom>; plan: MessPlan }[] = [];
  for (let seed = 1; seed <= n; seed++) {
    const plan = planMess(ROOM, s, 1000, createRng(seed), cat);
    if (plan) out.push({ s, plan });
  }
  return out;
}

describe('来ている猫をなでる', () => {
  it('なでると、まだの手順を消して、乗っている家具で petMs だけ目を細めてから、休む場所へ帰る', () => {
    for (const { plan } of catPlans()) {
      const homeAt = plan.end - cat.jumpMs;
      for (const u of [0.05, 0.3, 0.55, 0.8, 0.99]) {
        const now = Math.round(plan.start + (homeAt - plan.start) * u);
        const p = petCat(plan, now, cat)!;
        expect(p, `${u}`).not.toBeNull();
        expect(p.petAt).toBe(now);
        // 済んでいない手順は消える。済んだ手順はそのまま
        expect(p.steps).toEqual(plan.steps.filter((st) => st.at <= now));
        // 乗っている家具（飛び移っている途中なら、飛び移った先）までは、今までと同じ
        const kept = plan.stops.filter((st) => st.jumpAt <= now);
        expect(p.stops).toHaveLength(kept.length);
        const cur = p.stops[p.stops.length - 1]!;
        expect(cur.spot).toEqual(kept[kept.length - 1]!.spot);
        const land = cur.jumpAt + cat.jumpMs;
        expect(cur.leaveAt).toBe(Math.max(now, land) + cat.petMs);
        expect(p.end).toBe(cur.leaveAt + cat.jumpMs);
        // 家具の上で目を細めて、休む場所に戻る
        expect(catPose(ROOM, p, cur.leaveAt - 1, cat)).toMatchObject({ ...cur.spot, paw: false, pet: cur.leaveAt - 1 - now });
        expect(catPose(ROOM, p, p.end - 1, cat).pet).toBe(p.end - 1 - now);
        expect(catPose(ROOM, p, p.end, cat)).toMatchObject({ x: ROOM.catRest.x, y: ROOM.catRest.y, z: 0, pet: null });
        // なでる前は、今までと同じ場所にいる
        for (const t of [plan.start, (plan.start + now) / 2, now - 1].filter((t) => t >= plan.start)) {
          const a = catPose(ROOM, plan, t, cat);
          const b = catPose(ROOM, p, t, cat);
          expect([b.x, b.y, b.z]).toEqual([a.x, a.y, a.z]);
          expect(b.pet).toBeNull();
        }
        // 保存から戻せる形
        expect(checkVisit(JSON.parse(JSON.stringify({ mode: 'cat', plan: p })))).toBe(true);
      }
    }
  });

  it('飛び移っている途中になでると、飛び移った先に着いてから目を細めて、帰る', () => {
    for (const { plan } of catPlans(10)) {
      const st = plan.stops[1] ?? plan.stops[0]!;
      const now = st.jumpAt + cat.jumpMs / 2;
      const p = petCat(plan, now, cat)!;
      const cur = p.stops[p.stops.length - 1]!;
      expect(cur.spot).toEqual(st.spot);
      expect(cur.leaveAt).toBe(st.jumpAt + cat.jumpMs + cat.petMs);
      // 着くまでは、今までと同じく飛んでいる
      const a = catPose(ROOM, plan, now + 50, cat);
      const b = catPose(ROOM, p, now + 50, cat);
      expect([b.x, b.y, b.z]).toEqual([a.x, a.y, a.z]);
      expect(catPose(ROOM, p, st.jumpAt + cat.jumpMs + 10, cat)).toMatchObject(st.spot);
    }
  });

  it('休む場所へ飛び降りている途中・もうなでた・来る前・帰ったあとは、なでても何も変わらない', () => {
    for (const { plan } of catPlans(10)) {
      expect(petCat(plan, plan.end - cat.jumpMs, cat)).toBeNull();
      expect(petCat(plan, plan.end - 1, cat)).toBeNull();
      expect(petCat(plan, plan.end, cat)).toBeNull();
      expect(petCat(plan, plan.start - 1, cat)).toBeNull();
      const p = petCat(plan, plan.start + 100, cat)!;
      expect(petCat(p, plan.start + 200, cat)).toBeNull();
    }
  });

  it('なでたら、そのあとは物を落とさない（落とすはずだった物は、棚にしまったまま）', () => {
    let some = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const h = { ...makeHome(ROOM, seed), state: cleanRoom(3) };
      expect(callNow(h, 1000, { ...cfg, who: 'cat' }, null)).toBe(true);
      const v = h.visit;
      if (v.mode !== 'cat') throw new Error('猫が来ない');
      const steps = v.plan.steps;
      // 2個目を落とす少し前になでる
      const now = steps.length > 1 ? steps[1]!.at - 10 : steps[0]!.at - 10;
      // なでなければ、全部落とす
      expect(finish(h, 1000)).toHaveLength(steps.length);
      // 同じ家で、なでたとき
      const g = { ...makeHome(ROOM, seed), state: cleanRoom(3) };
      callNow(g, 1000, { ...cfg, who: 'cat' }, null);
      const fallen: string[] = [];
      for (let t = 1000; t < now; t += 50) fallen.push(...tickHome(g, t, cfg, null).falls.map((f) => f.id));
      expect(shoo(g, now, cfg)).toBe('cat');
      fallen.push(...finish(g, now));
      const dropped = steps.filter((st) => st.at <= now).map((st) => st.id);
      expect(fallen.sort()).toEqual(dropped.sort());
      for (const st of steps.filter((st) => st.at > now)) expect(locate(g.state, st.id).at, st.id).not.toBe('floor');
      // 帰ったら、来ていない（次を待つ）。散らかし具合は、落とした分だけ
      expect(isVisiting(g.visit)).toBe(false);
      expect(Object.keys(g.state.floor).sort()).toEqual(dropped.sort());
      some += steps.length - dropped.length;
    }
    expect(some).toBeGreaterThan(0);
  });

  it('ほかの部屋の物を持ってくる前になでたら、持ってこない（持ち主の部屋にしまったまま）', () => {
    const carryCfg: VisitConfig = { ...cfg, carry: { ...CONFIG.cat.carry, chance: 1 } };
    for (const seed of [1, 2, 3]) {
      const homes = cleanHouse(seed);
      const study = homes[2]!;
      const ctx: HouseCtx = { homes, viewing: homes[0]! };
      callNow(study, 1000, { ...carryCfg, who: 'cat' }, null, ctx);
      const v = study.visit;
      if (v.mode !== 'cat' || !v.plan.carry) throw new Error('持ってこない');
      const c = v.plan.carry;
      const src = homes.find((h) => h.room.id === c.room)!;
      const at = locate(src.state, c.id);
      expect(shoo(study, c.at - 1, carryCfg)).toBe('cat');
      expect(study.visit.mode === 'cat' && study.visit.plan.carry).toBeFalsy();
      finish(study, c.at - 1, ctx, carryCfg);
      expect(locate(src.state, c.id)).toEqual(at);
      expect(guestId(c.room, c.id) in study.state.floor).toBe(false);
    }
    // 持ってきたあとになでたら、持ってきた物はそのまま
    const homes = cleanHouse(4);
    const study = homes[2]!;
    const ctx: HouseCtx = { homes, viewing: homes[0]! };
    callNow(study, 1000, { ...carryCfg, who: 'cat' }, null, ctx);
    const v = study.visit;
    if (v.mode !== 'cat' || !v.plan.carry) throw new Error('持ってこない');
    const c = v.plan.carry;
    runSteps(study, c.at, null, ctx);
    expect(shoo(study, c.at + 1, carryCfg)).toBe('cat');
    finish(study, c.at + 1, ctx, carryCfg);
    expect(guestId(c.room, c.id) in study.state.floor).toBe(true);
  });

  it('寝室：ベッドに着く前になでたら、布団は乱さない', () => {
    let checked = 0;
    for (let seed = 1; seed <= 40 && checked < 5; seed++) {
      const h = { ...makeHome(BEDROOM, seed), state: cleanRoom(seed, BEDROOM) };
      callNow(h, 1000, { ...cfg, who: 'cat' }, null);
      const v = h.visit;
      if (v.mode !== 'cat' || v.plan.rumpleAt === undefined) continue;
      expect(shoo(h, v.plan.rumpleAt - 1, cfg)).toBe('cat');
      finish(h, v.plan.rumpleAt - 1);
      expect(h.state.messyBed).toBeFalsy();
      checked++;
    }
    expect(checked).toBe(5);
  });
});

describe('来ている鳥をおどろかせる', () => {
  it('タップすると、まだのゴミは置かないで、いまいる所から窓へまっすぐ帰る', () => {
    const s = cleanRoom(3);
    for (let seed = 1; seed <= 40; seed++) {
      const plan = planBird(ROOM, s, 1000, createRng(seed), bird, 'b');
      const last = plan.legs[plan.legs.length - 1]!;
      for (const u of [0.02, 0.3, 0.6, 0.95]) {
        const now = Math.round(plan.start + (last.start - plan.start) * u);
        const p = shooBird(plan, now, bird)!;
        expect(p).not.toBeNull();
        expect(p.shooAt).toBe(now);
        expect(p.steps).toEqual(plan.steps.filter((st) => st.at <= now));
        // いまの場所から、窓へ
        const a = birdPose(plan, now);
        const b = birdPose(p, now);
        expect(b.x).toBeCloseTo(a.x, 9);
        expect(b.y).toBeCloseTo(a.y, 9);
        expect(b.z).toBeCloseTo(a.z, 9);
        const flee = p.legs[p.legs.length - 1]!;
        expect(flee.start).toBe(now);
        expect(flee.to).toEqual(windowPoint(ROOM));
        expect(p.end).toBe(flee.end);
        const d = Math.hypot(flee.to.x - flee.from.x, flee.to.y - flee.from.y, flee.to.z - flee.from.z);
        expect(flee.end - flee.start).toBeCloseTo((d / bird.fleeSpeed) * 1000, 6);
        // 窓へ向かって飛ぶ。着いたら消える
        expect(birdPose(p, now + 1).right).toBe(windowPoint(ROOM).x - windowPoint(ROOM).y >= flee.from.x - flee.from.y);
        expect(birdPose(p, p.end).alpha).toBe(0);
        expect(checkVisit(JSON.parse(JSON.stringify({ mode: 'bird', plan: p })))).toBe(true);
      }
      // 出ていく途中・もうタップした・来る前は、何も変わらない
      expect(shooBird(plan, last.start, bird)).toBeNull();
      expect(shooBird(plan, plan.start - 1, bird)).toBeNull();
      expect(shooBird(shooBird(plan, plan.start + 10, bird)!, plan.start + 20, bird)).toBeNull();
    }
  });

  it('タップしたら、そのあとはゴミを置かない', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const h = { ...makeHome(ROOM, seed), state: cleanRoom(3) };
      callNow(h, 1000, { ...cfg, who: 'bird' }, null);
      const v = h.visit;
      if (v.mode !== 'bird') throw new Error('鳥が来ない');
      const now = v.plan.steps[1]!.at - 10;
      const fallen: string[] = [];
      for (let t = 1000; t < now; t += 50) fallen.push(...tickHome(h, t, cfg, null).falls.map((f) => f.id));
      expect(shoo(h, now, cfg)).toBe('bird');
      fallen.push(...finish(h, now));
      expect(fallen).toEqual([v.plan.steps[0]!.trash.id]);
      expect(Object.keys(h.state.trash)).toEqual([v.plan.steps[0]!.trash.id]);
      expect(isVisiting(h.visit)).toBe(false);
    }
  });

  it('風は止められない。来ていないときも何もしない', () => {
    const h = makeHome(GARDEN, 5);
    expect(shoo(h, 1000, cfg)).toBeNull();
    callNow(h, 1000, { ...cfg, who: 'wind' }, null);
    expect(h.visit.mode).toBe('wind');
    const before = h.visit;
    expect(shoo(h, 1500, cfg)).toBeNull();
    expect(h.visit).toBe(before);
  });
});

describe('なでた・おどろかせた途中の保存', () => {
  it('帰る途中で保存して読み込んでも、続きから（閉じていたぶん時刻をずらす）', () => {
    for (const who of ['cat', 'bird'] as const) {
      for (const seed of [1, 2, 3]) {
        const homes = ROOMS.map((r) => ({ ...makeHome(r, seed), state: initialState(r, seed) }));
        const kids = homes[1]!;
        callNow(kids, 1000, { ...cfg, who }, null);
        const v0 = kids.visit;
        if (!isVisiting(v0)) throw new Error('来ない');
        const now = 1000 + 700;
        for (let t = 1000; t <= now; t += 50) tickHome(kids, t, cfg, null);
        expect(shoo(kids, now, cfg)).toBe(who);
        const data = JSON.parse(JSON.stringify(toSave(homes, kids, seed, now + 100))) as unknown;
        const back = fromSave(data, ROOMS, 50_000);
        expect(back).not.toBeNull();
        const k2 = back!.homes[1]!;
        const dt = 50_000 - (now + 100);
        expect(k2.visit).toEqual(shiftVisit(kids.visit, dt));
        const v = k2.visit;
        if (who === 'cat') expect(v.mode === 'cat' && v.plan.petAt).toBe(now + dt);
        else expect(v.mode === 'bird' && v.plan.shooAt).toBe(now + dt);
        // どちらも同じように帰り終わる
        finish(kids, now + 100);
        finish(k2, 50_000);
        expect(k2.state).toEqual(kids.state);
      }
    }
  });
});

describe('猫・鳥にさわったか', () => {
  it('来ている猫・鳥の絵の四角の中ならさわった。tol だけ外れていても、さわった', () => {
    const c = { x: 1.2, y: 3, z: 2.5 };
    const [X, Y] = project(c.x, c.y, c.z);
    const k = CONFIG.cat.size;
    expect(catHit(c, X, Y - 10)).toBe(true);
    expect(catHit(c, X + CAT_PICTURE.x0 * k + 0.1, Y + CAT_PICTURE.y0 * k + 0.1)).toBe(true);
    expect(catHit(c, X + CAT_PICTURE.x1 * k + 3, Y)).toBe(false);
    expect(catHit(c, X + CAT_PICTURE.x1 * k + 3, Y, 4)).toBe(true);
    expect(catHit(c, X, Y + CAT_PICTURE.y1 * k + 3)).toBe(false);
    const b = { x: 3, y: 2, z: 1.8 };
    const [bx, by] = project(b.x, b.y, b.z);
    expect(birdHit(b, bx, by)).toBe(true);
    expect(birdHit(b, bx + BIRD_PICTURE.x1 + 2, by)).toBe(false);
    expect(birdHit(b, bx + BIRD_PICTURE.x1 + 2, by, 3)).toBe(true);
    expect(birdHit(b, bx, by + BIRD_PICTURE.y0 - 2)).toBe(false);
  });
});
