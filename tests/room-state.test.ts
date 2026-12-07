import { describe, expect, it } from 'vitest';
import { footprints, spotsOf } from '../src/data/room';
import { ROOM } from './helpers';
import { CONFIG } from '../src/config';
import {
  addTrash,
  boxOf,
  canPlace,
  clampToFloor,
  floorRadius,
  fold,
  freeWidth,
  hiddenOnFloor,
  initialState,
  innerRange,
  insertBook,
  isClean,
  isSpread,
  kindOf,
  liftOut,
  locate,
  placeOnFloor,
  putInSpot,
  rowSlots,
  settleFloor,
  throwAway,
  usedWidth,
} from '../src/state/room';
import type { Kind, RoomState } from '../src/types';

const ofKind = (k: Kind) => ROOM.items.filter((it) => ROOM.shapes[it.shape].kind === k).map((it) => it.id);
const books = ofKind('book');
const toys = ofKind('toy');
const mugs = ofKind('mug');
const cushions = ofKind('cushion');
const plants = ofKind('plant');
const clothes = ofKind('cloth');
const spotIds = (k: Kind) => spotsOf(ROOM).filter((s) => s.kind === k).map((s) => s.id);
const empty = (): RoomState => ({ levels: ROOM.bookshelf.levels.map(() => []), spots: {}, floor: {}, trash: {} });

/** すべての物の居場所がひとつずつで、入るはずの場所に入っているか */
function checkConsistent(s: RoomState): void {
  const seen = new Map<string, number>();
  const add = (id: string) => seen.set(id, (seen.get(id) ?? 0) + 1);
  for (const ids of s.levels) ids.forEach(add);
  Object.values(s.spots).forEach(add);
  Object.keys(s.floor).forEach(add);
  for (const [id, n] of seen) expect(n, id).toBe(1);
  for (const it of ROOM.items) expect(seen.has(it.id), it.id).toBe(true);
  const [a, b] = innerRange(ROOM);
  s.levels.forEach((ids) => {
    expect(usedWidth(ROOM, ids)).toBeLessThanOrEqual(b - a + 1e-9);
    for (const id of ids) expect(kindOf(ROOM, s, id)).toBe('book');
  });
  for (const [spot, id] of Object.entries(s.spots)) expect(kindOf(ROOM, s, id)).toBe(spotsOf(ROOM).find((x) => x.id === spot)?.kind);
  // 広げてあるのは、床にある服だけ
  for (const id of Object.keys(s.spread ?? {})) {
    expect(kindOf(ROOM, s, id), id).toBe('cloth');
    expect(id in s.floor, id).toBe(true);
  }
}

/** 床の上の位置が、家具・ゴミ箱・壁にめり込んでいないか */
function onFreeFloor(x: number, y: number, r: number): boolean {
  const q = clampToFloor(ROOM, x, y, r);
  return Math.abs(q.x - x) < 1e-6 && Math.abs(q.y - y) < 1e-6;
}

describe('最初の状態', () => {
  it('同じシードなら同じ散らかり方になる', () => {
    expect(initialState(ROOM, 7)).toEqual(initialState(ROOM, 7));
    expect(initialState(ROOM, 7)).not.toEqual(initialState(ROOM, 8));
  });

  it('決まった数の物とゴミが床にあり、残りはそれぞれの場所にある', () => {
    for (const seed of [1, 2, 3, 42, 999]) {
      const s = initialState(ROOM, seed);
      checkConsistent(s);
      const onFloor = (k: Kind) => Object.keys(s.floor).filter((id) => kindOf(ROOM, s, id) === k).length;
      expect(onFloor('book')).toBe(ROOM.start.book);
      expect(onFloor('toy')).toBe(ROOM.start.toy);
      expect(onFloor('mug')).toBe(ROOM.start.mug);
      expect(onFloor('cushion')).toBe(ROOM.start.cushion);
      expect(onFloor('plant')).toBe(ROOM.start.plant);
      expect(onFloor('cloth')).toBe(ROOM.start.cloth);
      expect(Object.keys(s.trash)).toHaveLength(ROOM.start.trash);
      expect(isClean(s)).toBe(false);
    }
  });

  it('床の物は、壁・家具・ゴミ箱にめり込んでいない', () => {
    for (const seed of [5, 6, 7]) {
      const s = initialState(ROOM, seed);
      for (const p of Object.values(s.floor)) expect(onFreeFloor(p.x, p.y, 0.1)).toBe(true);
    }
  });

  it('床の物は、休んでいる猫・ゴミ箱・服の棚の後ろに隠れない', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = initialState(ROOM, seed);
      for (const [id, p] of Object.entries(s.floor)) expect(hiddenOnFloor(ROOM, p.x, p.y, floorRadius(ROOM, s, id)), `${seed} ${id}`).toBe(false);
    }
  });
});

describe('最初の山', () => {
  const seeds = Array.from({ length: 30 }, (_, i) => i + 1);

  it('床に出した物とゴミの半分より多くが、ほかの物の上に積んである', () => {
    for (const seed of seeds) {
      const s = initialState(ROOM, seed);
      const all = Object.values(s.floor);
      expect(all.filter((p) => p.z > 0).length, `${seed}`).toBeGreaterThan(all.length / 2);
    }
  });

  it('浮いている物はない（どの物も、床か下の物の上に乗っている）', () => {
    for (const seed of seeds) {
      const s = initialState(ROOM, seed);
      expect(settleFloor(ROOM, s), `${seed}`).toBe(s);
    }
  });

  it('物どうしがめり込まない（重なるのは、角がかすって上に乗らない幅まで）', () => {
    for (const seed of seeds) {
      const s = initialState(ROOM, seed);
      const boxes = Object.keys(s.floor).map((id) => [id, boxOf(ROOM, s, id)!] as const);
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const [ia, a] = boxes[i]!;
          const [ib, b] = boxes[j]!;
          const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
          const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
          const oz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
          if (oz > 1e-6) expect(Math.min(ox, oy), `${seed} ${ia} ${ib}`).toBeLessThanOrEqual(0.04 + 1e-9);
        }
      }
    }
  });

  it('山は、ほとんど高さの上限までにおさまる', () => {
    let over = 0;
    let all = 0;
    for (const seed of seeds) {
      const s = initialState(ROOM, seed);
      for (const id of Object.keys(s.floor)) {
        all++;
        if (boxOf(ROOM, s, id)!.z1 > CONFIG.pile.maxHeight) over++;
      }
    }
    expect(over / all).toBeLessThan(0.05);
  });

  it('最初のゴミは、紙くずとお菓子の袋がまざっている（空き缶・ペットボトルはない）', () => {
    for (const seed of [1, 2, 3]) {
      const kinds = new Set(Object.values(initialState(ROOM, seed).trash).map((t) => t.kind));
      expect(kinds).toEqual(new Set(['paper', 'snack']));
    }
  });
});

describe('積み重なり', () => {
  const [b1, b2] = books;
  const paper = { id: 'trash1', kind: 'paper', r: 0.2, tint: 0 } as const;

  it('床の物の上に置くと、その上に乗る。少しずれていても、重なっていれば乗る', () => {
    let s = placeOnFloor(ROOM, empty(), b1!, 5, 5);
    expect(s.floor[b1!]!.z).toBe(0);
    s = placeOnFloor(ROOM, s, b2!, 5.3, 5.2);
    expect(s.floor[b2!]!.z).toBeCloseTo(boxOf(ROOM, s, b1!)!.z1, 9);
    s = addTrash(ROOM, s, { id: 'trash2', kind: 'snack', r: 0.26, tint: 0 }, 5.5, 5.3);
    expect(s.floor.trash2!.z).toBeCloseTo(boxOf(ROOM, s, b2!)!.z1, 9);
  });

  it('角がかすっただけなら乗らない', () => {
    const s = placeOnFloor(ROOM, empty(), b1!, 5, 5);
    const a = boxOf(ROOM, s, b1!)!;
    const w = a.x1 - a.x0;
    // 横に 0.03 だけ重ねて置く
    const t = placeOnFloor(ROOM, s, b2!, 5 + w - 0.03, 5);
    expect(t.floor[b2!]!.z).toBe(0);
  });

  it('山の下の物を抜くと（捨てる・しまう・床のほかの所に動かす）、上の物が下りる', () => {
    let s = addTrash(ROOM, empty(), paper, 5, 5);
    s = placeOnFloor(ROOM, s, b1!, 5, 5);
    s = placeOnFloor(ROOM, s, b2!, 5, 5);
    const h = boxOf(ROOM, s, b1!)!.z1 - boxOf(ROOM, s, b1!)!.z0;
    expect(s.floor[b1!]!.z).toBeCloseTo(0.4, 9);
    expect(s.floor[b2!]!.z).toBeCloseTo(0.4 + h, 9);

    const thrown = throwAway(ROOM, s, 'trash1');
    expect(thrown.floor[b1!]!.z).toBe(0);
    expect(thrown.floor[b2!]!.z).toBeCloseTo(h, 9);

    expect(insertBook(ROOM, thrown, b1!, 0, 0).floor[b2!]!.z).toBe(0);
    const moved = placeOnFloor(ROOM, thrown, b1!, 2.5, 8);
    expect(moved.floor[b1!]!.z).toBe(0);
    expect(moved.floor[b2!]!.z).toBe(0);
  });

  it('いちばん上の物を抜いても、ほかの物は動かない（床はもとのまま）', () => {
    let s = placeOnFloor(ROOM, empty(), b1!, 5, 5);
    s = placeOnFloor(ROOM, s, b2!, 5, 5);
    s = addTrash(ROOM, s, paper, 8, 3);
    const t = liftOut(ROOM, s, b2!);
    expect(t.floor[b1!]).toBe(s.floor[b1!]);
    expect(t.floor.trash1).toBe(s.floor.trash1);
    expect(locate(t, b2!)).toEqual({ at: 'gone' });
  });

  it('つまんでいるあいだ（liftOut）は、上の物が下りて見える。棚の物を抜いても、床はそのまま', () => {
    let s = addTrash(ROOM, empty(), paper, 5, 5);
    s = placeOnFloor(ROOM, s, b1!, 5, 5);
    s = { ...s, levels: s.levels.map((ids, i) => (i === 0 ? [b2!] : ids)) };
    expect(liftOut(ROOM, s, 'trash1').floor[b1!]!.z).toBe(0);
    expect(liftOut(ROOM, s, b2!).floor).toEqual(s.floor);
  });
});

describe('床の物が隠れるか', () => {
  const c = ROOM.catRest;
  const b = ROOM.bin;
  it('猫のいる所とそのすぐ奥、ゴミ箱のすぐ奥、服の棚のすぐ左奥は隠れる', () => {
    expect(hiddenOnFloor(ROOM, c.x, c.y, 0.2)).toBe(true);
    expect(hiddenOnFloor(ROOM, c.x - 1.2, c.y - 0.8, 0.2)).toBe(true);
    expect(hiddenOnFloor(ROOM, b.x - 0.9, b.y - 0.9, 0.2)).toBe(true);
    expect(hiddenOnFloor(ROOM, ROOM.clothShelf.x0 - 0.15, 0.35, 0.2)).toBe(true);
  });
  it('猫やゴミ箱より手前や、画面の上で離れている所は隠れない', () => {
    // 猫の真横の手前（c.x + 1.2, c.y）は、7×7 の部屋ではゴミ箱のすぐ奥になるので、少し右奥で
    expect(hiddenOnFloor(ROOM, c.x + 1.2, c.y - 0.6, 0.2)).toBe(false);
    expect(hiddenOnFloor(ROOM, c.x - 1.5, c.y + 1.4, 0.2)).toBe(false);
    expect(hiddenOnFloor(ROOM, b.x + 0.9, b.y, 0.2)).toBe(false);
    expect(hiddenOnFloor(ROOM, (ROOM.clothShelf.x0 + ROOM.clothShelf.x1) / 2, ROOM.clothShelf.depth + 0.4, 0.2)).toBe(false);
    expect(hiddenOnFloor(ROOM, c.x - 4, c.y - 4, 0.2)).toBe(false);
    expect(hiddenOnFloor(ROOM, c.x + 2, c.y - 3, 0.2)).toBe(false);
  });
  it('本棚とソファのあいだの狭いすきまに置いた物は、家具の前に出る', () => {
    const y = (ROOM.bookshelf.y1 + ROOM.sofa.y0) / 2;
    const p = clampToFloor(ROOM, 0.5, y, 0.18);
    expect(p.x).toBeGreaterThan(Math.max(ROOM.bookshelf.depth, ROOM.sofa.depth) + 0.18);
  });
});

describe('しまえるか', () => {
  it('本は、本棚のどの段にも入る（種類の区別はない）', () => {
    for (const id of books.slice(0, 5)) {
      ROOM.bookshelf.levels.forEach((_, level) => expect(canPlace(ROOM, empty(), id, { at: 'shelf', level })).toEqual({ ok: true }));
    }
  });

  it('本以外は本棚に入らない。本は決まった置き場に入らない', () => {
    for (const id of [toys[0]!, mugs[0]!, cushions[0]!]) expect(canPlace(ROOM, empty(), id, { at: 'shelf', level: 0 })).toEqual({ ok: false, reason: 'kind' });
    for (const spot of spotsOf(ROOM)) expect(canPlace(ROOM, empty(), books[0]!, { at: 'spot', spot: spot.id })).toEqual({ ok: false, reason: 'kind' });
  });

  it('おもちゃはおもちゃ棚、マグはマグの棚、クッションはソファ、植木鉢は窓辺、服は服の棚の、空いている所ならどこでも入る', () => {
    const cases: [string[], Kind][] = [
      [toys, 'toy'],
      [mugs, 'mug'],
      [cushions, 'cushion'],
      [plants, 'plant'],
      [clothes, 'cloth'],
    ];
    for (const [ids, kind] of cases) {
      for (const spot of spotsOf(ROOM)) {
        const want = spot.kind === kind ? { ok: true } : { ok: false, reason: 'kind' };
        expect(canPlace(ROOM, empty(), ids[0]!, { at: 'spot', spot: spot.id }), `${ids[0]} → ${spot.id}`).toEqual(want);
      }
    }
  });

  it('ほかの物が入っている所には入らない。自分が入っている所ならいい', () => {
    const [t1, t2] = toys;
    const [spot] = spotIds('toy');
    const s = putInSpot(ROOM, empty(), t1!, spot!);
    expect(canPlace(ROOM, s, t2!, { at: 'spot', spot: spot! })).toEqual({ ok: false, reason: 'taken' });
    expect(canPlace(ROOM, s, t1!, { at: 'spot', spot: spot! })).toEqual({ ok: true });
  });

  it('ゴミはどこにもしまえない', () => {
    const s = addTrash(ROOM, empty(), { id: 'trash1', kind: 'paper', r: 0.2, tint: 0 }, 5, 5);
    expect(canPlace(ROOM, s, 'trash1', { at: 'shelf', level: 1 })).toEqual({ ok: false, reason: 'kind' });
    expect(canPlace(ROOM, s, 'trash1', { at: 'spot', spot: spotIds('toy')[0]! })).toEqual({ ok: false, reason: 'kind' });
  });

  it('段がいっぱいなら入らない。同じ段の中で動かすだけなら入る', () => {
    const [a, b] = innerRange(ROOM);
    const row: string[] = [];
    for (const id of books) {
      if (usedWidth(ROOM, [...row, id]) > b - a) break;
      row.push(id);
    }
    const next = books[row.length];
    expect(next).toBeDefined();
    const full: RoomState = { ...empty(), levels: [[], row, []] };
    expect(freeWidth(ROOM, full, 1)).toBeLessThan(ROOM.shapes.book.w + 0.015);
    expect(canPlace(ROOM, full, next!, { at: 'shelf', level: 1 })).toEqual({ ok: false, reason: 'full' });
    expect(canPlace(ROOM, full, row[0]!, { at: 'shelf', level: 1 })).toEqual({ ok: true });
  });
});

describe('しまう・取り出す・床に置く・捨てる', () => {
  it('差し込むと、後ろの本がずれて、空きは右端に残る', () => {
    const [n1, n2, n3] = books;
    let s: RoomState = { ...empty(), levels: [[], [n1!, n2!], []] };
    s = placeOnFloor(ROOM, s, n3!, 5, 5);
    s = insertBook(ROOM, s, n3!, 1, 1);
    expect(s.levels[1]).toEqual([n1, n3, n2]);
    expect(s.floor[n3!]).toBeUndefined();
    const slots = rowSlots(ROOM, s.levels[1]!);
    expect(slots[0]!.y1).toBeCloseTo(innerRange(ROOM)[1], 9);
    for (let i = 1; i < slots.length; i++) expect(slots[i]!.y1).toBeLessThan(slots[i - 1]!.y0);
  });

  it('同じ段の中で並べ替えられる。ほかの段へも移せる', () => {
    const [n1, n2, n3] = books;
    const s: RoomState = { ...empty(), levels: [[], [n1!, n2!, n3!], []] };
    expect(insertBook(ROOM, s, n1!, 1, 2).levels[1]).toEqual([n2, n3, n1]);
    expect(insertBook(ROOM, s, n3!, 1, 0).levels[1]).toEqual([n3, n1, n2]);
    const moved = insertBook(ROOM, s, n2!, 2, 0);
    expect(moved.levels).toEqual([[], [n1, n3], [n2]]);
  });

  it('しまってある物を取り出して、床に置ける（本棚からも、決まった置き場からも）', () => {
    const [n1, n2] = books;
    const [spot] = spotIds('mug');
    let s: RoomState = { ...empty(), levels: [[n1!, n2!], [], []] };
    s = putInSpot(ROOM, s, mugs[0]!, spot!);
    s = placeOnFloor(ROOM, s, n1!, 5, 5);
    expect(s.levels[0]).toEqual([n2]);
    expect(locate(s, n1!)).toMatchObject({ at: 'floor' });
    s = placeOnFloor(ROOM, s, mugs[0]!, 6, 6);
    expect(s.spots[spot!]).toBeUndefined();
    expect(locate(s, mugs[0]!)).toMatchObject({ at: 'floor' });
  });

  it('決まった置き場から、べつの空いている置き場へ移せる', () => {
    const [a, b] = spotIds('cushion');
    let s = putInSpot(ROOM, empty(), cushions[0]!, a!);
    s = putInSpot(ROOM, s, cushions[0]!, b!);
    expect(s.spots).toEqual({ [b!]: cushions[0] });
    expect(locate(s, cushions[0]!)).toEqual({ at: 'spot', spot: b });
  });

  it('床に置くと、家具やゴミ箱にめり込まないところ（家具の前）へずれる', () => {
    for (const id of [books[0]!, toys[0]!, cushions[0]!, plants[0]!, clothes[0]!]) {
      // 床に置いたときの半径（本・おもちゃ・クッションは、いちばん長い辺の半分と同じ。植木鉢は立てて置くので、高さは入らない）
      const r = floorRadius(ROOM, empty(), id);
      for (const f of footprints(ROOM)) {
        const s = placeOnFloor(ROOM, empty(), id, (f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2);
        const p = s.floor[id]!;
        expect(onFreeFloor(p.x, p.y, r)).toBe(true);
        if (f.push === 'x') expect(p.x).toBeGreaterThan(f.x1);
        else expect(p.y).toBeGreaterThan(f.y1);
      }
      const b = placeOnFloor(ROOM, empty(), id, ROOM.bin.x, ROOM.bin.y).floor[id]!;
      expect(Math.hypot(b.x - ROOM.bin.x, b.y - ROOM.bin.y)).toBeGreaterThan(ROOM.bin.r);
      const c = placeOnFloor(ROOM, empty(), id, -3, 99).floor[id]!;
      expect(c.x).toBeGreaterThan(0);
      expect(c.y).toBeLessThan(ROOM.size.d);
    }
  });

  it('ゴミ箱と壁のすきまより大きい物でも、ゴミ箱にめり込まない（壁ぞいに横へずれる）', () => {
    const { bin } = ROOM;
    for (const r of [0.2, 0.44, 0.5, 0.6]) {
      for (let deg = 0; deg < 360; deg += 15) {
        const a = (deg * Math.PI) / 180;
        const p = clampToFloor(ROOM, bin.x + Math.cos(a) * 0.3, bin.y + Math.sin(a) * 0.3, r);
        expect(Math.hypot(p.x - bin.x, p.y - bin.y), `${r} ${deg}`).toBeGreaterThan(bin.r + r);
        expect(onFreeFloor(p.x, p.y, r), `${r} ${deg}`).toBe(true);
      }
    }
  });

  it('ゴミを捨てると消える。しまう物は捨てられない', () => {
    let s = addTrash(ROOM, empty(), { id: 'trash1', kind: 'paper', r: 0.2, tint: 0 }, 5, 5);
    s = placeOnFloor(ROOM, s, books[0]!, 6, 6);
    expect(isClean(s)).toBe(false);
    const t = throwAway(ROOM, s, 'trash1');
    expect(locate(t, 'trash1')).toEqual({ at: 'gone' });
    expect(t.trash).toEqual({});
    expect(throwAway(ROOM, t, books[0]!)).toBe(t);
    expect(isClean(insertBook(ROOM, t, books[0]!, 1, 0))).toBe(true);
  });

  it('最初の状態から全部片付けると、きれいになる', () => {
    for (const seed of [11, 12, 13]) {
      let s = initialState(ROOM, seed);
      for (const id of Object.keys(s.floor)) {
        if (s.trash[id]) {
          s = throwAway(ROOM, s, id);
          continue;
        }
        if (kindOf(ROOM, s, id) === 'book') {
          const level = ROOM.bookshelf.levels.findIndex((_, i) => canPlace(ROOM, s, id, { at: 'shelf', level: i }).ok);
          expect(level, id).toBeGreaterThanOrEqual(0);
          s = insertBook(ROOM, s, id, level, 0);
          continue;
        }
        if (isSpread(s, id)) {
          // 広げてある服は、たたむまでしまえない
          expect(spotsOf(ROOM).some((sp) => canPlace(ROOM, s, id, { at: 'spot', spot: sp.id }).ok)).toBe(false);
          s = fold(ROOM, s, id);
        }
        const spot = spotsOf(ROOM).find((sp) => canPlace(ROOM, s, id, { at: 'spot', spot: sp.id }).ok);
        expect(spot, id).toBeDefined();
        s = putInSpot(ROOM, s, id, spot!.id);
      }
      expect(isClean(s)).toBe(true);
      expect(Object.keys(s.spread ?? {})).toEqual([]);
      checkConsistent(s);
    }
  });
});

describe('服を広げる・たたむ', () => {
  const shirt = clothes.find((id) => id.startsWith('shirt'))!;
  const socks = clothes.find((id) => id.startsWith('socks'))!;
  const area = (s: RoomState, id: string) => {
    const b = boxOf(ROOM, s, id)!;
    return { w: b.x1 - b.x0, d: b.y1 - b.y0, h: b.z1 - b.z0, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 };
  };

  it('最初に床に出ている服は広げてあって、しまってある服はたたんである', () => {
    for (const seed of [1, 2, 3]) {
      const s = initialState(ROOM, seed);
      for (const id of clothes) expect(isSpread(s, id), id).toBe(id in s.floor);
      checkConsistent(s);
    }
  });

  it('広げてある服は大きくて低い。たたむと、その場でたたんだ大きさになる', () => {
    for (const id of [shirt, socks]) {
      const sh = ROOM.shapes[ROOM.items.find((it) => it.id === id)!.shape];
      let s = placeOnFloor(ROOM, empty(), id, 5, 5, false, true);
      expect(isSpread(s, id)).toBe(true);
      const big = area(s, id);
      [big.w, big.d, big.h].forEach((v, i) => expect(v).toBeCloseTo([sh.spread!.w, sh.spread!.d, sh.spread!.h][i]!, 9));
      s = fold(ROOM, s, id);
      expect(isSpread(s, id)).toBe(false);
      const small = area(s, id);
      [small.w, small.d, small.h].forEach((v, i) => expect(v).toBeCloseTo([sh.w, sh.d, sh.h][i]!, 9));
      expect(small.cx).toBeCloseTo(big.cx, 9);
      expect(small.cy).toBeCloseTo(big.cy, 9);
      // たたんである服は、もう一度たたんでも変わらない
      expect(fold(ROOM, s, id)).toBe(s);
    }
  });

  it('広げてある服はしまえない（合わない置き場なら、合わないほうを先に言う）。たたむとしまえる', () => {
    let s = placeOnFloor(ROOM, empty(), shirt, 5, 5, false, true);
    const clothSpot = spotIds('cloth')[0]!;
    expect(canPlace(ROOM, s, shirt, { at: 'spot', spot: clothSpot })).toEqual({ ok: false, reason: 'spread' });
    expect(canPlace(ROOM, s, shirt, { at: 'spot', spot: spotIds('toy')[0]! })).toEqual({ ok: false, reason: 'kind' });
    // つまんでいるあいだ（床から抜いた状態）でも、広げてあるのはわかる
    expect(canPlace(ROOM, liftOut(ROOM, s, shirt), shirt, { at: 'spot', spot: clothSpot })).toEqual({ ok: false, reason: 'spread' });
    s = fold(ROOM, s, shirt);
    expect(canPlace(ROOM, s, shirt, { at: 'spot', spot: clothSpot })).toEqual({ ok: true });
    s = putInSpot(ROOM, s, shirt, clothSpot);
    expect(locate(s, shirt)).toEqual({ at: 'spot', spot: clothSpot });
    checkConsistent({ ...s, levels: s.levels, floor: Object.fromEntries(ROOM.items.filter((it) => it.id !== shirt).map((it) => [it.id, { x: 5, y: 5, z: 0, turn: false }])) });
  });

  it('広げてある服の上に乗っていた物は、たたむと下りる（はみ出していた物は床まで）', () => {
    // 家具・猫・ゴミ箱から離れた、床のまんなか
    let s = placeOnFloor(ROOM, empty(), shirt, 3, 2.8, false, true);
    // 服の角のほう（たたむと服からはずれる所）と、真ん中に乗せる
    s = placeOnFloor(ROOM, s, toys[0]!, 3.65, 3.35);
    s = placeOnFloor(ROOM, s, toys[1]!, 3, 2.8);
    const spreadH = ROOM.shapes.shirt.spread!.h;
    expect(s.floor[toys[0]!]!.z).toBeCloseTo(spreadH, 9);
    expect(s.floor[toys[1]!]!.z).toBeCloseTo(spreadH, 9);
    s = fold(ROOM, s, shirt);
    expect(s.floor[toys[0]!]!.z).toBe(0);
    expect(s.floor[toys[1]!]!.z).toBeCloseTo(ROOM.shapes.shirt.h, 9);
  });

  it('床の上で動かしても広げたまま。棚から床に下ろした服はたたんだまま。猫が落とすとき（spread）は広がる', () => {
    let s = placeOnFloor(ROOM, empty(), shirt, 5, 5, false, true);
    s = placeOnFloor(ROOM, s, shirt, 3, 6);
    expect(isSpread(s, shirt)).toBe(true);
    s = putInSpot(ROOM, fold(ROOM, s, shirt), shirt, spotIds('cloth')[0]!);
    s = placeOnFloor(ROOM, s, shirt, 5, 5);
    expect(isSpread(s, shirt)).toBe(false);
    s = putInSpot(ROOM, s, shirt, spotIds('cloth')[0]!);
    s = placeOnFloor(ROOM, s, shirt, 5, 5, false, true);
    expect(isSpread(s, shirt)).toBe(true);
    // 服でない物は広がらない
    expect(isSpread(placeOnFloor(ROOM, empty(), books[0]!, 5, 5, false, true), books[0]!)).toBe(false);
  });

  it('広げた服は、広げた大きさで壁や家具から離して置く', () => {
    const r = floorRadius(ROOM, placeOnFloor(ROOM, empty(), shirt, 5, 5, false, true), shirt);
    expect(r).toBeCloseTo(Math.max(ROOM.shapes.shirt.spread!.w, ROOM.shapes.shirt.spread!.d) / 2, 9);
    const s = placeOnFloor(ROOM, empty(), shirt, 0.1, 9.9, false, true);
    const b = boxOf(ROOM, s, shirt)!;
    expect(b.x0).toBeGreaterThan(0);
    expect(b.y1).toBeLessThan(ROOM.size.d);
  });
});
