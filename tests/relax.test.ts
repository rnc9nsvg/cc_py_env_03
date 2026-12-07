import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { LIVING, ROOMS } from '../src/data/room';
import { callNow, catRelaxes, makeHome, tickHome, type Home } from '../src/state/house';
import { isClean, messCount } from '../src/state/room';
import { isVisiting, type VisitConfig } from '../src/state/visit';
import type { RoomDef, RoomState } from '../src/types';
import { renderScene, type SceneUi } from '../src/view/render';
import { cleanRoom } from './helpers';

const GARDEN = ROOMS.find((r) => r.id === 'garden')!;
const cfg: VisitConfig = { ...CONFIG.visit, cat: CONFIG.cat, bird: CONFIG.bird, wind: CONFIG.wind };

function cleanHome(room: RoomDef, seed = 4): Home {
  return { ...makeHome(room, seed), state: cleanRoom(seed, room) };
}

function ui(room: RoomDef, relax: boolean, now = 1000, cat = { x: room.catRest.x, y: room.catRest.y, z: 0 }): SceneUi {
  return {
    now,
    drag: null,
    selected: null,
    cat: { ...cat, paw: false },
    bird: null,
    anims: new Map(),
    cleanAt: null,
    tosses: [],
    binBump: null,
    relax,
  };
}

/** くつろぐ猫の、CSS の動きの始まり（animation-delay の ms）。しっぽ・Zz・Zz の順 */
function delays(svg: string): number[] {
  return [...svg.matchAll(/class="cat-(?:sway|zz)" style="animation-duration:\d+ms;animation-delay:-(\d+)ms"/g)].map((m) => Number(m[1]));
}

describe('きれいにした後に眺める時間（くつろぐ猫）', () => {
  it('部屋がきれいになってから、散らかしに来るまで 30〜60秒', () => {
    expect(CONFIG.visit.waitSec).toEqual([30, 60]);
    for (const room of ROOMS) {
      for (let seed = 1; seed <= 10; seed++) {
        const h = cleanHome(room, seed);
        tickHome(h, 0, cfg, null);
        expect(h.visit.mode, room.id).toBe('wait');
        const at = (h.visit as { at: number }).at;
        expect(at, room.id).toBeGreaterThanOrEqual(30_000);
        expect(at, room.id).toBeLessThanOrEqual(60_000);
      }
    }
  });

  it('きれいなあいだはくつろいで、散らかっている部屋ではくつろがない', () => {
    for (const room of ROOMS) {
      const h = cleanHome(room);
      tickHome(h, 0, cfg, null);
      expect(catRelaxes(h), room.id).toBe(true);
      const messy = makeHome(room, 4);
      tickHome(messy, 0, cfg, null);
      expect(isClean(messy.state), room.id).toBe(false);
      expect(catRelaxes(messy), room.id).toBe(false);
    }
  });

  it('鳥（庭は風も）が来たら、まだ散らかっていなくても、くつろぐのをやめる。散らかしたあとも、くつろがない', () => {
    for (const [room, who] of [
      [LIVING, 'bird'],
      [LIVING, 'cat'],
      [GARDEN, 'wind'],
    ] as const) {
      const h = cleanHome(room);
      const c = { ...cfg, who };
      tickHome(h, 0, c, null);
      expect(callNow(h, 10, c, null)).toBe(true);
      expect(isVisiting(h.visit)).toBe(true);
      expect(isClean(h.state), `${room.id} ${who}`).toBe(true);
      expect(catRelaxes(h), `${room.id} ${who}`).toBe(false);
      for (let t = 10; t <= 60_000 && isVisiting(h.visit); t += 50) tickHome(h, t, c, null);
      expect(isVisiting(h.visit), `${room.id} ${who}`).toBe(false);
      expect(messCount(h.state), `${room.id} ${who}`).toBeGreaterThan(0);
      expect(catRelaxes(h), `${room.id} ${who}`).toBe(false);
    }
  });

  it('くつろぐ猫は、休む場所にいて relax のときだけ描く。ほかの所（家具の上など）では、いつもの猫', () => {
    for (const room of ROOMS) {
      const s: RoomState = cleanRoom(4, room);
      const yes = renderScene(room, s, ui(room, true));
      expect(yes, room.id).toContain('class="cat relax"');
      expect(yes.match(/class="cat-sway"/g)?.length, room.id).toBe(1);
      expect(yes.match(/class="cat-zz"/g)?.length, room.id).toBe(2);
      const no = renderScene(room, s, ui(room, false));
      expect(no, room.id).not.toContain('relax');
      expect(no, room.id).not.toContain('cat-sway');
      const away = renderScene(room, s, ui(room, true, 1000, { x: room.catRest.x, y: room.catRest.y, z: 1 }));
      expect(away, room.id).not.toContain('relax');
    }
  });

  it('描き直しても、しっぽと Zz の動きは最初に戻らない（いまの時刻から動きの始まりをずらす）', () => {
    const s = cleanRoom(4, LIVING);
    const a = delays(renderScene(LIVING, s, ui(LIVING, true, 1000)));
    const b = delays(renderScene(LIVING, s, ui(LIVING, true, 1700)));
    expect(a).toHaveLength(3);
    const periods = [CONFIG.cat.relaxTailMs, CONFIG.cat.relaxZzMs, CONFIG.cat.relaxZzMs];
    for (let i = 0; i < 3; i++) expect((b[i]! - a[i]! + periods[i]!) % periods[i]!).toBe(700);
    // 2つの Zz は、半分ずらして浮かぶ
    expect((a[2]! - a[1]! + CONFIG.cat.relaxZzMs) % CONFIG.cat.relaxZzMs).toBe(CONFIG.cat.relaxZzMs / 2);
  });

  it('くつろぐ猫には、文字（text）を使わない（CSS で動かす text は、Chromium で毎フレーム SVG 全体の layout が走って重いので）', () => {
    const texts = (relax: boolean) => renderScene(LIVING, cleanRoom(4, LIVING), ui(LIVING, relax)).split('<text').length;
    expect(texts(true)).toBe(texts(false));
  });
});
