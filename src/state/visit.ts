import type { RoomDef, RoomState } from '../types';
import { planBird, type BirdConfig, type BirdPlan } from './bird';
import { planMess, type CatConfig, type MessPlan } from './cat';
import { isClean } from './room';

/** 部屋がきれいになったら、しばらくして猫か鳥のどちらかが散らかしに来る。描画とは分けてある */

export interface VisitConfig {
  waitSec: readonly [number, number];
  birdChance: number;
  cat: CatConfig;
  bird: BirdConfig;
  /** 来るのを猫か鳥に決める（確かめる用） */
  who?: 'cat' | 'bird';
}

export type Visit =
  | { mode: 'rest' } // 部屋が散らかっている間
  | { mode: 'wait'; at: number } // 部屋がきれい。at になったら散らかしに来る
  | { mode: 'cat'; plan: MessPlan }
  | { mode: 'bird'; plan: BirdPlan };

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
      if (!clean) return { visit: v };
      const sec = cfg.waitSec[0] + rng() * (cfg.waitSec[1] - cfg.waitSec[0]);
      return { visit: { mode: 'wait', at: now + sec * 1000 } };
    }
    case 'wait': {
      if (!clean) return { visit: { mode: 'rest' } };
      if (now < v.at) return { visit: v };
      const bird = cfg.who ? cfg.who === 'bird' : rng() < cfg.birdChance;
      const plan = bird ? null : planMess(room, s, now, rng, cfg.cat, busyId);
      // 猫が落とせる物がなければ、鳥が来る
      const next: Visit = plan ? { mode: 'cat', plan } : { mode: 'bird', plan: planBird(room, s, now, rng, cfg.bird, idBase) };
      return { visit: next, started: next };
    }
    case 'cat':
    case 'bird':
      return now >= v.plan.end ? { visit: { mode: 'rest' } } : { visit: v };
  }
}
