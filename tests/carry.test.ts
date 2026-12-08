import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { guestId, guestOwner, itemOf, LIVING, parseGuest, ROOMS, shapeOf, spotsOf } from '../src/data/room';
import { checkState, checkVisit, fromSave, toSave, type SaveData } from '../src/save';
import { awayCount, callNow, carryable, fixAway, makeHome, makeHouse, runSteps, sendHome, tickHome, type Home, type HouseCtx } from '../src/state/house';
import { canPlace, guestsOf, homeDest, isClean, isGuest, liftOut, locate, makeBed, messCount, placeOnFloor, putAway, throwAway, type PlaceCheck } from '../src/state/room';
import type { VisitConfig } from '../src/state/visit';
import type { RoomDef } from '../src/types';
import { project } from '../src/iso/project';
import { pickAt, targetAt } from '../src/view/targets';
import { cleanRoom } from './helpers';

const room = (id: string) => ROOMS.find((r) => r.id === id) as RoomDef;
const KIDS = room('kids');
const STUDY = room('study');
const KITCHEN = room('kitchen');
const BEDROOM = room('bedroom');

/** 持ってくる設定（いつも持ってくる。上限はふだんどおり） */
const carry = { ...CONFIG.cat.carry, chance: 1 };
const cfg: VisitConfig = { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird, wind: CONFIG.wind, carry };

/** 6部屋とも片付けた家 */
function cleanHouse(seed: number): Home[] {
  return ROOMS.map((r) => ({ ...makeHome(r, seed), state: cleanRoom(seed, r) }));
}

/** 猫の計画の終わりまで、50ms ごとに時間を進める */
function finishVisit(h: Home, from: number, ctx: HouseCtx): void {
  const v = h.visit;
  const end = v.mode === 'cat' || v.mode === 'bird' || v.mode === 'wind' ? v.plan.end : from;
  for (let t = from; t <= end + 50; t += 50) tickHome(h, t, cfg, null, ctx);
}

/** 猫・鳥（庭は風）が来ているところか */
function isVisitingNow(h: Home): boolean {
  return h.visit.mode === 'cat' || h.visit.mode === 'bird' || h.visit.mode === 'wind';
}

/** 部屋 h を全部片付ける（よその部屋の物は持ち主の部屋へ、ゴミは捨てて、物は空いている所へ。布団も整えて、水たまりも消す） */
function tidy(homes: readonly Home[], h: Home): void {
  for (const gid of guestsOf(h.state)) sendHome(homes, h, gid);
  for (const id of Object.keys(h.state.floor)) {
    if (h.state.trash[id]) h.state = throwAway(h.room, h.state, id);
    else h.state = putAway(h.room, liftOut(h.room, h.state, id), id);
  }
  h.state = makeBed(h.state);
  if (h.state.spills) h.state = { ...h.state, spills: {} };
}

/** 家じゅうで、どの物もちょうど1か所にある（持ち主の部屋か、よその部屋の床に） */
function expectEachOnce(homes: readonly Home[], label = ''): void {
  for (const h of homes)
    for (const it of h.room.items) {
      const here = locate(h.state, it.id).at === 'gone' ? 0 : 1;
      const away = homes.filter((o) => guestId(h.room.id, it.id) in o.state.floor).length;
      expect(here + away, `${label} ${h.room.id}/${it.id}`).toBe(1);
    }
}

describe('部屋をまたいで散らかる（猫がほかの部屋の物を持ってくる）', () => {
  it('よその部屋の物の id から、持ち主の部屋と形・色を引ける', () => {
    const gid = guestId('kids', 'ball1');
    expect(gid).toBe('kids/ball1');
    expect(parseGuest(gid)).toEqual({ owner: 'kids', id: 'ball1' });
    expect(parseGuest('ball1')).toBeNull();
    expect(parseGuest('trash3')).toBeNull();
    expect(guestOwner(gid)).toBe(KIDS);
    expect(itemOf(LIVING, gid)).toEqual(itemOf(KIDS, 'ball1'));
    expect(shapeOf(STUDY, gid)?.kind).toBe('toy');
    // 自分の部屋の印がついた id・家にない部屋・ない物は、何でもない
    expect(itemOf(KIDS, gid)).toBeUndefined();
    expect(itemOf(LIVING, 'attic/ball1')).toBeUndefined();
    expect(itemOf(LIVING, 'kids/nothing')).toBeUndefined();
    expect(isGuest(gid)).toBe(true);
    expect(isGuest('ball1')).toBe(false);
    // どの部屋の物の id にも「/」はない
    for (const r of ROOMS) for (const it of r.items) expect(it.id.includes('/')).toBe(false);
  });

  it('よその部屋の物は、置いてある部屋の家具にはしまえない（同じ種類の家具があっても）。床には置ける', () => {
    const s0 = cleanRoom(3, LIVING);
    const gid = guestId('kids', 'ball1');
    // 空いているおもちゃ棚のマスを作る
    const toySpot = spotsOf(LIVING).find((sp) => sp.kind === 'toy' && s0.spots[sp.id])!;
    const s = placeOnFloor(LIVING, liftOut(LIVING, s0, s0.spots[toySpot.id]!), gid, 3.5, 4.5);
    expect(locate(s, gid).at).toBe('floor');
    expect(canPlace(LIVING, s, gid, { at: 'spot', spot: toySpot.id })).toEqual<PlaceCheck>({ ok: false, reason: 'away' });
    expect(canPlace(LIVING, s, gid, { at: 'shelf', level: 0 })).toEqual<PlaceCheck>({ ok: false, reason: 'away' });
    expect(homeDest(LIVING, s, gid)).toBeNull();
    // 散らかっている数に入る（戻すまで、きれいにならない）
    expect(messCount(s)).toBe(1);
    expect(isClean(s)).toBe(false);
    expect(guestsOf(s)).toEqual([gid]);
    // おもちゃ棚の空いたマスで離しても「これは子ども部屋の物」（away）
    const [X, Y] = project(toySpot.x, toySpot.y, toySpot.z + 0.25);
    const t = targetAt(LIVING, s, gid, X, Y, 20);
    expect(t.kind === 'spot' && !t.ok && t.why).toBe('away');
    // つかめる
    const p = s.floor[gid]!;
    const [gx, gy] = project(p.x, p.y, p.z + 0.2);
    expect(pickAt(LIVING, s, gx, gy, 8)).toBe(gid);
  });

  it('猫が来ると、ほかの部屋にしまってある物を1個持ってきて、最初に乗った家具の前に落とす（持ち主の部屋からはなくなる）', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const homes = cleanHouse(seed);
      const study = homes[2]!;
      const ctx: HouseCtx = { homes, viewing: homes[0]! };
      expect(callNow(study, 1000, { ...cfg, who: 'cat' }, null, ctx)).toBe(true);
      const v = study.visit;
      if (v.mode !== 'cat') throw new Error('猫が来ない');
      const c = v.plan.carry!;
      expect(c).toBeDefined();
      // 見ている部屋（リビング）・庭・自分の部屋からは持っていかない。持ってくるのは小さい物だけ
      expect(['kids', 'kitchen', 'bedroom']).toContain(c.room);
      const src = homes.find((h) => h.room.id === c.room)!;
      expect(CONFIG.cat.carry.shapes).toContain(itemOf(src.room, c.id)!.shape);
      // 最初の家具に飛び乗ったあと
      const first = v.plan.stops[0]!;
      expect(c.at).toBe(first.jumpAt + CONFIG.cat.jumpMs + CONFIG.cat.carry.dropMs);
      // 落とす前は、まだ持ち主の部屋の家具にある
      expect(runSteps(study, c.at - 1, null, ctx)).toEqual([]);
      expect(['shelf', 'spot', 'stack', 'rail']).toContain(locate(src.state, c.id).at);
      const falls = runSteps(study, c.at, null, ctx);
      const gid = guestId(c.room, c.id);
      expect(falls.find((f) => f.carried)?.id).toBe(gid);
      expect(locate(src.state, c.id).at).toBe('gone');
      expect(study.state.floor[gid]).toMatchObject({ x: c.to.x, y: c.to.y });
      // 持っていかれた部屋は、きれいなまま（棚に空きができるだけ）
      expect(isClean(src.state)).toBe(true);
      finishVisit(study, c.at, ctx);
      expect(guestsOf(study.state)).toEqual([gid]);
      expectEachOnce(homes, `seed${seed}`);
      // 保存のチェックも通る
      expect(checkVisit(JSON.parse(JSON.stringify(v)))).toBe(true);
    }
  });

  it('見ている部屋からは持っていかない（計画したあとで見る部屋が変わっても）', () => {
    const homes = cleanHouse(7);
    const living = homes[0]!;
    // 子ども部屋を見ているあいだ、リビングに何度も猫を呼ぶ
    for (let k = 0; k < 20; k++) {
      const ctx: HouseCtx = { homes, viewing: homes[1]! };
      const t = 1000 + k * 60_000;
      callNow(living, t, { ...cfg, who: 'cat' }, null, ctx);
      const v = living.visit;
      if (v.mode === 'cat' && v.plan.carry) expect(v.plan.carry.room).not.toBe('kids');
      finishVisit(living, t, ctx);
      // 戻しておく（上限に当たらないように）
      for (const gid of guestsOf(living.state)) sendHome(homes, living, gid);
    }
    // 計画したあとで、持ち主の部屋を見たら、持ってこない
    const fresh = cleanHouse(8);
    const study = fresh[2]!;
    callNow(study, 1000, { ...cfg, who: 'cat' }, null, { homes: fresh, viewing: fresh[0]! });
    const v = study.visit;
    if (v.mode !== 'cat' || !v.plan.carry) throw new Error('持ってこない');
    const src = fresh.find((h) => h.room.id === v.plan.carry!.room)!;
    const before = src.state;
    const falls = runSteps(study, v.plan.carry.at, null, { homes: fresh, viewing: src });
    expect(falls.some((f) => f.carried)).toBe(false);
    expect(src.state).toBe(before);
    expect(guestsOf(study.state)).toEqual([]);
  });

  it('持ってくるのは家具にしまってある物だけ（床の物・もうしまっていない物は持っていかない）', () => {
    const homes = makeHouse(ROOMS, 9);
    for (const h of homes) {
      const ctx: HouseCtx = { homes, viewing: null };
      for (const c of carryable(h, ctx, carry)) {
        expect(['shelf', 'spot', 'stack', 'rail']).toContain(locate(c.home.state, c.id).at);
        expect(c.home).not.toBe(h);
        expect(c.home.room.outdoor).toBeUndefined();
      }
    }
    // 計画のあと、持ち主が床に下ろしていたら、持ってこない
    const clean = cleanHouse(10);
    const study = clean[2]!;
    callNow(study, 1000, { ...cfg, who: 'cat' }, null, { homes: clean, viewing: clean[0]! });
    const v = study.visit;
    if (v.mode !== 'cat' || !v.plan.carry) throw new Error('持ってこない');
    const src = clean.find((h) => h.room.id === v.plan.carry!.room)!;
    src.state = placeOnFloor(src.room, src.state, v.plan.carry.id, 3.5, 4.5);
    expect(runSteps(study, v.plan.carry.at, null, { homes: clean, viewing: clean[0]! }).some((f) => f.carried)).toBe(false);
    expect(locate(src.state, v.plan.carry.id).at).toBe('floor');
  });

  it('同じ種類の物がもともとある部屋には持ってこない（リビングと子ども部屋のあいだで、ボール・積み木・ミニカー・くつしたは運ばない）', () => {
    const homes = cleanHouse(20);
    const shape = (h: Home, id: string) => itemOf(h.room, id)?.shape;
    for (const h of homes) {
      if (h.room.outdoor) continue;
      const own = new Set(h.room.items.map((it) => it.shape));
      const cands = carryable(h, { homes, viewing: null }, carry);
      for (const c of cands) expect(own.has(shape(c.home, c.id)!), `${c.home.room.id}/${c.id} → ${h.room.id}`).toBe(false);
      // ほかの部屋から持ってこられる物は、まだある
      expect(cands.length, h.room.id).toBeGreaterThan(0);
    }
    const living = homes[0]!;
    const kids = homes[1]!;
    for (const c of carryable(living, { homes, viewing: null }, carry)) expect(c.home).not.toBe(kids);
    for (const c of carryable(kids, { homes, viewing: null }, carry)) expect(c.home).not.toBe(living);
    // 書斎には、リビングのボールも子ども部屋のボールも持ってこられる
    const study = homes[2]!;
    const owners = new Set(carryable(study, { homes, viewing: null }, carry).filter((c) => shape(c.home, c.id) === 'ball').map((c) => c.home.room.id));
    expect(owners).toEqual(new Set(['living', 'kids']));
  });

  it('ほかの部屋から来た同じ種類の物がもう出ている部屋には、別の部屋のその種類の物を持ってこない（同じ持ち主の物なら持ってくる）', () => {
    const homes = cleanHouse(21);
    const [living, kids, study] = homes as [Home, Home, Home];
    const ball = kids.room.items.find((it) => it.shape === 'ball')!.id;
    kids.state = liftOut(kids.room, kids.state, ball);
    study.state = placeOnFloor(study.room, study.state, guestId('kids', ball), 2, 4);
    const balls = carryable(study, { homes, viewing: null }, carry).filter((c) => itemOf(c.home.room, c.id)?.shape === 'ball');
    expect(balls.length).toBeGreaterThan(0);
    for (const c of balls) expect(c.home).toBe(kids);
    // ほかの種類は、リビングからも持ってこられる
    expect(carryable(study, { homes, viewing: null }, carry).some((c) => c.home === living)).toBe(true);
  });

  it('家全体で30分進めても、同じ種類の物がもともとある部屋に、よその部屋の物が来ない。同じ部屋に、同じ種類のちがう部屋の物が並ばない', () => {
    // 見る部屋を1分ごとに変えて、見ている部屋を10秒ごとに全部片付ける（よその部屋の物も戻す）。持ってくる割合はふだんどおり
    const play: VisitConfig = { ...cfg, carry: CONFIG.cat.carry };
    let carried = 0;
    for (const seed of [1, 2, 3]) {
      const homes = makeHouse(ROOMS, seed);
      for (const h of homes) h.state = cleanRoom(seed, h.room);
      let before = new Set<string>();
      for (let t = 0; t <= 30 * 60_000; t += 250) {
        const viewing = homes[Math.floor(t / 60_000) % 5]!;
        const ctx: HouseCtx = { homes, viewing };
        for (const h of homes) tickHome(h, t, play, null, ctx);
        const now = new Set<string>();
        for (const h of homes) {
          const shapes = new Map<string, string>();
          for (const gid of guestsOf(h.state)) {
            now.add(`${h.room.id}:${gid}`);
            const sh = itemOf(h.room, gid)!.shape;
            expect(h.room.items.some((it) => it.shape === sh), `${seed} ${t} ${h.room.id} ${gid}`).toBe(false);
            const owner = parseGuest(gid)!.owner;
            expect(shapes.get(sh) ?? owner, `${seed} ${t} ${h.room.id} ${gid}`).toBe(owner);
            shapes.set(sh, owner);
          }
        }
        for (const k of now) if (!before.has(k)) carried++;
        before = now;
        if (t % 10_000 === 0 && !isVisitingNow(viewing)) tidy(homes, viewing);
      }
    }
    // 持ってくるのが、ちゃんと起きている
    expect(carried).toBeGreaterThan(30);
  });

  it('庭には持ってこないし、庭の物も持っていかない。chance が 0 なら持ってこない', () => {
    const homes = cleanHouse(11);
    const garden = homes[5]!;
    for (let k = 0; k < 10; k++) {
      const t = 1000 + k * 60_000;
      callNow(garden, t, { ...cfg, who: 'cat' }, null, { homes, viewing: homes[0]! });
      const v = garden.visit;
      expect(v.mode === 'cat' && v.plan.carry).toBeFalsy();
      finishVisit(garden, t, { homes, viewing: homes[0]! });
    }
    expect(guestsOf(garden.state)).toEqual([]);
    for (const h of homes) for (const c of carryable(h, { homes, viewing: null }, carry)) expect(c.home).not.toBe(garden);

    const quiet = cleanHouse(12);
    callNow(quiet[2]!, 1000, { ...cfg, who: 'cat', carry: { ...carry, chance: 0 } }, null, { homes: quiet, viewing: null });
    const v = quiet[2]!.visit;
    expect(v.mode === 'cat' && v.plan.carry).toBeFalsy();
  });

  it('よその部屋に出ている物が家じゅうで上限になったら、もう持ってこない', () => {
    const homes = cleanHouse(13);
    const ctx: HouseCtx = { homes, viewing: null };
    const study = homes[2]!;
    for (let k = 0; k < 10; k++) {
      const t = 1000 + k * 60_000;
      callNow(study, t, { ...cfg, who: 'cat' }, null, ctx);
      finishVisit(study, t, ctx);
      expect(awayCount(homes)).toBeLessThanOrEqual(CONFIG.cat.carry.max);
    }
    expect(awayCount(homes)).toBe(CONFIG.cat.carry.max);
    expectEachOnce(homes);
  });

  it('持ち主の部屋のボタンへ持っていくと、持ち主の部屋の空いている所にしまわれる', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const homes = cleanHouse(seed);
      const ctx: HouseCtx = { homes, viewing: null };
      const study = homes[2]!;
      // 何回か呼んで、いろいろな物を持ってこさせる
      for (let k = 0; k < 3; k++) {
        const t = 1000 + k * 60_000;
        callNow(study, t, { ...cfg, who: 'cat' }, null, ctx);
        finishVisit(study, t, ctx);
      }
      const guests = guestsOf(study.state);
      expect(guests.length).toBeGreaterThan(0);
      for (const gid of guests) {
        const { owner, id } = parseGuest(gid)!;
        const n = messCount(study.state);
        const back = sendHome(homes, study, gid)!;
        expect(back.room.id).toBe(owner);
        expect(['shelf', 'spot', 'stack', 'rail']).toContain(locate(back.state, id).at);
        expect(isClean(back.state)).toBe(true);
        expect(messCount(study.state)).toBe(n - 1);
        expect(gid in study.state.floor).toBe(false);
      }
      expectEachOnce(homes);
      for (const h of homes) expect(checkState(h.room, JSON.parse(JSON.stringify(h.state))), h.room.id).toEqual([]);
      // 床にない物・よその部屋の物でない物は、戻さない
      expect(sendHome(homes, study, guests[0]!)).toBeNull();
      const own = Object.keys(homes[0]!.state.floor)[0];
      if (own) expect(sendHome(homes, homes[0]!, own)).toBeNull();
    }
  });

  it('戻したときのしまい方：本はいちばん空いている段のはし、置き場は空いている所、お皿はいちばん少ない所、洋服は棒のはし。広げた服はたたむ', () => {
    const lv = cleanRoom(2, LIVING);
    // 本：段から1冊抜いて戻す
    const book = lv.levels[1]![0]!;
    const noBook = liftOut(LIVING, lv, book);
    const d = homeDest(LIVING, noBook, book);
    const most = Math.min(...noBook.levels.map((row) => row.length));
    expect(d?.at === 'shelf' && noBook.levels[d.level]!.length).toBe(most);
    const back = putAway(LIVING, noBook, book);
    const row = d?.at === 'shelf' ? back.levels[d.level]! : [];
    expect(row[row.length - 1]).toBe(book);
    // 広げてあった服（くつした）も、たたんでしまう
    const socks = LIVING.items.find((it) => it.shape === 'socks')!.id;
    const spread = placeOnFloor(LIVING, lv, socks, 3, 4, false, true);
    const out = liftOut(LIVING, spread, socks);
    const put = putAway(LIVING, out, socks);
    expect(locate(put, socks).at).toBe('spot');
    expect(put.spread?.[socks]).toBeUndefined();
    // お皿：重ねる所のうち、いちばん少ない所
    const kt = cleanRoom(2, KITCHEN);
    const plate = KITCHEN.items.find((it) => it.shape === 'plate')!.id;
    const noPlate = liftOut(KITCHEN, kt, plate);
    const pd = homeDest(KITCHEN, noPlate, plate);
    expect(pd?.at).toBe('stack');
    // 洋服：棒の手前のはし
    const bd = cleanRoom(2, BEDROOM);
    const dress = bd.rail![0]!;
    const noDress = liftOut(BEDROOM, bd, dress);
    const hung = putAway(BEDROOM, noDress, dress);
    expect(hung.rail![hung.rail!.length - 1]).toBe(dress);
  });

  it('家全体で30分進めても、どの物もちょうど1か所で、保存のチェックも通る', () => {
    for (const seed of [21, 22, 23]) {
      const homes = makeHouse(ROOMS, seed);
      // ときどき片付ける（よその部屋の物は戻す・ゴミは捨てない）
      for (let t = 0; t <= 30 * 60_000; t += 100) {
        const ctx: HouseCtx = { homes, viewing: homes[Math.floor(t / 300_000) % homes.length]! };
        for (const h of homes) tickHome(h, t, cfg, null, ctx);
        if (t % 120_000 === 0) for (const h of homes) for (const gid of guestsOf(h.state).slice(0, 1)) sendHome(homes, h, gid);
      }
      expectEachOnce(homes, `seed${seed}`);
      const data = JSON.parse(JSON.stringify(toSave(homes, homes[0]!, seed, 0))) as SaveData;
      const r = fromSave(data, ROOMS, 0)!;
      expect(r.reset).toEqual([]);
      expect(r.homes.map((h) => h.state)).toEqual(homes.map((h) => h.state));
    }
  });
});

describe('よその部屋の物の保存', () => {
  /** 書斎に、子ども部屋のボールを持ってこさせた家 */
  function withGuest(seed: number) {
    const homes = cleanHouse(seed);
    const kids = homes[1]!;
    const study = homes[2]!;
    const ball = kids.state.spots[spotsOf(KIDS).find((sp) => sp.kind === 'toy' && kids.state.spots[sp.id])!.id]!;
    kids.state = liftOut(KIDS, kids.state, ball);
    study.state = placeOnFloor(STUDY, study.state, guestId('kids', ball), 3.5, 4.5, false, false);
    return { homes, kids, study, ball, gid: guestId('kids', ball) };
  }

  it('保存して読み込むと、よその部屋の物も、持ってくる乱数の続きもそのまま', () => {
    const { homes, study, gid } = withGuest(3);
    homes[2]!.carryRng();
    const data = JSON.parse(JSON.stringify(toSave(homes, study, 3, 0))) as SaveData;
    const r = fromSave(data, ROOMS, 0)!;
    expect(r.reset).toEqual([]);
    expect(r.homes.map((h) => h.state)).toEqual(homes.map((h) => h.state));
    expect(gid in r.homes[2]!.state.floor).toBe(true);
    expect(r.homes.map((h) => h.carryRng.state())).toEqual(homes.map((h) => h.carryRng.state()));
  });

  it('前の保存（持ってくる乱数がない）も読める', () => {
    const homes = makeHouse(ROOMS, 4);
    const data = JSON.parse(JSON.stringify(toSave(homes, homes[0]!, 4, 0))) as SaveData;
    for (const h of Object.values(data.homes)) delete (h as { carry?: number }).carry;
    const r = fromSave(data, ROOMS, 0)!;
    expect(r.reset).toEqual([]);
    expect(r.homes.map((h) => h.carryRng.state())).toEqual(homes.map((h) => h.carryRng.state()));
  });

  it('持ち主の部屋にもう物があるのに、よその部屋の床にもある保存は、持ち主の部屋を作り直す（ダブらない）', () => {
    const { homes, study, ball, gid } = withGuest(5);
    const data = JSON.parse(JSON.stringify(toSave(homes, study, 5, 0))) as SaveData;
    // 子ども部屋の保存に、ボールを戻してしまう（書斎の床にもある）
    const ks = data.homes.kids!.state;
    const spot = spotsOf(KIDS).find((sp) => sp.kind === 'toy' && !ks.spots[sp.id])!.id;
    ks.spots[spot] = ball;
    expect(checkState(KIDS, ks, new Set([ball])).length).toBeGreaterThan(0);
    const r = fromSave(data, ROOMS, 0)!;
    expect(r.reset.map((x) => x.id)).toEqual(['kids']);
    // 子ども部屋は最初から（ボールもある）。書斎の床のボールは消える
    expect(gid in r.homes[2]!.state.floor).toBe(false);
    expectEachOnce(r.homes);
  });

  it('よその部屋の物がある部屋を作り直したら、その物は持ち主の部屋にしまう。持ち主の部屋を作り直したら、よその部屋の床から消す', () => {
    {
      const { homes, study, ball } = withGuest(6);
      const data = JSON.parse(JSON.stringify(toSave(homes, study, 6, 0))) as SaveData;
      data.homes.study!.fp = 'changed';
      const r = fromSave(data, ROOMS, 0)!;
      expect(r.reset.map((x) => x.id)).toEqual(['study']);
      expect(locate(r.homes[1]!.state, ball).at).toBe('spot');
      expectEachOnce(r.homes);
    }
    {
      const { homes, study, gid } = withGuest(7);
      const data = JSON.parse(JSON.stringify(toSave(homes, study, 7, 0))) as SaveData;
      data.homes.kids!.fp = 'changed';
      const r = fromSave(data, ROOMS, 0)!;
      expect(r.reset.map((x) => x.id)).toEqual(['kids']);
      expect(gid in r.homes[2]!.state.floor).toBe(false);
      expectEachOnce(r.homes);
    }
    // fixAway は、そろっていれば何もしない
    const { homes } = withGuest(8);
    expect(fixAway(homes)).toBe(0);
  });

  it('よその部屋の物は、家具の中にあったらおかしい（床だけ）。持ち主の部屋が家にない物も、おかしい', () => {
    const { homes, study, gid } = withGuest(9);
    const data = JSON.parse(JSON.stringify(toSave(homes, study, 9, 0))) as SaveData;
    const ss = data.homes.study!.state;
    const empty = spotsOf(STUDY).find((sp) => !ss.spots[sp.id]);
    if (empty) {
      const broken = JSON.parse(JSON.stringify(ss)) as typeof ss;
      delete broken.floor[gid];
      broken.spots[empty.id] = gid;
      expect(checkState(STUDY, broken).length).toBeGreaterThan(0);
    }
    const ghost = JSON.parse(JSON.stringify(ss)) as typeof ss;
    ghost.floor['attic/ball1'] = { x: 3, y: 3, z: 0, turn: false };
    expect(checkState(STUDY, ghost).length).toBeGreaterThan(0);
  });
});
