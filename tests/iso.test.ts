import { describe, expect, it } from 'vitest';
import { ROOMS, shapeOf, spotsOf } from '../src/data/room';
import { ROOM } from './helpers';
import { project, unproject, yOnPlaneX } from '../src/iso/project';
import { addTrash, boxOf, floorTops, fold, initialState, innerRange, liftOut, placeOnFloor, putInSpot, rowSlots, storedPose } from '../src/state/room';
import type { RoomState } from '../src/types';
import { roomViewBox } from '../src/view/layout';
import { popMotion, sortDrawables } from '../src/view/render';
import { binHit, floorBelow, insertIndex, levelAt, levelQuad, pickAt, spotQuad, targetAt } from '../src/view/targets';
import { cleanRoom } from './helpers';

const centerOf = (q: readonly (readonly [number, number])[]) =>
  [q.reduce((a, p) => a + p[0], 0) / q.length, q.reduce((a, p) => a + p[1], 0) / q.length] as const;
const spot = (kind: string, i = 0) => spotsOf(ROOM).filter((s) => s.kind === kind)[i]!;

describe('座標の変換', () => {
  it('部屋の座標 → 画面 → 部屋の座標で元に戻る', () => {
    for (const [x, y, z] of [
      [0, 0, 0],
      [3.2, 7.1, 0],
      [9.9, 0.4, 1.5],
      [1.1, 4.4, 3.2],
    ] as const) {
      const [X, Y] = project(x, y, z);
      const p = unproject(X, Y, z);
      expect(p.x).toBeCloseTo(x, 9);
      expect(p.y).toBeCloseTo(y, 9);
    }
  });

  it('本棚の前の面の上なら、画面の横位置だけで y がわかる', () => {
    const [X] = project(ROOM.bookshelf.depth, 3.3, 2.0);
    expect(yOnPlaneX(X, ROOM.bookshelf.depth)).toBeCloseTo(3.3, 9);
  });

  it('部屋全体が viewBox に入る', () => {
    const vb = roomViewBox(ROOM);
    const { w, d, h } = ROOM.size;
    for (const [x, y, z] of [
      [0, 0, h],
      [w, 0, 0],
      [0, d, 0],
      [w, d, 0],
    ] as const) {
      const [X, Y] = project(x, y, z);
      expect(X).toBeGreaterThan(vb.x);
      expect(X).toBeLessThan(vb.x + vb.w);
      expect(Y).toBeGreaterThan(vb.y);
      expect(Y).toBeLessThan(vb.y + vb.h);
    }
  });
});

describe('つかむ物（触った位置から計算する）', () => {
  /** しまってある物の、見えている前の面の真ん中 */
  function frontCenter(s: RoomState, id: string): [number, number] {
    const p = storedPose(ROOM, s, id)!;
    const sh = shapeOf(ROOM, id)!;
    return p.face === 'x' ? (project(p.x + sh.d / 2, p.y, p.z + sh.h / 2) as [number, number]) : (project(p.x, p.y + sh.d / 2, p.z + sh.h / 2) as [number, number]);
  }

  it('しまってある物は、どれも前の面の真ん中を触るとその物をつかめる（本棚の本・おもちゃ・マグ・クッション・植木鉢・服）', () => {
    for (const seed of [1, 2, 3]) {
      const s = cleanRoom(seed);
      const stored = [...s.levels.flat(), ...Object.values(s.spots)];
      expect(stored.length).toBe(ROOM.items.length);
      for (const id of stored) {
        const [X, Y] = frontCenter(s, id);
        expect(pickAt(ROOM, s, X, Y, 0), id).toBe(id);
      }
    }
  });

  it('本の上の面（見えている手前のほう）を触っても、その本をつかめる', () => {
    // 上の面の奥のほうは、上の棚板に隠れて見えない（そこに見えているのは上の段の本）
    const s = cleanRoom(1);
    for (const id of s.levels.flat()) {
      const p = storedPose(ROOM, s, id)!;
      const [X, Y] = project(p.x + ROOM.shapes.book.d / 2 - 0.12, p.y, p.z + ROOM.shapes.book.h);
      expect(pickAt(ROOM, s, X, Y, 0), id).toBe(id);
    }
  });

  it('段の空いているところを触っても、何もつかまない', () => {
    const s: RoomState = { levels: [[], ['b01', 'b02'], []], spots: {}, floor: {}, trash: {} };
    const [a] = innerRange(ROOM);
    const lv = ROOM.bookshelf.levels[1]!;
    const [X, Y] = project(ROOM.bookshelf.depth, a + 0.5, lv.z + lv.h / 2);
    expect(pickAt(ROOM, s, X, Y, 0)).toBeNull();
  });

  it('床の物は、少し外れたところを触ってもつかめる', () => {
    let s: RoomState = { levels: [[], [], []], spots: {}, floor: {}, trash: {} };
    s = addTrash(ROOM, s, { id: 'trash1', kind: 'paper', r: 0.2, tint: 0 }, 6, 6);
    const [X, Y] = project(6, 6, 0.2);
    expect(pickAt(ROOM, s, X, Y, 0)).toBe('trash1');
    expect(pickAt(ROOM, s, X + 14, Y, 0)).toBeNull();
    expect(pickAt(ROOM, s, X + 14, Y, 8)).toBe('trash1');
  });

  it('重なって見えるときは、手前の物をつかむ', () => {
    let s: RoomState = { levels: [[], [], []], spots: {}, floor: {}, trash: {} };
    s = placeOnFloor(ROOM, s, 'ball1', 5, 5);
    s = placeOnFloor(ROOM, s, 'ball2', 5.3, 5.3); // 手前（x も y も大きい）
    const [X, Y] = project(5.15, 5.15, 0.27);
    expect(pickAt(ROOM, s, X, Y, 0)).toBe('ball2');
  });

  it('床の物のすぐ後ろに本棚の本があるとき、床の物から少し外れて本に当たっても、floorTol の近さなら床の物をつかむ', () => {
    // 本棚の前に本を3冊積んだ山。画面の上では、山のてっぺんが本棚の1段目に重なる
    let s = cleanRoom(1);
    const pile = s.levels[1]!.slice(0, 3);
    for (const id of pile) s = placeOnFloor(ROOM, s, id, ROOM.bookshelf.depth + 0.6, 3);
    const topId = pile[pile.length - 1]!;
    const top = boxOf(ROOM, s, topId)!;
    const [X, Y0] = project((top.x0 + top.x1) / 2, (top.y0 + top.y1) / 2, top.z1);
    expect(pickAt(ROOM, s, X, Y0, 0)).toBe(topId);
    // 画面で上へずらしていって、山から外れて本棚の本に当たる所
    let Y = Y0;
    while (pickAt(ROOM, s, X, Y, 0) === topId) Y -= 1;
    const behind = pickAt(ROOM, s, X, Y, 0);
    expect(s.levels.flat()).toContain(behind);
    expect(pickAt(ROOM, s, X, Y, 8, 0)).toBe(behind);
    expect(pickAt(ROOM, s, X, Y, 8, 10)).toBe(topId);
    // 床の物から離れた本（いちばん上の段）は、floorTol があっても本
    const far = s.levels[s.levels.length - 1]![0]!;
    const [FX, FY] = frontCenter(s, far);
    expect(pickAt(ROOM, s, FX, FY, 8, 10)).toBe(far);
  });

  it('床の物が本棚の後ろ（見えない所）にあるときは、floorTol の近さでも本棚の本をつかむ', () => {
    // 本棚とおもちゃ棚のあいだの角（本棚の手前のはしの本の後ろ）。いまの部屋では床に置くときに押し出されるので、状態を直接作る
    // （家具の大きさを変えて、こういう所ができたときのため）
    const s: RoomState = {
      levels: [ROOM.items.filter((it) => it.shape === 'book').slice(0, 10).map((it) => it.id), [], []],
      spots: {},
      floor: { trash1: { x: 0.5, y: 0.5, z: 0, turn: false } },
      trash: { trash1: { id: 'trash1', kind: 'paper', r: 0.2, tint: 0 } },
    };
    const [X, Y] = project(0.5, 0.5, 0.1);
    const front = pickAt(ROOM, s, X, Y, 0);
    expect(s.levels[0]).toContain(front);
    expect(pickAt(ROOM, s, X, Y, 8, 10)).toBe(front);
  });

  it('床の山は、下の物のはみ出している所をさわっても、いちばん上の物をつかむ（上をどかすと、下の物がつかめる）', () => {
    let s: RoomState = { levels: [[], [], []], spots: {}, floor: {}, trash: {} };
    s = placeOnFloor(ROOM, s, 'shirt1', 4, 4, false, true);
    s = placeOnFloor(ROOM, s, 'block1', 4, 4);
    s = placeOnFloor(ROOM, s, 'ball1', 4, 4);
    expect(s.floor.ball1!.z).toBeGreaterThan(s.floor.block1!.z);
    // 広げた服のはし（上の物からはみ出している所）
    const sp = ROOM.shapes.shirt.spread!;
    const [EX, EY] = project(4 + sp.w / 2 - 0.1, 4, sp.h);
    expect(pickAt(ROOM, s, EX, EY, 0)).toBe('ball1');
    expect(pickAt(ROOM, s, EX, EY, 8, 4)).toBe('ball1');
    // 積み木の見えている所
    const b = boxOf(ROOM, s, 'block1')!;
    const [BX, BY] = project(b.x1 - 0.02, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    expect(pickAt(ROOM, s, BX, BY, 0)).toBe('ball1');
    // 少し外れた所（近さで拾うとき）も、いちばん上
    expect(pickAt(ROOM, s, EX + 4, EY + 4, 8)).toBe('ball1');
    // 上からどかしていくと、下の物がつかめる
    s = liftOut(ROOM, s, 'ball1');
    expect(pickAt(ROOM, s, EX, EY, 0)).toBe('block1');
    s = liftOut(ROOM, s, 'block1');
    expect(pickAt(ROOM, s, EX, EY, 0)).toBe('shirt1');
  });

  it('山が枝分かれしているとき（広げた服の上に2つ）は、上に何も乗っていない物のうち、指に近いほう', () => {
    let s: RoomState = { levels: [[], [], []], spots: {}, floor: {}, trash: {} };
    s = placeOnFloor(ROOM, s, 'shirt1', 4, 4, false, true);
    s = placeOnFloor(ROOM, s, 'ball1', 3.6, 4);
    s = placeOnFloor(ROOM, s, 'block1', 4.45, 4);
    expect(s.floor.ball1!.z).toBeGreaterThan(0);
    expect(s.floor.block1!.z).toBeGreaterThan(0);
    const sp = ROOM.shapes.shirt.spread!;
    // 服の奥のはし（どちらにも当たらない所）の、ボールの側と積み木の側
    expect(pickAt(ROOM, s, ...(project(3.6, 4 - sp.d / 2 + 0.05, sp.h) as [number, number]), 0)).toBe('ball1');
    expect(pickAt(ROOM, s, ...(project(4.45, 4 - sp.d / 2 + 0.05, sp.h) as [number, number]), 0)).toBe('block1');
    // じかに当たっている物は、その物
    const bb = boxOf(ROOM, s, 'block1')!;
    expect(pickAt(ROOM, s, ...(project((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2, bb.z1) as [number, number]), 0)).toBe('block1');
  });

  // 6部屋×5シードで、画面を 5px おきに全部さわるので重い（CI では 5秒をこえることがある）。時間の上限だけのばす
  it('どの部屋も、開いたときにどこをさわっても、つかむ床の物は上に何も乗っていない物', { timeout: 20_000 }, () => {
    for (const room of ROOMS) {
      const corners = [project(0, 0, 0), project(room.size.w, 0, 0), project(0, room.size.d, 0), project(room.size.w, room.size.d, 0), project(0, 0, 3)];
      const xs = corners.map((c) => c[0]);
      const ys = corners.map((c) => c[1]);
      for (const seed of [1, 2, 3, 4, 5]) {
        const s = initialState(room, seed);
        // 上に何も乗っていない床の物（さわるたびに調べると重いので、先に1回だけ）
        const free = new Set(Object.keys(s.floor).filter((id) => floorTops(room, s, id).join() === id));
        let picked = 0;
        for (let X = Math.min(...xs); X <= Math.max(...xs); X += 5)
          for (let Y = Math.min(...ys); Y <= Math.max(...ys); Y += 5) {
            const id = pickAt(room, s, X, Y, 8, 4);
            if (!id || !(id in s.floor)) continue;
            picked++;
            expect(free.has(id), `${room.id} ${seed} ${X} ${Y} ${id}`).toBe(true);
          }
        expect(picked, `${room.id} ${seed}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('どこに置こうとしているか', () => {
  const s0 = initialState(ROOM, 1);
  const bookOnFloor = Object.keys(s0.floor).find((id) => id.startsWith('b'))!;

  it('段の真ん中ならその段。遠ければどの段でもない', () => {
    ROOM.bookshelf.levels.forEach((_, i) => {
      const [X, Y] = centerOf(levelQuad(ROOM, i));
      expect(levelAt(ROOM, X, Y, 0)).toBe(i);
    });
    const [X, Y] = project(8, 8, 0);
    expect(levelAt(ROOM, X, Y, 20)).toBeNull();
  });

  it('段の少し外でも、snap の距離までなら「近い」とみなす', () => {
    // いちばん上の段の、少し上
    const top = ROOM.bookshelf.levels.length - 1;
    const q = levelQuad(ROOM, top);
    const [X] = centerOf(q);
    const Y = (q[2]![1] + q[3]![1]) / 2 - 10;
    expect(levelAt(ROOM, X, Y, 0)).toBeNull();
    expect(levelAt(ROOM, X, Y, 30)).toBe(top);
  });

  it('差し込む位置：左端なら0番目、本の並びのあいだならそのあいだ、右なら最後', () => {
    const s: RoomState = { levels: [[], ['b01', 'b02', 'b03'], []], spots: {}, floor: {}, trash: {} };
    const slots = rowSlots(ROOM, s.levels[1]!);
    const at = (y: number) => insertIndex(ROOM, s, 1, project(ROOM.bookshelf.depth, y, 2)[0], null);
    expect(at(innerRange(ROOM)[1] - 0.01)).toBe(0);
    expect(at((slots[0]!.y0 + slots[1]!.y1) / 2 - 0.05)).toBe(1);
    expect(at(innerRange(ROOM)[0] + 0.1)).toBe(3);
    expect(insertIndex(ROOM, s, 1, project(ROOM.bookshelf.depth, innerRange(ROOM)[0] + 0.1, 2)[0], 'b01')).toBe(2);
  });

  it('本はどの段の上で離しても入る', () => {
    ROOM.bookshelf.levels.forEach((_, i) => {
      const [X, Y] = centerOf(levelQuad(ROOM, i));
      expect(targetAt(ROOM, s0, bookOnFloor, X, Y, 10)).toMatchObject({ kind: 'level', level: i, ok: true });
    });
  });

  it('本以外を本棚の段で離すと、手前に床の物が見えていなければ、入らずに段の前の床へ', () => {
    let s = cleanRoom(1);
    s = placeOnFloor(ROOM, s, 'ball1', 5, 5);
    const [X, Y] = centerOf(levelQuad(ROOM, 0));
    const t = targetAt(ROOM, s, 'ball1', X, Y, 10);
    expect(t).toMatchObject({ kind: 'level', level: 0, ok: false, why: 'kind' });
    if (t.kind === 'level') expect(t.below.x).toBe(ROOM.bookshelf.depth);
  });

  it('本棚の前の山の上で、本以外を離すと、その山の上に乗る（「ここは本の段」にならない）。同じ所で本を離すと、段に入る', () => {
    // 1段目から3冊下ろして、本棚の前に積む（1段目には3冊ぶん空きができる）
    let s = cleanRoom(1);
    const pile = s.levels[0]!.slice(0, 3);
    for (const id of pile) s = placeOnFloor(ROOM, s, id, ROOM.bookshelf.depth + 0.6, 3);
    const topId = pile[pile.length - 1]!;
    const top = boxOf(ROOM, s, topId)!;
    const [X, Y] = project((top.x0 + top.x1) / 2, (top.y0 + top.y1) / 2, top.z1);
    // 画面の上では、山のてっぺんが本棚の1段目に重なっている
    expect(levelAt(ROOM, X, Y, 0)).toBe(0);
    expect(pickAt(ROOM, s, X, Y, 0)).toBe(topId);
    const ball = liftOut(ROOM, s, 'ball1');
    const t = targetAt(ROOM, ball, 'ball1', X, Y, 10);
    expect(t.kind).toBe('floor');
    if (t.kind === 'floor') expect(placeOnFloor(ROOM, ball, 'ball1', t.x, t.y).floor.ball1!.z).toBeCloseTo(top.z1, 9);
    const book = s.levels[2]![0]!;
    expect(targetAt(ROOM, liftOut(ROOM, s, book), book, X, Y, 10)).toMatchObject({ kind: 'level', level: 0, ok: true });
  });

  it('おもちゃ棚の前の山でも同じ：おもちゃなら棚、マグなら山の上', () => {
    let s = cleanRoom(1);
    const pile = s.levels[1]!.slice(0, 3);
    for (const id of pile) s = placeOnFloor(ROOM, s, id, (ROOM.toyShelf.x0 + ROOM.toyShelf.x1) / 2, ROOM.toyShelf.depth + 0.6, true);
    const topId = pile[pile.length - 1]!;
    const top = boxOf(ROOM, s, topId)!;
    const [X, Y] = project((top.x0 + top.x1) / 2, (top.y0 + top.y1) / 2, top.z1);
    expect(pickAt(ROOM, s, X, Y, 0)).toBe(topId);
    expect(targetAt(ROOM, liftOut(ROOM, s, 'ball1'), 'ball1', X, Y, 10).kind).toBe('spot');
    const mug = liftOut(ROOM, s, 'mug1');
    const t = targetAt(ROOM, mug, 'mug1', X, Y, 10);
    expect(t.kind).toBe('floor');
    if (t.kind === 'floor') expect(placeOnFloor(ROOM, mug, 'mug1', t.x, t.y).floor.mug1!.z).toBeCloseTo(top.z1, 9);
  });

  it('おもちゃ・マグ・クッション・植木鉢・服は、合う置き場の上で離すと入る。合わない・ふさがっている所は入らない', () => {
    let s: RoomState = { levels: [[], [], []], spots: {}, floor: {}, trash: {} };
    for (const id of ['ball1', 'block1', 'mug1', 'cushion1', 'plant1', 'socks1', 'shirt2']) s = placeOnFloor(ROOM, s, id, 5, 5);
    const at = (id: string, kind: string, i = 0) => {
      const [X, Y] = centerOf(spotQuad(spot(kind, i)));
      return targetAt(ROOM, s, id, X, Y, 10);
    };
    expect(at('ball1', 'toy')).toMatchObject({ kind: 'spot', spot: spot('toy').id, ok: true });
    expect(at('mug1', 'mug', 2)).toMatchObject({ kind: 'spot', spot: spot('mug', 2).id, ok: true });
    expect(at('cushion1', 'cushion', 1)).toMatchObject({ kind: 'spot', spot: spot('cushion', 1).id, ok: true });
    expect(at('plant1', 'plant', 1)).toMatchObject({ kind: 'spot', spot: spot('plant', 1).id, ok: true });
    expect(at('socks1', 'cloth', 3)).toMatchObject({ kind: 'spot', spot: spot('cloth', 3).id, ok: true });
    expect(at('mug1', 'toy')).toMatchObject({ kind: 'spot', ok: false, why: 'kind' });
    expect(at('plant1', 'mug')).toMatchObject({ kind: 'spot', ok: false, why: 'kind' });
    expect(at('socks1', 'plant')).toMatchObject({ kind: 'spot', ok: false, why: 'kind' });
    s = putInSpot(ROOM, s, 'block1', spot('toy').id);
    expect(at('ball1', 'toy')).toMatchObject({ kind: 'spot', ok: false, why: 'taken' });
    s = putInSpot(ROOM, s, 'shirt2', spot('cloth', 3).id);
    expect(at('socks1', 'cloth', 3)).toMatchObject({ kind: 'spot', ok: false, why: 'taken' });
  });

  it('広げてある服は、服の棚の上で離しても入らない（たたんでから）。つかむときは広げた大きさで', () => {
    let s: RoomState = { levels: [[], [], []], spots: {}, floor: {}, trash: {} };
    s = placeOnFloor(ROOM, s, 'shirt1', 5, 5, false, true);
    const [X, Y] = centerOf(spotQuad(spot('cloth', 1)));
    expect(targetAt(ROOM, liftOut(ROOM, s, 'shirt1'), 'shirt1', X, Y, 10)).toMatchObject({ kind: 'spot', spot: spot('cloth', 1).id, ok: false, why: 'spread' });
    // 広げた服の端（たたんだ大きさより外）を触っても、その服をつかめる
    const sp = ROOM.shapes.shirt.spread!;
    const [EX, EY] = project(5 + sp.w / 2 - 0.1, 5, sp.h);
    expect(pickAt(ROOM, s, EX, EY, 1)).toBe('shirt1');
    s = fold(ROOM, s, 'shirt1');
    expect(pickAt(ROOM, s, EX, EY, 1)).toBeNull();
    expect(targetAt(ROOM, liftOut(ROOM, s, 'shirt1'), 'shirt1', X, Y, 10)).toMatchObject({ kind: 'spot', spot: spot('cloth', 1).id, ok: true });
  });

  it('どの置き場も、画面に見えている置き場の真ん中（点線の真ん中）で離すと、その置き場に入る', () => {
    let s: RoomState = { levels: [[], [], []], spots: {}, floor: {}, trash: {} };
    const who = { toy: 'ball1', mug: 'mug1', cushion: 'cushion1', plant: 'plant1', cloth: 'shirt1' } as const;
    for (const id of Object.values(who)) s = placeOnFloor(ROOM, s, id, 5, 5);
    for (const sp of spotsOf(ROOM)) {
      const id = who[sp.kind as keyof typeof who];
      const h = shapeOf(ROOM, id)!.h;
      for (const dz of [0.02, h / 2]) {
        const [X, Y] = project(sp.x, sp.y, sp.z + dz);
        expect(targetAt(ROOM, s, id, X, Y, 10), `${sp.id} dz=${dz}`).toMatchObject({ kind: 'spot', spot: sp.id, ok: true });
      }
    }
  });

  it('ゴミはゴミ箱の上ならゴミ箱へ、棚の上でも床に落ちる', () => {
    const s = addTrash(ROOM, { levels: [[], [], []], spots: {}, floor: {}, trash: {} }, { id: 'bird1-1', kind: 'leaf', r: 0.2, tint: 0 }, 6, 6);
    const [bx, by] = project(ROOM.bin.x, ROOM.bin.y, ROOM.bin.h);
    expect(binHit(ROOM, bx, by, 0)).toBe(true);
    expect(targetAt(ROOM, s, 'bird1-1', bx, by, 10)).toEqual({ kind: 'bin', ok: true });
    const [X1, Y1] = centerOf(levelQuad(ROOM, 1));
    expect(targetAt(ROOM, s, 'bird1-1', X1, Y1, 10).kind).toBe('floor');
    const [X2, Y2] = centerOf(spotQuad(spot('toy')));
    expect(targetAt(ROOM, s, 'bird1-1', X2, Y2, 10).kind).toBe('floor');
  });

  it('床の山の上で離すと、見えている物の上に置く。山のない所なら、その真下の床', () => {
    let s: RoomState = { levels: ROOM.bookshelf.levels.map(() => []), spots: {}, floor: {}, trash: {} };
    s = placeOnFloor(ROOM, s, 'b01', 5, 5);
    s = placeOnFloor(ROOM, s, 'b02', 5, 5);
    s = placeOnFloor(ROOM, s, 'ball1', 2.5, 8);
    const top = boxOf(ROOM, s, 'b02')!;
    const [X, Y] = project(5, 5, top.z1);
    expect(pickAt(ROOM, s, X, Y, 0)).toBe('b02');
    const t = targetAt(ROOM, s, 'ball1', X, Y, 10);
    expect(t.kind).toBe('floor');
    if (t.kind === 'floor') {
      expect(t.x).toBeCloseTo(5, 6);
      expect(t.y).toBeCloseTo(5, 6);
      expect(placeOnFloor(ROOM, s, 'ball1', t.x, t.y).floor.ball1!.z).toBeCloseTo(top.z1, 9);
    }
    const [X2, Y2] = project(7, 3, 0);
    const u = targetAt(ROOM, s, 'ball1', X2, Y2, 10);
    expect(u.kind).toBe('floor');
    if (u.kind === 'floor') {
      expect(u.x).toBeCloseTo(7, 6);
      expect(u.y).toBeCloseTo(3, 6);
    }
  });

  it('床の上ならその場所、壁の上ならその壁の足もと', () => {
    const [X, Y] = project(6, 3, 0);
    const p = floorBelow(X, Y);
    expect(p.x).toBeCloseTo(6, 9);
    expect(p.y).toBeCloseTo(3, 9);
    const [wx, wy] = project(0, 7, 3);
    const q = floorBelow(wx, wy);
    expect(q.x).toBe(0);
    expect(q.y).toBeCloseTo(7, 9);
    const [rx, ry] = project(4, 0, 4);
    const r = floorBelow(rx, ry);
    expect(r.x).toBeCloseTo(4, 9);
    expect(r.y).toBe(0);
  });
});

describe('描く順番', () => {
  const d = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, layer = 1) => ({ svg: name, layer, box: { x0, y0, z0, x1, y1, z1 } });

  it('奥の物から先に描く（家具の前の床の物、家具の上の猫）', () => {
    const shelf = d('shelf', 0, 1, 0, 1.1, 5.6, 4.55, 0);
    const book = d('book', 1.3, 2, 0, 2.3, 2.7, 0.38);
    const cat = d('cat', -0.25, 2, 4.55, 1.35, 3.3, 5.65, 2);
    expect(sortDrawables([book, cat, shelf]).map((x) => x.svg)).toEqual(['shelf', 'book', 'cat']);
    expect(sortDrawables([cat, shelf, book]).map((x) => x.svg)).toEqual(['shelf', 'book', 'cat']);
  });

  it('箱が重なってしまったときは、layer の大きい方を手前に', () => {
    const item = d('item', 5, 5, 0, 6, 6, 0.5, 1);
    const cat = d('cat', 5.5, 5.5, 0, 7, 6.5, 1.1, 2);
    expect(sortDrawables([cat, item]).map((x) => x.svg)).toEqual(['item', 'cat']);
  });
});

describe('しまったときにポンと弾む', () => {
  const a = { kind: 'pop', start: 1000, dur: 400 } as const;

  it('上から下りてきて、弾んで、最後はもとの高さ・大きさにおさまる', () => {
    expect(popMotion(a, 1000).lift).toBeGreaterThan(0.2);
    expect(popMotion(a, 1000).scale).toBe(1);
    const mid = [1200, 1250, 1300].map((t) => popMotion(a, t));
    expect(Math.max(...mid.map((m) => m.lift))).toBeGreaterThan(0.05);
    expect(Math.max(...mid.map((m) => m.scale))).toBeGreaterThan(1.05);
    expect(popMotion(a, 1400)).toEqual({ lift: 0, scale: 1 });
    expect(popMotion(a, 1395).scale).toBe(1);
  });

  it('ほかの動きのときや、動きがないときは何もしない', () => {
    expect(popMotion(undefined, 0)).toEqual({ lift: 0, scale: 1 });
    expect(popMotion({ kind: 'settle', start: 0, dur: 100 }, 50)).toEqual({ lift: 0, scale: 1 });
  });
});
