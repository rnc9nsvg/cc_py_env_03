import { sillRange, spotOf } from '../data/room';
import { randInt, shuffle } from '../lib/rng';
import type { Dest, RoomDef, RoomState, Spot } from '../types';
import { clampToFloor, floorRadius, storedPose } from './room';

/** 猫のふるまい。時間（ms）と乱数は外から渡す。描画とは分けてある */

export interface CatConfig {
  /** 1回に回る家具の数 */
  stops: readonly [number, number];
  /** 家具1つで落とす物の数 */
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

export type Furniture = 'bookshelf' | 'toyShelf' | 'mugShelf' | 'sofa' | 'windowsill' | 'basket';

export interface MessStep {
  id: string;
  /** どの家具から落とすか（MessPlan.stops の何番目か） */
  stop: number;
  /** 落とす前にあった場所（そこにもう無ければ落とさない） */
  from: Dest;
  at: number;
  to: { x: number; y: number; turn: boolean };
}

/** 猫が飛び乗る家具1つ分 */
export interface CatStop {
  furniture: Furniture;
  /** 飛び乗る場所 */
  spot: P3;
  /** 飛び乗り始める時刻（休む場所か、前の家具から） */
  jumpAt: number;
  /** 次の家具へ飛び移り始める・飛び降り始める時刻 */
  leaveAt: number;
}

export interface MessPlan {
  start: number;
  /** 休む場所 */
  from: P3;
  /** 回る家具（この順に飛び乗る）。家具ごとに、落とす物は steps にある */
  stops: CatStop[];
  steps: MessStep[];
  /** 休む場所に戻る時刻 */
  end: number;
}

const JUMP_HEIGHT = 1.2;

export const FURNITURE_OF: Record<Spot['kind'], Furniture> = { toy: 'toyShelf', mug: 'mugShelf', cushion: 'sofa', plant: 'windowsill', cloth: 'basket' };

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
    case 'windowsill': {
      // 植木鉢のあいだの板の上に乗る
      const w = sillRange(room);
      return { x: clamp(cx, w.x0 + 0.7, w.x1 - 0.5), y: room.windowsill.depth * 0.5, z: w.z };
    }
    case 'basket': {
      // かごの縁に乗る
      const k = room.basket;
      return { x: clamp(cx, k.x0 + 0.7, k.x1 - 0.5), y: k.depth * 0.5, z: k.height };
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
    case 'windowsill':
      return { face: 'y', plane: room.windowsill.depth };
    case 'basket':
      return { face: 'y', plane: room.basket.depth };
  }
}

/**
 * どの家具のどの物を落とすか、いつ・どこに落とすかを決める。落とせる物がなければ null。
 * 物がある家具を cfg.stops の数だけ（重ならないように）選んで、順に飛び乗る。
 * 家具ごとに（本棚なら、さらに段を1つ選んで）、そこから cfg.items の数だけ落とす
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
  const furniture = shuffle(rng, [...all.keys()]);
  const nStops = Math.min(furniture.length, randInt(rng, cfg.stops[0], cfg.stops[1]));
  const stops: CatStop[] = [];
  const steps: MessStep[] = [];
  let t = now;
  for (const f of furniture.slice(0, nStops)) {
    const gs = all.get(f) ?? [];
    const g = gs[Math.floor(rng() * gs.length)] ?? [];
    const count = Math.min(g.length, randInt(rng, cfg.items[0], cfg.items[1]));
    const chosen = shuffle(rng, g)
      .slice(0, count)
      .map((h) => ({ ...h, pose: storedPose(room, s, h.id) }));
    if (chosen.length === 0) continue;
    const cx = chosen.reduce((a, c) => a + (c.pose?.x ?? 0), 0) / chosen.length;
    const cy = chosen.reduce((a, c) => a + (c.pose?.y ?? 0), 0) / chosen.length;

    const front = frontOf(room, f);
    const firstAt = t + cfg.jumpMs + cfg.firstDropMs;
    chosen.forEach((c, i) => {
      const out = front.plane + 0.4 + rng() * cfg.scatter;
      const side = (rng() - 0.5) * 1.2;
      const [x, y] = front.face === 'x' ? [out, (c.pose?.y ?? cy) + side] : [(c.pose?.x ?? cx) + side, out];
      const p = clampToFloor(room, x, y, floorRadius(room, s, c.id));
      steps.push({ id: c.id, stop: stops.length, from: c.from, at: firstAt + i * cfg.dropIntervalMs, to: { ...p, turn: rng() < 0.5 } });
    });
    const leaveAt = firstAt + (chosen.length - 1) * cfg.dropIntervalMs + cfg.stayMs;
    stops.push({ furniture: f, spot: perch(room, f, cx, cy), jumpAt: t, leaveAt });
    t = leaveAt;
  }
  if (stops.length === 0) return null;
  return {
    start: now,
    from: { x: room.catRest.x, y: room.catRest.y, z: 0 },
    stops,
    steps,
    end: t + cfg.jumpMs,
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
  let prev = plan.from;
  for (const st of plan.stops) {
    if (now < st.jumpAt + cfg.jumpMs) return { ...arc(prev, st.spot, (now - st.jumpAt) / cfg.jumpMs), paw };
    if (now < st.leaveAt) return { ...st.spot, paw };
    prev = st.spot;
  }
  const leaveAt = plan.end - cfg.jumpMs;
  if (now < plan.end) return { ...arc(prev, plan.from, (now - leaveAt) / cfg.jumpMs), paw };
  return { ...plan.from, paw: false };
}
