import { randInt } from '../lib/rng';
import type { RoomDef, RoomState, TrashDef } from '../types';
import type { P3 } from './cat';
import { randomFloorSpot } from './room';

/** 鳥のふるまい。窓から（庭は塀の上の空から）入ってきて、床の上で止まってゴミを落とし、出ていく。時間（ms）と乱数は外から渡す */

export interface BirdConfig {
  trash: readonly [number, number];
  leafChance: number;
  speed: number;
  height: number;
  dwellMs: number;
  /** タップされて帰るときの速さ（マス/秒） */
  fleeSpeed: number;
}

export interface BirdStep {
  trash: TrashDef;
  at: number;
  to: { x: number; y: number; turn: boolean };
}

/** 飛んでいる区間。区間と区間のあいだは、その場で止まっている */
export interface BirdLeg {
  from: P3;
  to: P3;
  start: number;
  end: number;
}

export interface BirdPlan {
  start: number;
  legs: BirdLeg[];
  steps: BirdStep[];
  end: number;
  /** タップされた時刻（来ているあいだに、鳥をタップした）。あとの手順は消してあって、そこから窓（庭は空）へまっすぐ帰る */
  shooAt?: number;
}

/** 鳥が出入りする場所（窓の真ん中。庭は塀の上の空） */
export function windowPoint(room: RoomDef): P3 {
  if (room.outdoor) return { ...room.outdoor.birdGate };
  const wn = room.window;
  return { x: (wn.x0 + wn.x1) / 2, y: 0.15, z: (wn.z0 + wn.z1) / 2 };
}

const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * どこにどんなゴミを置くかを決める。ゴミの id は「idBase-1」「idBase-2」…
 * ゴミを置く場所は、床にある物や猫の休む場所から少し離す
 */
export function planBird(room: RoomDef, s: RoomState, now: number, rng: () => number, cfg: BirdConfig, idBase: string): BirdPlan {
  const n = randInt(rng, cfg.trash[0], cfg.trash[1]);
  const avoid: { x: number; y: number }[] = [room.catRest, ...Object.values(s.floor)];
  const win = windowPoint(room);
  const legs: BirdLeg[] = [];
  const steps: BirdStep[] = [];
  let t = now;
  let at = win;
  const fly = (to: P3) => {
    const dur = (dist(at, to) / cfg.speed) * 1000;
    legs.push({ from: at, to, start: t, end: t + dur });
    t += dur;
    at = to;
  };
  for (let i = 0; i < n; i++) {
    const leaf = rng() < cfg.leafChance;
    const trash: TrashDef = { id: `${idBase}-${i + 1}`, kind: leaf ? 'leaf' : 'twig', r: leaf ? 0.3 : 0.36 + rng() * 0.08, tint: rng() };
    const p = randomFloorSpot(room, rng, trash.r, avoid);
    avoid.push(p);
    fly({ x: p.x, y: p.y, z: cfg.height });
    steps.push({ trash, at: t + cfg.dwellMs * 0.4, to: { ...p, turn: rng() < 0.5 } });
    t += cfg.dwellMs;
  }
  fly(win);
  return { start: now, legs, steps, end: t };
}

const smooth = (u: number) => {
  const k = Math.min(Math.max(u, 0), 1);
  return k * k * (3 - 2 * k);
};

/** 飛んでいる区間の、いまの位置（ゆれは入れない） */
function legAt(leg: BirdLeg, now: number): P3 {
  const u = leg.end > leg.start ? smooth((now - leg.start) / (leg.end - leg.start)) : 1;
  return {
    x: leg.from.x + (leg.to.x - leg.from.x) * u,
    y: leg.from.y + (leg.to.y - leg.from.y) * u,
    z: leg.from.z + (leg.to.z - leg.from.z) * u,
  };
}

/**
 * 鳥をタップした：まだの手順（ゴミを置く）を消して、いまいる所から窓（庭は空）へまっすぐ帰る計画にする。
 * 乱数は使わない。もうタップしてある・出ていく途中・まだ来ていないときは null
 */
export function shooBird(plan: BirdPlan, now: number, cfg: BirdConfig): BirdPlan | null {
  const last = plan.legs[plan.legs.length - 1];
  if (plan.shooAt !== undefined || !last || now < plan.start || now >= last.start) return null;
  let at: P3 = plan.legs[0]?.from ?? last.to;
  for (const leg of plan.legs) if (now >= leg.start) at = legAt(leg, Math.min(now, leg.end));
  const done = plan.legs.filter((leg) => leg.end <= now);
  const end = now + (dist(at, last.to) / cfg.fleeSpeed) * 1000;
  return { ...plan, legs: [...done, { from: at, to: last.to, start: now, end }], steps: plan.steps.filter((st) => st.at <= now), end, shooAt: now };
}

/**
 * いま鳥がどこにいるか。
 * right は画面の右向きに飛んでいるか、alpha は出入りのときのうすさ、peep はゴミを落とした直後
 */
export function birdPose(plan: BirdPlan, now: number): P3 & { right: boolean; alpha: number; peep: boolean } {
  let p: P3 = plan.legs[0]?.from ?? { x: 0, y: 0, z: 0 };
  let right = true;
  for (const leg of plan.legs) {
    if (now < leg.start) break;
    p = legAt(leg, now);
    // 画面の横の位置は x - y で決まる
    right = leg.to.x - leg.to.y >= leg.from.x - leg.from.y;
  }
  const fade = 250;
  const alpha = Math.max(0, Math.min(1, (now - plan.start) / fade, (plan.end - now) / fade));
  const peep = plan.steps.some((st) => now >= st.at && now < st.at + 350);
  return { ...p, z: p.z + 0.06 * Math.sin(now / 110), right, alpha, peep };
}
