import { describe, expect, it } from 'vitest';
import { ROOM } from '../src/data/room';
import { project, unproject, yOnPlaneX } from '../src/iso/project';
import { innerRange, slotsOf } from '../src/state/room';
import type { RoomState } from '../src/types';
import { roomViewBox } from '../src/view/layout';
import { binHit, floorBelow, insertIndex, levelAt, levelQuad, targetAt } from '../src/view/targets';

const centerOf = (q: readonly (readonly [number, number])[]) =>
  [q.reduce((a, p) => a + p[0], 0) / q.length, q.reduce((a, p) => a + p[1], 0) / q.length] as const;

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
    const [X] = project(ROOM.shelf.depth, 3.3, 2.0);
    expect(yOnPlaneX(X, ROOM.shelf.depth)).toBeCloseTo(3.3, 9);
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

describe('どこに置こうとしているか', () => {
  const s: RoomState = {
    levels: [['z01'], ['n01', 'n02', 'n03'], []],
    floor: { n04: { x: 5, y: 5, turn: false }, trash1: { x: 6, y: 6, turn: false } },
    trash: { trash1: { id: 'trash1', r: 0.2 } },
  };

  it('段の真ん中ならその段。遠ければどの段でもない', () => {
    ROOM.shelf.levels.forEach((_, i) => {
      const [X, Y] = centerOf(levelQuad(ROOM, i));
      expect(levelAt(ROOM, X, Y, 0)).toBe(i);
    });
    const [X, Y] = project(8, 8, 0);
    expect(levelAt(ROOM, X, Y, 20)).toBeNull();
  });

  it('段の少し外でも、snap の距離までなら「近い」とみなす', () => {
    const q = levelQuad(ROOM, 2);
    const [X] = centerOf(q);
    // 上の段の上の辺（斜めなので、真ん中の位置での高さ）より、10 だけ上
    const Y = (q[2]![1] + q[3]![1]) / 2 - 10;
    expect(levelAt(ROOM, X, Y, 0)).toBeNull();
    expect(levelAt(ROOM, X, Y, 30)).toBe(2);
  });

  it('差し込む位置：左端なら0番目、本の並びのあいだならそのあいだ、右なら最後', () => {
    const lv = 1;
    const slots = slotsOf(ROOM, s.levels[lv]!);
    const at = (y: number) => insertIndex(ROOM, s, lv, project(ROOM.shelf.depth, y, 2)[0], null);
    expect(at(innerRange(ROOM)[1] - 0.01)).toBe(0);
    expect(at((slots[0]!.y0 + slots[1]!.y1) / 2 - 0.05)).toBe(1);
    expect(at(innerRange(ROOM)[0] + 0.1)).toBe(3);
    // 動かしている本は数えない
    expect(insertIndex(ROOM, s, lv, project(ROOM.shelf.depth, innerRange(ROOM)[0] + 0.1, 2)[0], 'n01')).toBe(2);
  });

  it('本を合う段の上で離すと入る、合わない段だと入らない', () => {
    const [X1, Y1] = centerOf(levelQuad(ROOM, 1));
    expect(targetAt(ROOM, s, 'n04', X1, Y1, 10)).toMatchObject({ kind: 'level', level: 1, ok: true });
    const [X0, Y0] = centerOf(levelQuad(ROOM, 0));
    const t = targetAt(ROOM, s, 'n04', X0, Y0, 10);
    expect(t).toMatchObject({ kind: 'level', level: 0, ok: false });
    if (t.kind === 'level') expect(t.below.x).toBe(ROOM.shelf.depth);
  });

  it('紙くずはゴミ箱の上ならゴミ箱へ、段の上でも床に落ちる', () => {
    const [bx, by] = project(ROOM.bin.x, ROOM.bin.y, ROOM.bin.h);
    expect(binHit(ROOM, bx, by, 0)).toBe(true);
    expect(targetAt(ROOM, s, 'trash1', bx, by, 10)).toEqual({ kind: 'bin', ok: true });
    const [X1, Y1] = centerOf(levelQuad(ROOM, 1));
    expect(targetAt(ROOM, s, 'trash1', X1, Y1, 10).kind).toBe('floor');
  });

  it('床の上ならその場所、壁の上ならその壁の足もと', () => {
    const [X, Y] = project(6, 3, 0);
    const p = floorBelow(X, Y);
    expect(p.x).toBeCloseTo(6, 9);
    expect(p.y).toBeCloseTo(3, 9);
    const [wx, wy] = project(0, 7, 3); // 左の壁の高いところ
    const q = floorBelow(wx, wy);
    expect(q.x).toBe(0);
    expect(q.y).toBeCloseTo(7, 9);
    const [rx, ry] = project(4, 0, 4); // 右の壁の高いところ
    const r = floorBelow(rx, ry);
    expect(r.x).toBeCloseTo(4, 9);
    expect(r.y).toBe(0);
  });
});
