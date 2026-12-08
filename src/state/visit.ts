import type { RoomDef, RoomState } from '../types';
import { planBird, type BirdConfig, type BirdPlan } from './bird';
import { planMess, type CarryConfig, type CatConfig, type MessPlan } from './cat';
import { isClean, messCount } from './room';
import type { SpillConfig } from './spill';
import { planWind, type WindConfig, type WindPlan } from './wind';

/**
 * いつ・猫と鳥のどちらが散らかしに来るか（庭は、風が吹くこともある）。描画とは分けてある。
 * - 部屋がきれいになったら、waitSec たって来る
 * - 散らかっていても、前に来てから messySec たったら来る（床の物とゴミが maxMess 以上なら来ないで、もう一度待つ。庭など、部屋の maxMess があればそっち）
 * - 「散らかす」ボタン（visitNow）なら、すぐ来る
 */

export interface VisitConfig {
  waitSec: readonly [number, number];
  messySec: readonly [number, number];
  maxMess: number;
  birdChance: number;
  cat: CatConfig;
  bird: BirdConfig;
  /** 庭（木がある部屋）で、来るのが風になる割合（残りを猫と鳥で birdChance に分ける） */
  windChance?: number;
  /** 風（ないときは、どの部屋にも風は吹かない） */
  wind?: WindConfig;
  /** 猫がほかの部屋の物を持ってくる（ないときは持ってこない。家全体で時間を進めるとき（src/state/house.ts）だけ効く） */
  carry?: CarryConfig;
  /** 猫が落としたマグ・びんから、こぼれる（ないときはこぼれない。src/state/house.ts で時間を進めるときに効く） */
  spill?: SpillConfig;
  /** 来るのを猫か鳥か風に決める（確かめる用。風は木がある部屋だけ） */
  who?: 'cat' | 'bird' | 'wind';
}

export type Visit =
  | { mode: 'rest'; at?: number } // 部屋が散らかっている間。at になったら、散らかっていても来る（無ければ次の tick で決める）
  | { mode: 'wait'; at: number } // 部屋がきれい。at になったら散らかしに来る
  | { mode: 'cat'; plan: MessPlan }
  | { mode: 'bird'; plan: BirdPlan }
  | { mode: 'wind'; plan: WindPlan };

function secLater(now: number, sec: readonly [number, number], rng: () => number): number {
  return now + (sec[0] + rng() * (sec[1] - sec[0])) * 1000;
}

/** その部屋で散らかしの上限（部屋の maxMess があればそっち） */
export function maxMessOf(room: RoomDef, cfg: VisitConfig): number {
  return room.maxMess ?? cfg.maxMess;
}

/**
 * 猫か鳥（庭は風も）を来させる。猫が落とせる物がなければ鳥が来る。
 * 木がない部屋では、乱数の使い方は風を足す前と同じ（同じシードなら同じ動物が来る）
 */
function begin(
  room: RoomDef,
  s: RoomState,
  now: number,
  rng: () => number,
  cfg: VisitConfig,
  busyId: string | null,
  idBase: string,
  windBase: string,
): Visit {
  let bird: boolean;
  if (room.outdoor && cfg.wind) {
    const wc = cfg.windChance ?? 0;
    const u = cfg.who ? 0 : rng();
    if (cfg.who ? cfg.who === 'wind' : u < wc) return { mode: 'wind', plan: planWind(room, s, now, rng, cfg.wind, windBase) };
    bird = cfg.who ? cfg.who === 'bird' : (u - wc) / (1 - wc) < cfg.birdChance;
  } else bird = cfg.who ? cfg.who === 'bird' : rng() < cfg.birdChance;
  const plan = bird ? null : planMess(room, s, now, rng, cfg.cat, busyId);
  return plan ? { mode: 'cat', plan } : { mode: 'bird', plan: planBird(room, s, now, rng, cfg.bird, idBase) };
}

/**
 * 時間を進める。started が返ってきたら、その計画どおりに物を落としたりゴミを置いたりする（それは呼ぶ側）。
 * idBase は鳥が置くゴミの id のもと、windBase は風で落ちる落ち葉の id のもと（どちらも来るたびに変える）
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
  windBase = 'wind',
): { visit: Visit; started?: Visit } {
  const clean = isClean(s);
  switch (v.mode) {
    case 'rest': {
      if (clean) return { visit: { mode: 'wait', at: secLater(now, cfg.waitSec, rng) } };
      if (v.at === undefined) return { visit: { mode: 'rest', at: secLater(now, cfg.messySec, rng) } };
      if (now < v.at) return { visit: v };
      // 散らかりすぎていたら来ないで、もう一度待つ
      if (messCount(s) >= maxMessOf(room, cfg)) return { visit: { mode: 'rest', at: secLater(now, cfg.messySec, rng) } };
      const next = begin(room, s, now, rng, cfg, busyId, idBase, windBase);
      return { visit: next, started: next };
    }
    case 'wait': {
      if (!clean) return { visit: { mode: 'rest' } };
      if (now < v.at) return { visit: v };
      const next = begin(room, s, now, rng, cfg, busyId, idBase, windBase);
      return { visit: next, started: next };
    }
    case 'cat':
    case 'bird':
    case 'wind':
      return now >= v.plan.end ? { visit: { mode: 'rest' } } : { visit: v };
  }
}

/** 「散らかす」ボタン：すぐ猫か鳥（庭は風も）が来る。もう来ている間は何もしない（started が無い） */
export function visitNow(
  room: RoomDef,
  s: RoomState,
  v: Visit,
  now: number,
  rng: () => number,
  cfg: VisitConfig,
  busyId: string | null,
  idBase: string,
  windBase = 'wind',
): { visit: Visit; started?: Visit } {
  if (isVisiting(v)) return { visit: v };
  const next = begin(room, s, now, rng, cfg, busyId, idBase, windBase);
  return { visit: next, started: next };
}

/** 猫か鳥が来ている（風が吹いている）最中か */
export function isVisiting(v: Visit): v is Extract<Visit, { mode: 'cat' | 'bird' | 'wind' }> {
  return v.mode === 'cat' || v.mode === 'bird' || v.mode === 'wind';
}
