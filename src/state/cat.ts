import { spotOf } from '../data/room';
import { randInt, shuffle } from '../lib/rng';
import type { Dest, RoomDef, RoomState, Spot } from '../types';
import { clampToFloor, floorRadius, storedPose } from './room';

/** 猫のふるまい。時間（ms）と乱数は外から渡す。描画とは分けてある */

export interface CatConfig {
  items: readonly [number, number];
  jumpMs: number;
  firstDropMs: number;
  dropIntervalMs: number;
  stayMs: number;
  scatter: number;
}

export interface P3 {
  x: number;
  y: number;
  z: number;
}

export type Furniture = 'bookshelf' | 'toyShelf' | 'mugShelf' | 'sofa';

export interface MessStep {
  id: string;
  /** 落とす前にあった場所（そこにもう無ければ落とさない） */
  from: Dest;
  at: number;
  to: { x: number; y: number; turn: boolean };
}

export interface MessPlan {
  furniture: Furniture;
  start: number;
  /** 休む場所 */
  from: P3;
  /** 飛び乗る場所 */
  spot: P3;
  steps: MessStep[];
  /** 飛び降り始める時刻 */
  leaveAt: number;
  /** 休む場所に戻る時刻 */
  end: number;
}

const JUMP_HEIGHT = 1.2;

const FURNITURE_OF: Record<Spot['kind'], Furniture> = { toy: 'toyShelf', mug: 'mugShelf', cushion: 'sofa' };

interface Held {
  id: string;
  from: Dest;
}

/** 家具ごとに、落とせる物のまとまり（本棚は段ごと、ほかは家具ごと） */
function groups(room: RoomDef, s: RoomState, busyId: string | null): Map<Furniture, Held[][]> {
  const out = new Map<Furniture, Held[][]>();
  const add = (f: Furniture, g: Held[]) => {
    if (g.length) out.set(f, [...(out.get(f) ?? []), g]);
  };
  s.levels.forEach((ids, level) => add('bookshelf', ids.filter((id) => id !== busyId).map((id) => ({ id, from: { at: 'shelf', level } }))));
  const bySpot = new Map<Furniture, Held[]>();
  for (const [spot, id] of Object.entries(s.spots)) {
    const sp = spotOf(room, spot);
    if (!sp || id === busyId) continue;
    const f = FURNITURE_OF[sp.kind];
    bySpot.set(f, [...(bySpot.get(f) ?? []), { id, from: { at: 'spot', spot } }]);
  }
  for (const [f, g] of bySpot) add(f, g);
  return out;
}

/** 家具の上の、猫が乗る場所。物の真ん中（cx, cy）に寄せる */
function perch(room: RoomDef, f: Furniture, cx: number, cy: number): P3 {
  const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
  switch (f) {
    case 'bookshelf': {
      const b = room.bookshelf;
      return { x: b.depth * 0.64, y: clamp(cy, b.y0 + 0.5, b.y1 - 0.5), z: b.height };
    }
    case 'toyShelf': {
      const t = room.toyShelf;
      return { x: clamp(cx, t.x0 + 0.7, t.x1 - 0.5), y: t.depth * 0.5, z: t.height };
    }
    case 'mugShelf': {
      const m = room.mugShelf;
      return { x: clamp(cx, m.x0 + 0.7, m.x1 - 0.5), y: m.depth * 0.5, z: m.z + m.board * 2 + m.gap };
    }
    case 'sofa': {
      const s = room.sofa;
      return { x: s.back + 0.45, y: clamp(cy, s.y0 + 0.6, s.y1 - 0.6), z: s.backH };
    }
  }
}

/** 家具の前の面（落とした物はこの前の床に散らばる）。'x' なら x = plane の面 */
function frontOf(room: RoomDef, f: Furniture): { face: 'x' | 'y'; plane: number } {
  switch (f) {
    case 'bookshelf':
      return { face: 'x', plane: room.bookshelf.depth };
    case 'sofa':
      return { face: 'x', plane: room.sofa.depth };
    case 'toyShelf':
      return { face: 'y', plane: room.toyShelf.depth };
    case 'mugShelf':
      return { face: 'y', plane: room.mugShelf.depth };
  }
}

/**
 * どの家具のどの物を落とすか、いつ・どこに落とすかを決める。落とせる物がなければ null。
 * 家具を1つ選んで（本棚なら、さらに段を1つ選んで）、そこから1〜3個
 */
export function planMess(
  room: RoomDef,
  s: RoomState,
  now: number,
  rng: () => number,
  cfg: CatConfig,
  busyId: string | null = null,
): MessPlan | null {
  const all = groups(room, s, busyId);
  const furniture = [...all.keys()];
  if (furniture.length === 0) return null;
  const f = furniture[Math.floor(rng() * furniture.length)] as Furniture;
  const gs = all.get(f) ?? [];
  const g = gs[Math.floor(rng() * gs.length)] ?? [];
  const count = Math.min(g.length, randInt(rng, cfg.items[0], cfg.items[1]));
  const chosen = shuffle(rng, g)
    .slice(0, count)
    .map((h) => ({ ...h, pose: storedPose(room, s, h.id) }));
  if (chosen.length === 0) return null;
  const cx = chosen.reduce((a, c) => a + (c.pose?.x ?? 0), 0) / chosen.length;
  const cy = chosen.reduce((a, c) => a + (c.pose?.y ?? 0), 0) / chosen.length;

  const front = frontOf(room, f);
  const firstAt = now + cfg.jumpMs + cfg.firstDropMs;
  const steps: MessStep[] = chosen.map((c, i) => {
    const out = front.plane + 0.4 + rng() * cfg.scatter;
    const side = (rng() - 0.5) * 1.2;
    const [x, y] = front.face === 'x' ? [out, (c.pose?.y ?? cy) + side] : [(c.pose?.x ?? cx) + side, out];
    const p = clampToFloor(room, x, y, floorRadius(room, s, c.id));
    return { id: c.id, from: c.from, at: firstAt + i * cfg.dropIntervalMs, to: { ...p, turn: rng() < 0.5 } };
  });
  const last = steps[steps.length - 1]?.at ?? firstAt;
  const leaveAt = last + cfg.stayMs;
  return {
    furniture: f,
    start: now,
    from: { x: room.catRest.x, y: room.catRest.y, z: 0 },
    spot: perch(room, f, cx, cy),
    steps,
    leaveAt,
    end: leaveAt + cfg.jumpMs,
  };
}

function arc(a: P3, b: P3, u: number): P3 {
  const k = Math.min(Math.max(u, 0), 1);
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k + JUMP_HEIGHT * Math.sin(Math.PI * k),
  };
}

/** いま猫がどこにいるか（plan が null なら休んでいる）。paw は「ちょい」と落とした直後 */
export function catPose(room: RoomDef, plan: MessPlan | null, now: number, cfg: CatConfig): P3 & { paw: boolean } {
  if (!plan) return { x: room.catRest.x, y: room.catRest.y, z: 0, paw: false };
  const paw = plan.steps.some((st) => now >= st.at && now < st.at + 300);
  if (now < plan.start + cfg.jumpMs) return { ...arc(plan.from, plan.spot, (now - plan.start) / cfg.jumpMs), paw };
  if (now < plan.leaveAt) return { ...plan.spot, paw };
  if (now < plan.end) return { ...arc(plan.spot, plan.from, (now - plan.leaveAt) / cfg.jumpMs), paw };
  return { ...plan.from, paw: false };
}
