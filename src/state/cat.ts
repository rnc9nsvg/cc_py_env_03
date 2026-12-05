import { randInt, shuffle } from '../lib/rng';
import type { RoomDef, RoomState } from '../types';
import { bookOf, clampToFloor, isClean, slotsOf } from './room';

/** 猫のふるまい。時間（ms）と乱数は外から渡す。描画とは分けてある */

export interface CatConfig {
  waitSec: readonly [number, number];
  books: readonly [number, number];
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

export interface MessStep {
  id: string;
  /** 落とす前にいた段（その段にもう無ければ落とさない） */
  level: number;
  at: number;
  to: { x: number; y: number; turn: boolean };
}

export interface MessPlan {
  start: number;
  from: P3;
  spot: P3;
  steps: MessStep[];
  /** 飛び降り始める時刻 */
  leaveAt: number;
  /** 休む場所に戻る時刻 */
  end: number;
}

export type CatState =
  | { mode: 'rest' } // 部屋が散らかっている間
  | { mode: 'wait'; at: number } // 部屋がきれい。at になったら散らかしに行く
  | { mode: 'mess'; plan: MessPlan }; // 散らかし中

const JUMP_HEIGHT = 1.2;

/** 本棚のどの本を落とすか、いつ・どこに落とすかを決める。落とせる本がなければ null */
export function planMess(
  room: RoomDef,
  s: RoomState,
  now: number,
  rng: () => number,
  cfg: CatConfig,
  busyId: string | null = null,
): MessPlan | null {
  const levels = s.levels
    .map((ids, level) => ({ level, ids: ids.filter((id) => id !== busyId) }))
    .filter((l) => l.ids.length > 0);
  if (levels.length === 0) return null;
  const pick = levels[Math.floor(rng() * levels.length)] ?? levels[0];
  if (!pick) return null;
  const slots = slotsOf(room, s.levels[pick.level] ?? []).filter((sl) => sl.id !== busyId);
  const count = Math.min(slots.length, randInt(rng, cfg.books[0], cfg.books[1]));
  const chosen = shuffle(rng, slots).slice(0, count);
  const centerY = chosen.reduce((a, sl) => a + (sl.y0 + sl.y1) / 2, 0) / chosen.length;

  const sh = room.shelf;
  const from = { x: room.catRest.x, y: room.catRest.y, z: 0 };
  const spot = { x: sh.depth * 0.64, y: Math.min(Math.max(centerY, sh.y0 + 0.5), sh.y1 - 0.5), z: sh.height };
  const firstAt = now + cfg.jumpMs + cfg.firstDropMs;
  const steps: MessStep[] = chosen.map((sl, i) => {
    const b = bookOf(room, sl.id);
    const r = b ? Math.max(b.h, b.depth) / 2 : 0.5;
    const p = clampToFloor(room, sh.depth + 0.4 + rng() * cfg.scatter, (sl.y0 + sl.y1) / 2 + (rng() - 0.5) * 1.2, r);
    return { id: sl.id, level: pick.level, at: firstAt + i * cfg.dropIntervalMs, to: { ...p, turn: rng() < 0.5 } };
  });
  const last = steps[steps.length - 1]?.at ?? firstAt;
  const leaveAt = last + cfg.stayMs;
  return { start: now, from, spot, steps, leaveAt, end: leaveAt + cfg.jumpMs };
}

/**
 * 時間を進める。部屋がきれいになったら待ち始め、待ち終わったら散らかしに行く。
 * started が返ってきたら、その計画どおりに本を落としていく（落とすのは呼ぶ側）
 */
export function catTick(
  room: RoomDef,
  s: RoomState,
  cat: CatState,
  now: number,
  rng: () => number,
  cfg: CatConfig,
  busyId: string | null = null,
): { cat: CatState; started?: MessPlan } {
  const clean = isClean(s);
  switch (cat.mode) {
    case 'rest': {
      if (!clean) return { cat };
      const sec = cfg.waitSec[0] + rng() * (cfg.waitSec[1] - cfg.waitSec[0]);
      return { cat: { mode: 'wait', at: now + sec * 1000 } };
    }
    case 'wait': {
      if (!clean) return { cat: { mode: 'rest' } };
      if (now < cat.at) return { cat };
      const plan = planMess(room, s, now, rng, cfg, busyId);
      if (!plan) return { cat: { mode: 'rest' } };
      return { cat: { mode: 'mess', plan }, started: plan };
    }
    case 'mess':
      return now >= cat.plan.end ? { cat: { mode: 'rest' } } : { cat };
  }
}

function arc(a: P3, b: P3, u: number): P3 {
  const k = Math.min(Math.max(u, 0), 1);
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k + JUMP_HEIGHT * Math.sin(Math.PI * k),
  };
}

/** いま猫がどこにいるか。paw は「ちょい」と落とした直後 */
export function catPose(room: RoomDef, cat: CatState, now: number, cfg: CatConfig): P3 & { paw: boolean } {
  if (cat.mode !== 'mess') return { x: room.catRest.x, y: room.catRest.y, z: 0, paw: false };
  const p = cat.plan;
  const paw = p.steps.some((st) => now >= st.at && now < st.at + 300);
  if (now < p.start + cfg.jumpMs) return { ...arc(p.from, p.spot, (now - p.start) / cfg.jumpMs), paw };
  if (now < p.leaveAt) return { ...p.spot, paw };
  return { ...arc(p.spot, p.from, (now - p.leaveAt) / cfg.jumpMs), paw };
}
