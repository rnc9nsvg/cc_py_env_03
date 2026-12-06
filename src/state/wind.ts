import { randInt } from '../lib/rng';
import type { RoomDef, RoomState, TrashDef } from '../types';
import type { P3 } from './cat';
import { makeTrash, randomFloorSpot } from './room';

/**
 * 風のふるまい（庭だけ）。風が吹くと木がゆれて、枝から落ち葉が1枚ずつ離れ、ゆらゆら舞い落ちる。
 * 落ち葉は地面に着いたときに庭に増える（舞っているあいだはつかめない）。時間（ms）と乱数は外から渡す。描画とは分けてある
 */

export interface WindConfig {
  /** 1回に落ちる落ち葉の数 */
  leaves: readonly [number, number];
  /** 風が吹き始めてから、1枚目が枝を離れるまで（ms） */
  firstMs: number;
  /** 落ち葉が枝を離れる間隔（ms。この範囲でランダム） */
  gapMs: readonly [number, number];
  /** 枝から地面まで舞い落ちる時間（ms） */
  fallMs: number;
  /** 舞い落ちるときに、左右にゆれる幅（マス） */
  sway: number;
  /** 最後の落ち葉が着いてから、風がやむまで（ms） */
  calmMs: number;
}

export interface WindStep {
  trash: TrashDef;
  /** 枝を離れる時刻 */
  leaveAt: number;
  /** 地面に着く時刻（このとき庭に増える） */
  at: number;
  /** 枝を離れる所 */
  from: P3;
  /** 着く所 */
  to: { x: number; y: number; turn: boolean };
}

export interface WindPlan {
  start: number;
  steps: WindStep[];
  end: number;
}

/**
 * どこにどんな落ち葉を落とすかを決める。落ち葉の id は「idBase-1」「idBase-2」…
 * 着く所は、庭の床の空いていそうな所（休んでいる猫・袋・台の後ろには落とさない）。木がない部屋では呼ばない
 */
export function planWind(room: RoomDef, s: RoomState, now: number, rng: () => number, cfg: WindConfig, idBase: string): WindPlan {
  const tree = room.outdoor?.tree;
  const n = randInt(rng, cfg.leaves[0], cfg.leaves[1]);
  const avoid: { x: number; y: number }[] = [room.catRest, ...Object.values(s.floor)];
  const steps: WindStep[] = [];
  let t = now + cfg.firstMs;
  for (let i = 0; i < n; i++) {
    const trash = makeTrash(`${idBase}-${i + 1}`, 'fallen', rng);
    const p = randomFloorSpot(room, rng, trash.r, avoid);
    avoid.push(p);
    // 枝葉の中の、手前寄りの所から離れる
    const k = tree ? tree.crown : 1;
    const from: P3 = {
      x: (tree?.x ?? 0) + (0.2 + rng() * 0.6) * k,
      y: (tree?.y ?? 0) + (0.2 + rng() * 0.6) * k,
      z: (tree?.trunkH ?? 3) + (rng() - 0.5) * k * 0.8,
    };
    steps.push({ trash, leaveAt: t, at: t + cfg.fallMs, from, to: { ...p, turn: rng() < 0.5 } });
    t += cfg.gapMs[0] + rng() * (cfg.gapMs[1] - cfg.gapMs[0]);
  }
  const last = steps[steps.length - 1];
  return { start: now, steps, end: (last ? last.at : now) + cfg.calmMs };
}

/** 風の強さ（0〜1）。吹き始めに強くなって、やむ前に弱くなる */
export function windStrength(plan: WindPlan, now: number): number {
  if (now < plan.start || now >= plan.end) return 0;
  const up = Math.min(1, (now - plan.start) / 400);
  const down = Math.min(1, (plan.end - now) / 700);
  return Math.min(up, down);
}

/** 舞っている落ち葉1枚の、いまの位置（まだ枝にある・もう着いたなら null）。flip は、ひらひら裏返る向き */
export function leafInAir(st: WindStep, now: number, sway: number): (P3 & { flip: boolean }) | null {
  if (now < st.leaveAt || now >= st.at) return null;
  const u = (now - st.leaveAt) / (st.at - st.leaveAt);
  // 横へは、はじめ速く（風に流される）。下へは、だんだん速く
  const h = 1 - (1 - u) * (1 - u);
  const v = u * (0.6 + 0.4 * u);
  // 画面の左右（x − y の向き）にゆれる。着く前には小さくなる
  const w = Math.sin(u * Math.PI * 3) * sway * (1 - u);
  return {
    x: st.from.x + (st.to.x - st.from.x) * h + w * 0.7071,
    y: st.from.y + (st.to.y - st.from.y) * h - w * 0.7071,
    z: st.from.z * (1 - v),
    flip: Math.cos(u * Math.PI * 3) > 0,
  };
}
