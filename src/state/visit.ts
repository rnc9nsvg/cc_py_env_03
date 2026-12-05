import type { RoomDef, RoomState } from '../types';
import { planBird, type BirdConfig, type BirdPlan } from './bird';
import { planMess, type CatConfig, type MessPlan } from './cat';
import { isClean, messCount } from './room';

/**
 * いつ・猫と鳥のどちらが散らかしに来るか。描画とは分けてある。
 * - 部屋がきれいになったら、waitSec たって来る
 * - 散らかっていても、前に来てから messySec たったら来る（床の物とゴミが maxMess 以上なら来ないで、もう一度待つ）
 * - 「散らかす」ボタン（visitNow）なら、すぐ来る
 */

export interface VisitConfig {
  waitSec: readonly [number, number];
  messySec: readonly [number, number];
  maxMess: number;
  birdChance: number;
  cat: CatConfig;
  bird: BirdConfig;
  /** 来るのを猫か鳥に決める（確かめる用） */
  who?: 'cat' | 'bird';
}

export type Visit =
  | { mode: 'rest'; at?: number } // 部屋が散らかっている間。at になったら、散らかっていても来る（無ければ次の tick で決める）
  | { mode: 'wait'; at: number } // 部屋がきれい。at になったら散らかしに来る
  | { mode: 'cat'; plan: MessPlan }
  | { mode: 'bird'; plan: BirdPlan };

function secLater(now: number, sec: readonly [number, number], rng: () => number): number {
  return now + (sec[0] + rng() * (sec[1] - sec[0])) * 1000;
}

/** 猫か鳥を来させる。猫が落とせる物がなければ鳥が来る */
function begin(
  room: RoomDef,
  s: RoomState,
  now: number,
  rng: () => number,
  cfg: VisitConfig,
  busyId: string | null,
  idBase: string,
): Visit {
  const bird = cfg.who ? cfg.who === 'bird' : rng() < cfg.birdChance;
  const plan = bird ? null : planMess(room, s, now, rng, cfg.cat, busyId);
  return plan ? { mode: 'cat', plan } : { mode: 'bird', plan: planBird(room, s, now, rng, cfg.bird, idBase) };
}

/**
 * 時間を進める。started が返ってきたら、その計画どおりに物を落としたりゴミを置いたりする（それは呼ぶ側）。
 * idBase は鳥が置くゴミの id のもと（来るたびに変える）
 */
export function visitTick(
  room: RoomDef,
  s: RoomState,
  v: Visit,
  now: number,
  rng: () => number,
  cfg: VisitConfig,
  busyId: string | null,
  idBase: string,
): { visit: Visit; started?: Visit } {
  const clean = isClean(s);
  switch (v.mode) {
    case 'rest': {
      if (clean) return { visit: { mode: 'wait', at: secLater(now, cfg.waitSec, rng) } };
      if (v.at === undefined) return { visit: { mode: 'rest', at: secLater(now, cfg.messySec, rng) } };
      if (now < v.at) return { visit: v };
      // 散らかりすぎていたら来ないで、もう一度待つ
      if (messCount(s) >= cfg.maxMess) return { visit: { mode: 'rest', at: secLater(now, cfg.messySec, rng) } };
      const next = begin(room, s, now, rng, cfg, busyId, idBase);
      return { visit: next, started: next };
    }
    case 'wait': {
      if (!clean) return { visit: { mode: 'rest' } };
      if (now < v.at) return { visit: v };
      const next = begin(room, s, now, rng, cfg, busyId, idBase);
      return { visit: next, started: next };
    }
    case 'cat':
    case 'bird':
      return now >= v.plan.end ? { visit: { mode: 'rest' } } : { visit: v };
  }
}

/** 「散らかす」ボタン：すぐ猫か鳥が来る。もう来ている間は何もしない（started が無い） */
export function visitNow(
  room: RoomDef,
  s: RoomState,
  v: Visit,
  now: number,
  rng: () => number,
  cfg: VisitConfig,
  busyId: string | null,
  idBase: string,
): { visit: Visit; started?: Visit } {
  if (isVisiting(v)) return { visit: v };
  const next = begin(room, s, now, rng, cfg, busyId, idBase);
  return { visit: next, started: next };
}

/** 猫か鳥が来ている最中か */
export function isVisiting(v: Visit): v is Extract<Visit, { mode: 'cat' | 'bird' }> {
  return v.mode === 'cat' || v.mode === 'bird';
}
