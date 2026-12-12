import { describe, expect, it } from 'vitest';
import { ROOM } from './helpers';
import { clampCamera, edgePush, initialCamera, panBy, viewOf, withInsets, zoomAround } from '../src/view/camera';
import { roomViewBox } from '../src/view/layout';

const FULL = roomViewBox(ROOM);
const MAX = 2.5;
/** 縦長のスマホ（374 × 730）と、横長の PC（1264 × 708） */
const PHONE = 374 / 730;
const PC = 1264 / 708;

const contains = (outer: { x: number; y: number; w: number; h: number }, inner: typeof outer) =>
  outer.x <= inner.x + 1e-6 && outer.y <= inner.y + 1e-6 && outer.x + outer.w >= inner.x + inner.w - 1e-6 && outer.y + outer.h >= inner.y + inner.h - 1e-6;

describe('カメラ（拡大・移動）', () => {
  it('はじめは部屋全体が入って、縦横比は画面と同じ', () => {
    for (const aspect of [PHONE, PC, 1]) {
      const v = viewOf(FULL, aspect, initialCamera(FULL));
      expect(contains(v, FULL)).toBe(true);
      expect(v.w / v.h).toBeCloseTo(aspect, 9);
      // どちらかの向きは、ぴったり部屋の大きさ
      expect(Math.min(v.w - FULL.w, v.h - FULL.h)).toBeCloseTo(0, 9);
    }
  });

  it('拡大しても、指のあいだの点は画面の同じ所にとどまる', () => {
    const cam = initialCamera(FULL);
    const v0 = viewOf(FULL, PC, cam);
    // 部屋の真ん中あたり（拡大しても、はみ出さない所）
    const X = FULL.x + FULL.w * 0.5;
    const Y = FULL.y + FULL.h * 0.55;
    const next = zoomAround(FULL, PC, cam, 1.8, X, Y, MAX);
    const v1 = viewOf(FULL, PC, next);
    expect(next.zoom).toBeCloseTo(1.8, 9);
    expect((X - v1.x) / v1.w).toBeCloseTo((X - v0.x) / v0.w, 6);
    expect((Y - v1.y) / v1.h).toBeCloseTo((Y - v0.y) / v0.h, 6);
  });

  it('倍率は 1〜上限に収まる', () => {
    const cam = initialCamera(FULL);
    expect(zoomAround(FULL, PHONE, cam, 0.3, 0, 0, MAX).zoom).toBe(1);
    expect(zoomAround(FULL, PHONE, cam, 10, 0, 0, MAX).zoom).toBe(MAX);
  });

  it('見える範囲は部屋の外に出ない（部屋より広い向きは真ん中）', () => {
    for (const aspect of [PHONE, PC]) {
      let cam = zoomAround(FULL, aspect, initialCamera(FULL), 2, FULL.x, FULL.y, MAX);
      for (const [dx, dy] of [
        [-5000, 0],
        [5000, 0],
        [0, -5000],
        [0, 5000],
        [3000, -3000],
      ] as const) {
        cam = panBy(FULL, aspect, cam, dx, dy, MAX);
        const v = viewOf(FULL, aspect, cam);
        if (v.w <= FULL.w) expect(contains({ x: FULL.x, y: v.y, w: FULL.w, h: v.h }, v)).toBe(true);
        else expect(v.x + v.w / 2).toBeCloseTo(FULL.x + FULL.w / 2, 6);
        if (v.h <= FULL.h) expect(contains({ x: v.x, y: FULL.y, w: v.w, h: FULL.h }, v)).toBe(true);
        else expect(v.y + v.h / 2).toBeCloseTo(FULL.y + FULL.h / 2, 6);
      }
    }
  });

  it('全体が見えているときは、動かしても動かない', () => {
    const cam = initialCamera(FULL);
    expect(panBy(FULL, PHONE, cam, 100, -80, MAX)).toEqual(cam);
  });

  it('画面の大きさが変わったら、はみ出した分を戻す', () => {
    const cam = panBy(FULL, PC, zoomAround(FULL, PC, initialCamera(FULL), 2.5, FULL.x, FULL.y, MAX), -9999, -9999, MAX);
    const v = viewOf(FULL, PHONE, clampCamera(FULL, PHONE, cam, MAX));
    expect(v.x).toBeGreaterThanOrEqual(FULL.x - 1e-6);
    expect(v.y).toBeGreaterThanOrEqual(FULL.y - 1e-6);
  });

  it('画面のはしに近いほど、その向きに強く押す', () => {
    const rect = { left: 0, top: 100, width: 400, height: 600 };
    expect(edgePush(200, 400, rect, 40)).toEqual({ dx: 0, dy: 0 });
    expect(edgePush(20, 400, rect, 40).dx).toBeCloseTo(-0.5, 9);
    expect(edgePush(399, 400, rect, 40).dx).toBeCloseTo(39 / 40, 9);
    expect(edgePush(200, 90, rect, 40).dy).toBe(-1);
    expect(edgePush(200, 690, rect, 40).dy).toBeCloseTo(0.75, 9);
  });

  it('上のはしで押さないようにもできる', () => {
    const rect = { left: 0, top: 100, width: 400, height: 600 };
    expect(edgePush(200, 90, rect, 40, 'up').dy).toBe(0);
    expect(edgePush(200, 120, rect, 40, 'up').dy).toBe(0);
    // 下と横は、今までどおり
    expect(edgePush(200, 690, rect, 40, 'up').dy).toBeCloseTo(0.75, 9);
    expect(edgePush(20, 90, rect, 40, 'up')).toEqual({ dx: -0.5, dy: 0 });
  });

  it('下のはしで押さないようにもできる（よその部屋の物を、下の部屋のタブへ持っていくとき）', () => {
    const rect = { left: 0, top: 100, width: 400, height: 600 };
    expect(edgePush(200, 690, rect, 40, 'down').dy).toBe(0);
    expect(edgePush(200, 720, rect, 40, 'down').dy).toBe(0);
    // 上と横は、今までどおり
    expect(edgePush(200, 90, rect, 40, 'down').dy).toBe(-1);
    expect(edgePush(399, 690, rect, 40, 'down')).toEqual({ dx: 39 / 40, dy: 0 });
  });

  it('上下にバーが重なるときは、見せたい範囲がバーのあいだにちょうど来る', () => {
    // 画面の高さ 800px、上のバー 90px・下のバー 150px → あいだは 560px
    const safe = 560;
    const top = 90;
    const bottom = 150;
    const v = viewOf(FULL, 374 / safe, initialCamera(FULL));
    const all = withInsets(v, safe, top, bottom);
    const k = all.h / (safe + top + bottom); // 1px が何単位か
    expect(all.w / all.h).toBeCloseTo(374 / (safe + top + bottom), 9);
    expect(all.x).toBe(v.x);
    expect(all.w).toBe(v.w);
    // 見せたい範囲の上は、上から 90px の所。下は、下から 150px の所
    expect((v.y - all.y) / k).toBeCloseTo(top, 6);
    expect((all.y + all.h - (v.y + v.h)) / k).toBeCloseTo(bottom, 6);
    // 部屋全体が、バーのあいだに入っている
    expect(contains(v, FULL)).toBe(true);
    // すき間がなければ、そのまま
    expect(withInsets(v, safe, 0, 0)).toEqual(v);
  });
});
