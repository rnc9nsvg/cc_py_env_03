import { bedRange, DUVET_H, HOOK_OUT, sillRange, spotOf } from '../data/room';
import { randInt, shuffle } from '../lib/rng';
import type { Dest, Furniture, RoomDef, RoomState, ShapeId } from '../types';
import { canSpread, CAT_BODY, clampToFloor, floorRadius, stackIds, storedPose } from './room';

/** 猫のふるまい。時間（ms）と乱数は外から渡す。描画とは分けてある */

export interface CatConfig {
  /** 1回に回る家具の数 */
  stops: readonly [number, number];
  /** 家具1つで落とす物の数 */
  items: readonly [number, number];
  jumpMs: number;
  /** なでられてから（乗っている家具に着いてから）、休む場所へ飛び降りるまで（ms）。そのあいだ目を細めて、ハートが浮かぶ */
  petMs: number;
  firstDropMs: number;
  dropIntervalMs: number;
  stayMs: number;
  scatter: number;
}

/** 猫がほかの部屋の物を持ってくる（src/config.ts の cat.carry） */
export interface CarryConfig {
  /** 猫が来たときに、ほかの部屋の物を1個持ってくる割合（0 なら持ってこない） */
  chance: number;
  /** よその部屋に出ている物が、家じゅうでこの数になったら、もう持ってこない */
  max: number;
  /** 持ってくる物の形（猫がくわえられる小さい物） */
  shapes: readonly ShapeId[];
  /** 最初の家具に飛び乗ってから、持ってきた物を落とすまで（ms） */
  dropMs: number;
}

export interface P3 {
  x: number;
  y: number;
  z: number;
}

export type { Furniture };

export interface MessStep {
  id: string;
  /** どの家具から落とすか（MessPlan.stops の何番目か） */
  stop: number;
  /** 落とす前にあった場所（そこにもう無ければ落とさない） */
  from: Dest;
  at: number;
  /** 落ちる所。spread は、服が広がって落ちる */
  to: { x: number; y: number; turn: boolean; spread: boolean };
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
  /** ベッドに乗って、布団を乱す時刻（寝室。整えてあった布団に乗ったときだけ） */
  rumpleAt?: number;
  /**
   * ほかの部屋から持ってきた物（src/state/house.ts で、来るのが始まったときに決める）。
   * room の部屋の id の物を、最初の家具に飛び乗ったあと at に、to に落とす（そのときもう、その部屋にしまってなければ持ってこない）
   */
  carry?: CarryStep;
  /**
   * なでられた時刻（来ているあいだに、猫をタップした）。あとの手順は消してあって、
   * 乗っている家具（飛び移っている途中なら、飛び移った先）から休む場所へ帰る
   */
  petAt?: number;
}

/** 猫がほかの部屋から持ってきた物を落とす手順 */
export interface CarryStep {
  /** 持ち主の部屋の id */
  room: string;
  /** 持ち主の部屋での物の id */
  id: string;
  at: number;
  to: { x: number; y: number; turn: boolean };
}

const JUMP_HEIGHT = 1.2;

interface Held {
  id: string;
  from: Dest;
}

/**
 * 家具ごとに、落とせる物のまとまり（本棚は段ごと、ほかは家具ごと。食器棚は、重ねてある物ぜんぶで1つ。
 * クローゼットは、かけてある洋服ぜんぶで1つ）。整えてある布団のベッドは、物がなくても乗る（布団を乱すので）
 */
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
    const f = sp.furniture;
    bySpot.set(f, [...(bySpot.get(f) ?? []), { id, from: { at: 'spot', spot } }]);
  }
  for (const [f, g] of bySpot) add(f, g);
  // 食器棚：指でつまんでいる物がある重ねる所は、まるごと数えない（上から落とすので）
  add(
    'cupboard',
    Object.entries(s.stacks ?? {})
      .filter(([, ids]) => busyId === null || !ids.includes(busyId))
      .flatMap(([stack, ids]) => ids.map((id) => ({ id, from: { at: 'stack', stack } as Dest }))),
  );
  // 寝室：クローゼットの洋服と、整えてある布団
  if (s.rail) add('closet', s.rail.filter((id) => id !== busyId).map((id) => ({ id, from: { at: 'rail' } as Dest })));
  if (room.bed && !s.messyBed && !out.has('bed')) out.set('bed', [[]]);
  return out;
}

/** 食器棚から落とす物を count 個選ぶ。重ねる所を1つ選んで、いちばん上の物から（上から順に落とすので、落とすときもいちばん上） */
function stackTops(s: RoomState, g: readonly Held[], count: number, rng: () => number): Held[] {
  const piles = new Map<string, string[]>();
  for (const h of g) if (h.from.at === 'stack') piles.set(h.from.stack, [...stackIds(s, h.from.stack)]);
  const out: Held[] = [];
  while (out.length < count) {
    const left = [...piles.entries()].filter(([, ids]) => ids.length > 0);
    const pick = left[Math.floor(rng() * left.length)];
    if (!pick) break;
    const [stack, ids] = pick;
    out.push({ id: ids.pop() as string, from: { at: 'stack', stack } });
  }
  return out;
}

/**
 * 猫の位置 v を、体（猫の位置から lo〜hi）が a〜b に収まるように寄せる。
 * 収まらないほど家具が狭いときは、体の奥の端を a（壁の側）にそろえて、手前にはみ出させる
 */
function fit(v: number, a: number, b: number, lo: number, hi: number): number {
  const [min, max] = [a - lo, b - hi];
  return min > max ? min : Math.min(Math.max(v, min), max);
}

/** 家具の上の、猫が乗る場所。物の真ん中（cx, cy）に寄せて、猫の体（CAT_BODY）が家具の横や壁からはみ出さないようにする。
 * 猫が乗るのは、物が入っている家具だけ（その部屋にある家具）なので、家具はかならずある */
function perch(room: RoomDef, f: Furniture, cx: number, cy: number): P3 {
  const B = CAT_BODY;
  const alongX = (x0: number, x1: number, depth: number, z: number): P3 => ({ x: fit(cx, x0, x1, B.x0, B.x1), y: fit(depth / 2, 0, depth, B.y0, B.y1), z });
  switch (f) {
    case 'bookshelf': {
      const b = room.bookshelf!;
      return { x: fit(b.depth / 2, 0, b.depth, B.x0, B.x1), y: fit(cy, b.y0, b.y1, B.y0, B.y1), z: b.height };
    }
    case 'toyShelf': {
      const t = room.toyShelf!;
      return alongX(t.x0, t.x1, t.depth, t.height);
    }
    case 'mugShelf': {
      const m = room.mugShelf!;
      return alongX(m.x0, m.x1, m.depth, m.z + m.board * 2 + m.gap);
    }
    case 'sofa': {
      // 背もたれの上に乗る（体は座面の上に出る）
      const s = room.sofa!;
      return { x: fit(s.back + 0.45, 0, s.depth, B.x0, B.x1), y: fit(cy, s.y0, s.y1, B.y0, B.y1), z: s.backH };
    }
    case 'windowsill': {
      // 植木鉢のあいだの板の上に乗る
      const w = sillRange(room);
      return alongX(w.x0, w.x1, room.windowsill!.depth, w.z);
    }
    case 'clothShelf': {
      const k = room.clothShelf!;
      return alongX(k.x0, k.x1, k.depth, k.height);
    }
    case 'brickStand': {
      // 大きい鉢のあいだの、レンガの台の上に乗る
      const b = room.brickStand!;
      return { x: fit(b.depth / 2, 0, b.depth, B.x0, B.x1), y: fit(cy, b.y0, b.y1, B.y0, B.y1), z: b.height };
    }
    case 'plantStand': {
      // ひな壇の奥の高い段（小さい鉢のあいだ）に乗る
      const p = room.plantStand!;
      return alongX(p.x0, p.x1, p.split, p.topZ);
    }
    case 'cupboard': {
      const c = room.cupboard!;
      return { x: fit(c.depth / 2, 0, c.depth, B.x0, B.x1), y: fit(cy, c.y0, c.y1, B.y0, B.y1), z: c.height };
    }
    case 'stove':
    case 'fruitBasket': {
      // カウンターの天板の上（鍋や果物のそば）に乗る
      const c = room.counter!;
      return alongX(c.x0, c.x1, c.depth, c.height);
    }
    case 'spiceRack': {
      // 調味料ラックのいちばん上の板に乗る
      const r = room.spiceRack!;
      return alongX(r.x0, r.x1, r.depth, r.z + r.rows * (r.board + r.gap) + r.board);
    }
    case 'bed': {
      // 布団の上に乗る
      const b = room.bed!;
      const [a, c] = bedRange(b);
      return { x: fit(cx, b.head, b.length, B.x0, B.x1), y: fit(cy, a, c, B.y0, B.y1), z: b.mattressZ + DUVET_H };
    }
    case 'closet': {
      const c = room.closet!;
      return alongX(c.x0, c.x1, c.depth, c.height);
    }
    case 'hooks': {
      // フックの前の床から、前足でちょいと落とす
      const h = room.hooks!;
      return { x: HOOK_OUT + 0.65, y: fit(cy, h.y0, h.y1, B.y0, B.y1), z: 0 };
    }
  }
}

/** 家具の前の面（落とした物はこの前の床に散らばる）。'x' なら x = plane の面 */
function frontOf(room: RoomDef, f: Furniture): { face: 'x' | 'y'; plane: number } {
  switch (f) {
    case 'bookshelf':
      return { face: 'x', plane: room.bookshelf!.depth };
    case 'sofa':
      return { face: 'x', plane: room.sofa!.depth };
    case 'toyShelf':
      return { face: 'y', plane: room.toyShelf!.depth };
    case 'mugShelf':
      return { face: 'y', plane: room.mugShelf!.depth };
    case 'windowsill':
      return { face: 'y', plane: room.windowsill!.depth };
    case 'clothShelf':
      return { face: 'y', plane: room.clothShelf!.depth };
    case 'brickStand':
      return { face: 'x', plane: room.brickStand!.depth };
    case 'plantStand':
      return { face: 'y', plane: room.plantStand!.depth };
    case 'cupboard':
      return { face: 'x', plane: room.cupboard!.depth };
    case 'stove':
    case 'fruitBasket':
      return { face: 'y', plane: room.counter!.depth };
    case 'spiceRack':
      // カウンターの上のラックから落とした物は、カウンターの前に
      return { face: 'y', plane: Math.max(room.spiceRack!.depth, room.counter?.depth ?? 0) };
    case 'bed':
      // ベッドの横（手前の側）に落ちる
      return { face: 'y', plane: room.bed!.y1 };
    case 'closet':
      return { face: 'y', plane: room.closet!.depth };
    case 'hooks':
      return { face: 'x', plane: HOOK_OUT + 0.3 };
  }
}

/**
 * 猫が家具 f の上の (cx, cy) あたりから物を落としたら、床のどこに落ちるか（家具の前に散らばる）。r は物の床での大きさ
 */
export function dropSpot(room: RoomDef, f: Furniture, cx: number, cy: number, r: number, rng: () => number, cfg: CatConfig): { x: number; y: number } {
  const front = frontOf(room, f);
  const out = front.plane + 0.4 + rng() * cfg.scatter;
  const side = (rng() - 0.5) * 1.2;
  const [x, y] = front.face === 'x' ? [out, cy + side] : [cx + side, out];
  return clampToFloor(room, x, y, r);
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
  let rumpleAt: number | undefined;
  let t = now;
  for (const f of furniture.slice(0, nStops)) {
    const gs = all.get(f) ?? [];
    const g = gs[Math.floor(rng() * gs.length)] ?? [];
    const count = Math.min(g.length, randInt(rng, cfg.items[0], cfg.items[1]));
    // 食器棚は、重ねてあるいちばん上から
    const chosen = (f === 'cupboard' ? stackTops(s, g, count, rng) : shuffle(rng, g).slice(0, count)).map((h) => ({ ...h, pose: storedPose(room, s, h.id) }));
    // 整えてある布団のベッドは、落とす物がなくても乗って、布団を乱す
    const rumple = f === 'bed' && !s.messyBed;
    if (chosen.length === 0 && !rumple) continue;
    const bd = room.bed;
    const cx = chosen.length ? chosen.reduce((a, c) => a + (c.pose?.x ?? 0), 0) / chosen.length : bd ? (bd.duvetX0 + bd.length) / 2 : 0;
    const cy = chosen.length ? chosen.reduce((a, c) => a + (c.pose?.y ?? 0), 0) / chosen.length : bd ? (bd.y0 + bd.y1) / 2 : 0;
    if (rumple) rumpleAt = t + cfg.jumpMs;

    const firstAt = t + cfg.jumpMs + cfg.firstDropMs;
    chosen.forEach((c, i) => {
      // 服は、落ちると広がる
      const spread = canSpread(room, c.id);
      const p = dropSpot(room, f, c.pose?.x ?? cx, c.pose?.y ?? cy, floorRadius(room, s, c.id, spread), rng, cfg);
      steps.push({ id: c.id, stop: stops.length, from: c.from, at: firstAt + i * cfg.dropIntervalMs, to: { ...p, turn: rng() < 0.5, spread } });
    });
    const leaveAt = firstAt + Math.max(0, chosen.length - 1) * cfg.dropIntervalMs + cfg.stayMs;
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
    ...(rumpleAt !== undefined ? { rumpleAt } : {}),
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

/**
 * 猫をなでる（来ているあいだに、猫をタップした）：まだの手順（物を落とす・ほかの部屋の物を持ってくる・布団を乱す）を消して、
 * 乗っている家具で cfg.petMs のあいだ目を細めてから、休む場所へ帰る計画にする。
 * 飛び移っている途中なら、飛び移った先に着いてから。乱数は使わない（ほかの部屋・ほかの動きは変わらない）。
 * もうなでてある・休む場所へ飛び降りている途中・まだ来ていないときは null
 */
export function petCat(plan: MessPlan, now: number, cfg: CatConfig): MessPlan | null {
  if (plan.petAt !== undefined || now < plan.start || now >= plan.end - cfg.jumpMs) return null;
  const kept = plan.stops.filter((st) => st.jumpAt <= now);
  const cur = kept[kept.length - 1];
  if (!cur) return null;
  const leaveAt = Math.max(now, cur.jumpAt + cfg.jumpMs) + cfg.petMs;
  const { carry, rumpleAt, ...rest } = plan;
  return {
    ...rest,
    stops: [...kept.slice(0, -1), { ...cur, leaveAt }],
    steps: plan.steps.filter((st) => st.at <= now),
    end: leaveAt + cfg.jumpMs,
    ...(rumpleAt !== undefined && rumpleAt <= now ? { rumpleAt } : {}),
    ...(carry && carry.at <= now ? { carry } : {}),
    petAt: now,
  };
}

/**
 * いま猫がどこにいるか（plan が null なら休んでいる）。paw は「ちょい」と落とした直後。
 * pet は、なでられてからの時間（ms。なでられていない・休む場所に戻ったら null）
 */
export function catPose(room: RoomDef, plan: MessPlan | null, now: number, cfg: CatConfig): P3 & { paw: boolean; pet: number | null } {
  if (!plan) return { x: room.catRest.x, y: room.catRest.y, z: 0, paw: false, pet: null };
  const pet = plan.petAt !== undefined && now >= plan.petAt && now < plan.end ? now - plan.petAt : null;
  const paw = pet === null && plan.steps.some((st) => now >= st.at && now < st.at + 300);
  let prev = plan.from;
  for (const st of plan.stops) {
    if (now < st.jumpAt + cfg.jumpMs) return { ...arc(prev, st.spot, (now - st.jumpAt) / cfg.jumpMs), paw, pet };
    if (now < st.leaveAt) return { ...st.spot, paw, pet };
    prev = st.spot;
  }
  const leaveAt = plan.end - cfg.jumpMs;
  if (now < plan.end) return { ...arc(prev, plan.from, (now - leaveAt) / cfg.jumpMs), paw, pet };
  return { ...plan.from, paw: false, pet: null };
}
