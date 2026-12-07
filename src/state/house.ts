import { createSavableRng, type SavableRng } from '../lib/rng';
import type { Pose, RoomDef, RoomState } from '../types';
import { birdPose } from './bird';
import { addTrash, initialState, isClean, locate, placeOnFloor, rumpleBed, stackIds, storedPose } from './room';
import { isVisiting, visitNow, visitTick, type Visit, type VisitConfig } from './visit';

/**
 * 家全体。部屋ごとに、状態と、猫か鳥（庭は風も）が来るのを持つ。
 * 見ていない部屋にも同じように時間を進めるので、ほかの部屋を片付けている間に、その部屋も散らかっていく。
 * 描画・音とは分けてある（見ている部屋の動きと音は main.ts でつける）
 */

/** 部屋1つ分 */
export interface Home {
  room: RoomDef;
  state: RoomState;
  visit: Visit;
  /** 猫か鳥が来るのを決める乱数（部屋ごと。続きを保存できる） */
  rng: SavableRng;
  /** 鳥が来た回数（鳥が置くゴミの id に使う） */
  birdVisits: number;
  /** 風が吹いた回数（風で落ちる落ち葉の id に使う） */
  windVisits: number;
  /** 猫と鳥の計画のうち、済んだ手順（同じ手順を2回やらないように。来るのが終わったら空にする） */
  done: Set<string>;
}

/** 部屋ごとのシード。index は部屋の seedNo（部屋を足した順）。0 の部屋（リビング）はシードそのまま（部屋が1つだったときと同じ散らかり方になる） */
export function roomSeed(seed: number, index: number): number {
  if (index === 0) return seed;
  return ((Math.imul(seed >>> 0, 0x9e3779b1) ^ Math.imul(index, 0x85ebca6b)) >>> 0) || index;
}

export function makeHome(room: RoomDef, seed: number): Home {
  return { room, state: initialState(room, seed), visit: { mode: 'rest' }, rng: createSavableRng(seed ^ 0x5bd1e995), birdVisits: 0, windVisits: 0, done: new Set() };
}

/** 家の部屋をぜんぶ作る（部屋ごとに、seedNo でシードをずらす。部屋の並びを変えても、散らかり方は変わらない） */
export function makeHouse(rooms: readonly RoomDef[], seed: number): Home[] {
  return rooms.map((room) => makeHome(room, roomSeed(seed, room.seedNo)));
}

/** 猫が落とした物・鳥が置いたゴミ・風で落ちた落ち葉。from は落ちる前の置き方（見ている部屋では、落ちる動きをつける） */
export interface Fall {
  id: string;
  from: Pose;
  /** 風で舞い落ちて、いま着いた落ち葉（舞っているところは描いてあるので、着いた所で小さく落ち着くだけ。音なし） */
  leaf?: boolean;
}

/**
 * 猫と鳥の計画のうち、now までに時刻が来た手順を部屋に当てはめる（物を床に落とす・ゴミを置く）。
 * もうそこに無い物や、busyId の物（指でつまんでいる物）は落とさない
 */
export function runSteps(h: Home, now: number, busyId: string | null): Fall[] {
  const falls: Fall[] = [];
  const v = h.visit;
  if (v.mode === 'cat') {
    const plan = v.plan;
    // ベッドに乗ったら、布団が乱れる
    const rk = `cat${plan.start}:rumple`;
    if (plan.rumpleAt !== undefined && plan.rumpleAt <= now && !h.done.has(rk)) {
      h.done.add(rk);
      h.state = rumpleBed(h.room, h.state);
    }
    for (const st of plan.steps) {
      const key = `cat${plan.start}:${st.id}`;
      if (st.at > now || h.done.has(key)) continue;
      h.done.add(key);
      const l = locate(h.state, st.id);
      // 食器棚から落とすのは、重ねてあるいちばん上の物だけ
      const same =
        st.from.at === 'shelf'
          ? l.at === 'shelf' && l.level === st.from.level
          : st.from.at === 'stack'
            ? l.at === 'stack' && l.stack === st.from.stack && l.index === stackIds(h.state, l.stack).length - 1
            : st.from.at === 'rail'
              ? l.at === 'rail'
              : l.at === 'spot' && l.spot === st.from.spot;
      if (!same || busyId === st.id) continue;
      const from = storedPose(h.room, h.state, st.id);
      if (!from) continue;
      // 服は広がって落ちる
      h.state = placeOnFloor(h.room, h.state, st.id, st.to.x, st.to.y, st.to.turn, st.to.spread);
      falls.push({ id: st.id, from });
    }
  }
  if (v.mode === 'bird') {
    const plan = v.plan;
    for (const st of plan.steps) {
      const key = `bird${plan.start}:${st.trash.id}`;
      if (st.at > now || h.done.has(key)) continue;
      h.done.add(key);
      const b = birdPose(plan, st.at);
      h.state = addTrash(h.room, h.state, st.trash, st.to.x, st.to.y, st.to.turn);
      falls.push({ id: st.trash.id, from: { x: b.x, y: b.y, z: b.z, face: 'y', lying: false } });
    }
  }
  if (v.mode === 'wind') {
    const plan = v.plan;
    for (const st of plan.steps) {
      const key = `wind${plan.start}:${st.trash.id}`;
      if (st.at > now || h.done.has(key)) continue;
      h.done.add(key);
      h.state = addTrash(h.room, h.state, st.trash, st.to.x, st.to.y, st.to.turn);
      falls.push({ id: st.trash.id, from: { x: st.to.x, y: st.to.y, z: 0.12, face: st.to.turn ? 'x' : 'y', lying: false }, leaf: true });
    }
  }
  return falls;
}

/** visitTick・visitNow の結果を部屋に当てはめる。来るのが始まった・終わったら true */
function apply(h: Home, r: { visit: Visit; started?: Visit }): boolean {
  if (r.started?.mode === 'bird') h.birdVisits++;
  if (r.started?.mode === 'wind') h.windVisits++;
  const changed = r.visit !== h.visit;
  if (isVisiting(h.visit) && !isVisiting(r.visit)) h.done.clear();
  h.visit = r.visit;
  return changed;
}

/**
 * 部屋の時間を now まで進める：計画の手順のうち時刻が来た分を当てはめてから、猫か鳥が来るのを始める・終える。
 * 落ちた物と、来るのが始まった・終わったか（changed）を返す
 */
export function tickHome(h: Home, now: number, cfg: VisitConfig, busyId: string | null): { falls: Fall[]; changed: boolean } {
  // 先に手順を当てはめる（しばらく時間が飛んで、来るのが終わる時刻を過ぎていても、落とす分は落とす）
  const falls = runSteps(h, now, busyId);
  const changed = apply(h, visitTick(h.room, h.state, h.visit, now, h.rng, cfg, busyId, `bird${h.birdVisits + 1}`, `wind${h.windVisits + 1}`));
  return { falls, changed };
}

/**
 * 休んでいる猫が、へそ天でくつろいでいるか：部屋がきれいで、猫も鳥も（庭は風も）来ていないとき。
 * 片付けた部屋を眺める時間（CONFIG.visit.waitSec）のごほうび。鳥が来たら、まだ散らかっていなくても、いつもの丸まった寝姿に戻る
 */
export function catRelaxes(h: Home): boolean {
  return isClean(h.state) && !isVisiting(h.visit);
}

/** 「散らかす」ボタン：その部屋に、すぐ猫か鳥（庭は風も）が来る（来ている間は何もしない） */
export function callNow(h: Home, now: number, cfg: VisitConfig, busyId: string | null): boolean {
  return apply(h, visitNow(h.room, h.state, h.visit, now, h.rng, cfg, busyId, `bird${h.birdVisits + 1}`, `wind${h.windVisits + 1}`));
}
