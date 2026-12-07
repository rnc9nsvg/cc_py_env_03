import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ROOMS, spotsOf } from '../src/data/room';
import { createRng, createSavableRng } from '../src/lib/rng';
import { checkState, checkVisit, fromSave, roomPrint, SAVE_VERSION, toSave, type SaveData } from '../src/save';
import { callNow, makeHome, makeHouse, roomSeed, tickHome, type Home } from '../src/state/house';
import { canPlace, fold, insertBook, kindOf, locate, makeBed, putInSpot, throwAway } from '../src/state/room';
import { isVisiting, type VisitConfig } from '../src/state/visit';
import type { RoomDef, RoomState } from '../src/types';
import { cleanRoom } from './helpers';

const cfg: VisitConfig = { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird, wind: CONFIG.wind };

/** 家の時間を、ms ごとに end まで進める（どの部屋も見ていない扱い） */
function run(homes: Home[], from: number, end: number, step = 100): void {
  for (let t = from; t <= end; t += step) for (const h of homes) tickHome(h, t, cfg, null);
}

/** 保存して（JSON にして戻して）、clock の時計で読み込む */
function roundTrip(homes: Home[], current: Home, seed: number, savedAt: number, clock: number, rooms: readonly RoomDef[] = ROOMS) {
  const data = JSON.parse(JSON.stringify(toSave(homes, current, seed, savedAt))) as unknown;
  return fromSave(data, rooms, clock);
}

/** 部屋の中身と、乱数の続き・猫か鳥の回数 */
function snapshot(homes: readonly Home[]) {
  return homes.map((h) => ({ state: h.state, rng: h.rng.state(), birdVisits: h.birdVisits, windVisits: h.windVisits }));
}

describe('進み具合の保存', () => {
  it('続きを保存できる乱数は、今までの乱数と同じ数が出て、state() から続きを作り直せる', () => {
    for (const seed of [1, 42, 0x5bd1e995, 123456]) {
      const a = createRng(seed);
      const b = createSavableRng(seed);
      for (let i = 0; i < 50; i++) expect(b()).toBe(a());
      const c = createSavableRng(b.state());
      for (let i = 0; i < 50; i++) expect(c()).toBe(b());
    }
  });

  it('保存して読み込むと、6部屋の中身・乱数の続き・見ていた部屋が同じになる', () => {
    const homes = makeHouse(ROOMS, 7);
    run(homes, 0, 10 * 60_000);
    // 片付けも少しする（リビングのゴミを捨てて、本をしまって、服をたたむ）
    const lv = homes[0] as Home;
    for (const id of Object.keys(lv.state.floor).slice(0, 8)) {
      const k = kindOf(lv.room, lv.state, id);
      if (k === 'trash') lv.state = throwAway(lv.room, lv.state, id);
      else if (k === 'book') {
        const level = lv.state.levels.findIndex((_, i) => canPlace(lv.room, lv.state, id, { at: 'shelf', level: i }).ok);
        if (level >= 0) lv.state = insertBook(lv.room, lv.state, id, level, 0);
      }
      else lv.state = fold(lv.room, lv.state, id);
    }
    const r = roundTrip(homes, homes[4] as Home, 7, 600_000, 600_000);
    expect(r).not.toBeNull();
    expect(r!.seed).toBe(7);
    expect(r!.room).toBe(4);
    expect(r!.reset).toEqual([]);
    expect(snapshot(r!.homes)).toEqual(snapshot(homes));
    expect(r!.homes.map((h) => h.visit)).toEqual(homes.map((h) => h.visit));
  });

  it('閉じているあいだは時間が止まる：猫か鳥が来るまでの残り時間は、開いた時計で続きから', () => {
    const h = { ...makeHome(ROOMS[2] as RoomDef, 3), state: cleanRoom(3, ROOMS[2] as RoomDef) };
    tickHome(h, 100_000, cfg, null);
    if (h.visit.mode !== 'wait') throw new Error('きれいなのに待っていない');
    const left = h.visit.at - 100_000;
    // 保存したときの時計は 100 秒、開いたときの時計は 0.5 秒（読み込み直すと、時計は 0 から）
    const r = roundTrip([h], h, 3, 100_000, 500, [h.room]);
    const v = r!.homes[0]!.visit;
    expect(v.mode).toBe('wait');
    if (v.mode === 'wait') expect(v.at - 500).toBeCloseTo(left, 6);
  });

  it('来ている途中で保存しても、開いたら続きから来て、閉じなかったときと同じ所に同じ物が落ちる', () => {
    for (const who of ['cat', 'bird', 'wind'] as const) {
      const room = (who === 'wind' ? ROOMS[5] : ROOMS[4]) as RoomDef;
      const make = () => ({ ...makeHome(room, 11), state: cleanRoom(11, room) });
      const a = make();
      callNow(a, 50_000, { ...cfg, who }, null);
      if (!isVisiting(a.visit)) throw new Error(`${who} が来ていない`);
      const { start, end, steps } = a.visit.plan;
      // 1つ目を落としたところまで進めて保存する
      const mid = Math.min(...steps.map((st) => st.at)) + 1;
      expect(mid, who).toBeLessThan(end);
      for (let t = start; t < mid; t += 50) tickHome(a, t, cfg, null);
      tickHome(a, mid, cfg, null);
      expect(a.done.size, who).toBeGreaterThan(0);
      const shift = 7_777 - mid;
      const b = roundTrip([a], a, 11, mid, 7_777, [room])!.homes[0]!;
      expect(b.done.size, who).toBe(a.done.size);
      // 閉じなかったほう（a）と、保存から開いたほう（b）を、同じだけ進める
      for (let t = mid + 50; t <= end + 30_000; t += 50) {
        tickHome(a, t, cfg, null);
        tickHome(b, t + shift, cfg, null);
      }
      expect(b.state, who).toEqual(a.state);
      expect(b.rng.state(), who).toBe(a.rng.state());
    }
  });

  it('部屋のデータが変わった部屋だけ、シードから作り直す（ほかの部屋は続きから）', () => {
    const homes = makeHouse(ROOMS, 9);
    run(homes, 0, 5 * 60_000);
    // 子ども部屋のデータを変えたことにする
    const kids = { ...(ROOMS[1] as RoomDef), maxMess: 99 };
    const rooms = ROOMS.map((r) => (r.id === 'kids' ? kids : r));
    expect(roomPrint(kids)).not.toBe(roomPrint(ROOMS[1] as RoomDef));
    const r = roundTrip(homes, homes[0] as Home, 9, 300_000, 0, rooms)!;
    expect(r.reset.map((x) => x.id)).toEqual(['kids']);
    expect(r.homes[1]!.state).toEqual(makeHome(kids, roomSeed(9, kids.seedNo)).state);
    for (const i of [0, 2, 3, 4, 5]) expect(r.homes[i]!.state).toEqual(homes[i]!.state);
  });

  it('物の形（data/shapes.json）が変わったら、どの部屋も最初から', () => {
    const homes = makeHouse(ROOMS, 9);
    const rooms = ROOMS.map((r) => ({ ...r, shapes: { ...r.shapes, book: { ...r.shapes.book, w: r.shapes.book.w + 0.01 } } }));
    expect(roundTrip(homes, homes[0] as Home, 9, 0, 0, rooms)!.reset.length).toBe(ROOMS.length);
  });

  it('部屋のファイルの説明書き（"_" で始まる所）を変えただけなら、作り直さない', () => {
    const r = ROOMS[0] as RoomDef;
    expect(roomPrint({ ...r, _comment: 'メモを変えた' } as RoomDef)).toBe(roomPrint(r));
  });

  it('保存になかった部屋（あとから足した部屋）は、知らせずに最初から', () => {
    const homes = makeHouse(ROOMS.slice(0, 5), 4);
    const r = roundTrip(homes, homes[0] as Home, 4, 0, 0)!;
    expect(r.reset).toEqual([]);
    expect(r.homes[5]!.state).toEqual(makeHome(ROOMS[5] as RoomDef, roomSeed(4, (ROOMS[5] as RoomDef).seedNo)).state);
  });

  it('版がちがう・こわれた保存は使わない（null）', () => {
    const homes = makeHouse(ROOMS, 4);
    const ok = JSON.parse(JSON.stringify(toSave(homes, homes[0] as Home, 4, 0))) as SaveData;
    expect(fromSave(ok, ROOMS, 0)).not.toBeNull();
    for (const bad of [null, 1, 'x', [], {}, { ...ok, v: SAVE_VERSION + 1 }, { ...ok, seed: 0 }, { ...ok, seed: 1.5 }, { ...ok, clock: 'a' }, { ...ok, homes: [] }, { ...ok, room: 3 }])
      expect(fromSave(bad, ROOMS, 0)).toBeNull();
  });

  it('見ていた部屋が今の家にないときは、いちばん最初の部屋', () => {
    const homes = makeHouse(ROOMS, 4);
    const data = { ...toSave(homes, homes[3] as Home, 4, 0), room: 'attic' };
    expect(fromSave(data, ROOMS, 0)!.room).toBe(0);
  });

  it('中身がおかしい部屋は、その部屋だけ作り直す', () => {
    const homes = makeHouse(ROOMS, 6);
    const base = JSON.parse(JSON.stringify(toSave(homes, homes[0] as Home, 6, 0))) as SaveData;
    const lv = base.homes.living!.state;
    const book = lv.levels[0]![0]!;
    const floorId = Object.keys(lv.floor).find((id) => !lv.trash[id])!;
    const trashId = Object.keys(lv.trash)[0]!;
    const spot = Object.keys(lv.spots)[0]!;
    const breaks: [string, (s: RoomState) => void][] = [
      ['本が2か所にある', (s) => s.levels[1]!.push(book)],
      ['物がない', (s) => void delete s.floor[floorId]],
      ['床の位置が数でない', (s) => void (s.floor[floorId]!.x = Number.NaN)],
      ['部屋の外', (s) => void (s.floor[floorId]!.y = 50)],
      ['ゴミが床にない', (s) => void delete s.floor[trashId]],
      ['知らない物が床にある', (s) => void (s.floor.ghost = { x: 1, y: 1, z: 0, turn: false })],
      ['置き場に合わない物', (s) => void (s.spots[spot] = book)],
      ['段の数が合わない', (s) => void s.levels.pop()],
      ['段に入りきらない', (s) => void (s.levels[0] = [...s.levels[0]!, ...s.levels[1]!, ...s.levels[2]!])],
      ['布団がない部屋の布団', (s) => void (s.messyBed = true)],
    ];
    for (const [name, broke] of breaks) {
      const data = JSON.parse(JSON.stringify(base)) as SaveData;
      broke(data.homes.living!.state);
      expect(checkState(ROOMS[0] as RoomDef, data.homes.living!.state).length, name).toBeGreaterThan(0);
      const r = fromSave(data, ROOMS, 0)!;
      expect(r.reset.map((x) => x.id), name).toEqual(['living']);
      expect(r.homes[0]!.state, name).toEqual(makeHome(ROOMS[0] as RoomDef, 6).state);
    }
    // 猫か鳥の計画がこわれていても、その部屋だけ
    const data = JSON.parse(JSON.stringify(base)) as SaveData;
    (data.homes.kids as { visit: unknown }).visit = { mode: 'cat', plan: { start: 0, end: 'x' } };
    expect(fromSave(data, ROOMS, 0)!.reset.map((x) => x.id)).toEqual(['kids']);
  });

  it('最初の状態・片付けた部屋・30分放っておいた部屋は、どの部屋もチェックを通る（まちがって作り直さない）', () => {
    for (const seed of [1, 2, 3]) {
      const homes = makeHouse(ROOMS, seed);
      for (const h of homes) expect(checkState(h.room, h.state), `${h.room.id} 最初`).toEqual([]);
      for (const r of ROOMS) expect(checkState(r, cleanRoom(seed, r)), `${r.id} きれい`).toEqual([]);
      for (let t = 0; t <= 30 * 60_000; t += 100)
        for (const h of homes) {
          tickHome(h, t, cfg, null);
          expect(checkVisit(JSON.parse(JSON.stringify(h.visit))), h.room.id).toBe(true);
        }
      for (const h of homes) expect(checkState(h.room, JSON.parse(JSON.stringify(h.state))), `${h.room.id} 30分`).toEqual([]);
    }
    // 片付けている途中（たたんだ服・しまったおもちゃ・整えた布団）
    const lv = makeHome(ROOMS[0] as RoomDef, 5);
    const toy = Object.keys(lv.state.floor).find((id) => kindOf(lv.room, lv.state, id) === 'toy')!;
    const empty = spotsOf(lv.room).find((sp) => sp.kind === 'toy' && !lv.state.spots[sp.id])!;
    lv.state = putInSpot(lv.room, lv.state, toy, empty.id);
    expect(locate(lv.state, toy).at).toBe('spot');
    expect(checkState(lv.room, lv.state)).toEqual([]);
    const bed = makeHome(ROOMS[4] as RoomDef, 5);
    expect(checkState(bed.room, makeBed(bed.state))).toEqual([]);
  });
});
