import { guestId, itemOf, parseGuest } from '../data/room';
import { createSavableRng, type SavableRng } from '../lib/rng';
import type { Pose, RoomDef, RoomState, ShapeId } from '../types';
import { birdPose, shooBird } from './bird';
import { dropSpot, petCat, type CarryConfig } from './cat';
import { addTrash, floorRadius, guestsOf, initialState, isClean, liftOut, locate, placeOnFloor, putAway, rumpleBed, stackIds, storedPose } from './room';
import { maybeSpill, type SpillConfig } from './spill';
import { isVisiting, visitNow, visitTick, type Visit, type VisitConfig } from './visit';

/**
 * 家全体。部屋ごとに、状態と、猫か鳥（庭は風も）が来るのを持つ。
 * 見ていない部屋にも同じように時間を進めるので、ほかの部屋を片付けている間に、その部屋も散らかっていく。
 * 猫は、ほかの部屋の物を持ってくることもある（よその部屋の物。持ち主の部屋のボタンへ持っていくと戻る）。
 * 描画・音とは分けてある（見ている部屋の動きと音は main.ts でつける）
 */

/** 部屋1つ分 */
export interface Home {
  room: RoomDef;
  state: RoomState;
  visit: Visit;
  /** 猫か鳥が来るのを決める乱数（部屋ごと。続きを保存できる） */
  rng: SavableRng;
  /** 猫がほかの部屋の物を持ってくるかを決める乱数（部屋ごと。猫か鳥が来るのを決める乱数とは別にして、来る順番は変えない） */
  carryRng: SavableRng;
  /** 猫が落としたマグ・びんからこぼれるか・水たまりの形を決める乱数（部屋ごと。ほかの乱数とは別にして、来る順番などは変えない） */
  spillRng: SavableRng;
  /** 鳥が来た回数（鳥が置くゴミの id に使う） */
  birdVisits: number;
  /** 風が吹いた回数（風で落ちる落ち葉の id に使う） */
  windVisits: number;
  /** 猫と鳥の計画のうち、済んだ手順（同じ手順を2回やらないように。来るのが終わったら空にする） */
  done: Set<string>;
}

/** 家全体で時間を進めるときに渡す（猫がほかの部屋の物を持ってくるのに使う） */
export interface HouseCtx {
  homes: readonly Home[];
  /** いま見ている部屋（ここからは持っていかない。目の前で棚の物が消えないように） */
  viewing: Home | null;
}

/** 部屋ごとのシード。index は部屋の seedNo（部屋を足した順）。0 の部屋（リビング）はシードそのまま（部屋が1つだったときと同じ散らかり方になる） */
export function roomSeed(seed: number, index: number): number {
  if (index === 0) return seed;
  return ((Math.imul(seed >>> 0, 0x9e3779b1) ^ Math.imul(index, 0x85ebca6b)) >>> 0) || index;
}

/** 部屋ごとの、ほかの部屋の物を持ってくるかを決める乱数のシード */
export function carrySeed(seed: number): number {
  return (seed ^ 0x2c1b3c6d) >>> 0;
}

/** 部屋ごとの、こぼれるかを決める乱数のシード */
export function spillSeed(seed: number): number {
  return (seed ^ 0x7f4a7c15) >>> 0;
}

export function makeHome(room: RoomDef, seed: number): Home {
  return {
    room,
    state: initialState(room, seed),
    visit: { mode: 'rest' },
    rng: createSavableRng(seed ^ 0x5bd1e995),
    carryRng: createSavableRng(carrySeed(seed)),
    spillRng: createSavableRng(spillSeed(seed)),
    birdVisits: 0,
    windVisits: 0,
    done: new Set(),
  };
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
  /** 猫がほかの部屋から持ってきた物（見ている部屋なら「猫が◯◯の◯◯を持ってきた」と出す） */
  carried?: boolean;
  /** 落ちた物からこぼれた水たまりの id（見ている部屋なら、物が床に着いてから広がる） */
  spill?: string;
}

/** 家じゅうで、よその部屋に出ている物の数 */
export function awayCount(homes: readonly Home[]): number {
  return homes.reduce((a, h) => a + guestsOf(h.state).length, 0);
}

/** しまってある所（本棚の段・置き場・クローゼットの棒・重ねる所のいちばん上）にあるか。猫が持っていける物 */
function storedTop(s: RoomState, id: string): boolean {
  const l = locate(s, id);
  if (l.at === 'stack') return l.index === stackIds(s, l.stack).length - 1;
  return l.at === 'shelf' || l.at === 'spot' || l.at === 'rail';
}

/**
 * 部屋 h に、owner の部屋の shape の物を持ってきたら、どの部屋の物か見分けがつかなくなるか。
 * h にもともと同じ種類の物がある（リビングと子ども部屋のボールなど）か、
 * ほかの部屋（owner でない部屋）から来た同じ種類の物が、もう h の床に出ているとき
 */
function mixesIn(h: Home, owner: string, shape: ShapeId): boolean {
  if (h.room.items.some((it) => it.shape === shape)) return true;
  return guestsOf(h.state).some((gid) => parseGuest(gid)?.owner !== owner && itemOf(h.room, gid)?.shape === shape);
}

/**
 * 猫が部屋 h に持ってこられる、ほかの部屋の物（見ている部屋・庭からは持っていかない）。
 * 持ってきたら見分けがつかなくなる物（mixesIn）は持ってこない
 */
export function carryable(h: Home, house: HouseCtx, cfg: CarryConfig): { home: Home; id: string }[] {
  const out: { home: Home; id: string }[] = [];
  for (const o of house.homes) {
    if (o === h || o === house.viewing || o.room.outdoor) continue;
    for (const it of o.room.items)
      if (cfg.shapes.includes(it.shape) && storedTop(o.state, it.id) && !mixesIn(h, o.room.id, it.shape)) out.push({ home: o, id: it.id });
  }
  return out;
}

/**
 * 猫が来るのが始まったときに、ほかの部屋の物を持ってくるかを決めて、計画に足す（最初の家具に飛び乗ったあとに落とす）。
 * 庭には持ってこない。家じゅうのよその部屋の物が上限なら、持ってこない
 */
function planCarry(h: Home, house: HouseCtx, cfg: VisitConfig): void {
  const c = cfg.carry;
  const v = h.visit;
  if (!c || c.chance <= 0 || v.mode !== 'cat' || h.room.outdoor) return;
  const first = v.plan.stops[0];
  if (!first) return;
  const rng = h.carryRng;
  if (rng() >= c.chance || awayCount(house.homes) >= c.max) return;
  const cands = carryable(h, house, c);
  const pick = cands[Math.floor(rng() * cands.length)];
  if (!pick) return;
  const gid = guestId(pick.home.room.id, pick.id);
  const p = dropSpot(h.room, first.furniture, first.spot.x, first.spot.y, floorRadius(h.room, h.state, gid, false), rng, cfg.cat);
  const at = first.jumpAt + cfg.cat.jumpMs + c.dropMs;
  h.visit = { mode: 'cat', plan: { ...v.plan, carry: { room: pick.home.room.id, id: pick.id, at, to: { ...p, turn: rng() < 0.5 } } } };
}

/**
 * 猫と鳥の計画のうち、now までに時刻が来た手順を部屋に当てはめる（物を床に落とす・ゴミを置く）。
 * もうそこに無い物や、busyId の物（指でつまんでいる物）は落とさない。
 * house を渡すと、猫がほかの部屋から持ってきた物も落とす（そのとき、持ち主の部屋からその物がなくなる）。
 * spill を渡すと、猫が落としたマグ・びんから、こぼれることがある（床に水たまりができる）
 */
export function runSteps(h: Home, now: number, busyId: string | null, house?: HouseCtx, spill?: SpillConfig): Fall[] {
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
    // ほかの部屋から持ってきた物を落とす
    const c = plan.carry;
    const ck = `cat${plan.start}:carry`;
    if (c && house && c.at <= now && !h.done.has(ck)) {
      h.done.add(ck);
      const src = house.homes.find((o) => o.room.id === c.room);
      const gid = guestId(c.room, c.id);
      // そのあいだに見る部屋が変わって、持ち主の部屋を見ていたら持ってこない（目の前で棚の物が消えないように）
      if (src && src !== h && src !== house.viewing && storedTop(src.state, c.id) && !(gid in h.state.floor)) {
        const stop = plan.stops[0];
        src.state = liftOut(src.room, src.state, c.id);
        h.state = placeOnFloor(h.room, h.state, gid, c.to.x, c.to.y, c.to.turn, false);
        const from: Pose = stop ? { x: stop.spot.x, y: stop.spot.y, z: stop.spot.z + 0.3, face: 'y', lying: false } : { x: c.to.x, y: c.to.y, z: 1, face: 'y', lying: false };
        falls.push({ id: gid, from, carried: true });
      }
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
      // マグ・びんは、こぼれることがある
      const sp = spill ? maybeSpill(h.room, h.state, st.id, h.spillRng, spill) : null;
      if (sp?.spill) {
        h.state = sp.state;
        falls.push({ id: st.id, from, spill: sp.spill });
      } else falls.push({ id: st.id, from });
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
function apply(h: Home, r: { visit: Visit; started?: Visit }, cfg: VisitConfig, house?: HouseCtx): boolean {
  if (r.started?.mode === 'bird') h.birdVisits++;
  if (r.started?.mode === 'wind') h.windVisits++;
  const changed = r.visit !== h.visit;
  if (isVisiting(h.visit) && !isVisiting(r.visit)) h.done.clear();
  h.visit = r.visit;
  if (r.started?.mode === 'cat' && house) planCarry(h, house, cfg);
  return changed;
}

/**
 * 部屋の時間を now まで進める：計画の手順のうち時刻が来た分を当てはめてから、猫か鳥が来るのを始める・終える。
 * 落ちた物と、来るのが始まった・終わったか（changed）を返す。
 * house を渡すと、猫がほかの部屋の物を持ってくることもある（cfg.carry）
 */
export function tickHome(h: Home, now: number, cfg: VisitConfig, busyId: string | null, house?: HouseCtx): { falls: Fall[]; changed: boolean } {
  // 先に手順を当てはめる（しばらく時間が飛んで、来るのが終わる時刻を過ぎていても、落とす分は落とす）
  const falls = runSteps(h, now, busyId, house, cfg.spill);
  const changed = apply(h, visitTick(h.room, h.state, h.visit, now, h.rng, cfg, busyId, `bird${h.birdVisits + 1}`, `wind${h.windVisits + 1}`), cfg, house);
  return { falls, changed };
}

/**
 * 休んでいる猫が、へそ天でくつろいでいるか：部屋がきれいで、猫も鳥も（庭は風も）来ていないとき。
 * 片付けた部屋を眺める時間（CONFIG.visit.waitSec）のごほうび。鳥が来たら、まだ散らかっていなくても、いつもの丸まった寝姿に戻る
 */
export function catRelaxes(h: Home): boolean {
  return isClean(h.state) && !isVisiting(h.visit);
}

/**
 * 来ている猫・鳥にさわった（タップした）：猫はなでられて、鳥はおどろいて、まだの手順（物を落とす・ゴミを置く・
 * ほかの部屋の物を持ってくる・布団を乱す）をやめて帰る。風は止められない。
 * 帰り始めたら、猫か鳥か（来ていない・風・もう帰っている途中なら null）。乱数は使わない
 */
export function shoo(h: Home, now: number, cfg: VisitConfig): 'cat' | 'bird' | null {
  const v = h.visit;
  if (v.mode === 'cat') {
    const plan = petCat(v.plan, now, cfg.cat);
    if (!plan) return null;
    h.visit = { mode: 'cat', plan };
    return 'cat';
  }
  if (v.mode === 'bird') {
    const plan = shooBird(v.plan, now, cfg.bird);
    if (!plan) return null;
    h.visit = { mode: 'bird', plan };
    return 'bird';
  }
  return null;
}

/** 「散らかす」ボタン：その部屋に、すぐ猫か鳥（庭は風も）が来る（来ている間は何もしない） */
export function callNow(h: Home, now: number, cfg: VisitConfig, busyId: string | null, house?: HouseCtx): boolean {
  return apply(h, visitNow(h.room, h.state, h.visit, now, h.rng, cfg, busyId, `bird${h.birdVisits + 1}`, `wind${h.windVisits + 1}`), cfg, house);
}

/**
 * よその部屋の物 gid を、部屋 h の床から持ち主の部屋に戻す（持ち主の部屋の空いている所にしまう）。
 * 戻した先の部屋を返す（よその部屋の物でない・床にない・持ち主の部屋が家にないときは null）
 */
export function sendHome(homes: readonly Home[], h: Home, gid: string): Home | null {
  const g = parseGuest(gid);
  const owner = g ? homes.find((o) => o.room.id === g.owner) : undefined;
  if (!g || !owner || owner === h || !(gid in h.state.floor)) return null;
  h.state = liftOut(h.room, h.state, gid);
  owner.state = putAway(owner.room, owner.state, g.id);
  return owner;
}

/**
 * よその部屋の物の行方をそろえる（保存から戻したとき。データが変わって最初からにした部屋があると、ずれるので）。
 * - よその部屋の物で、持ち主の部屋にもある物・持ち主の部屋が家にない物・同じ物が2つあるうちの2つめは、消す
 * - どこにもない物（よその部屋に持っていかれたまま、その部屋が最初からになった物）は、持ち主の部屋の空いている所にしまう
 * 直した数を返す
 */
export function fixAway(homes: readonly Home[]): number {
  let fixed = 0;
  const claimed = new Set<string>();
  for (const h of homes) {
    for (const gid of guestsOf(h.state)) {
      const g = parseGuest(gid);
      const owner = g ? homes.find((o) => o.room.id === g.owner) : undefined;
      if (g && owner && owner !== h && itemOf(owner.room, g.id) && locate(owner.state, g.id).at === 'gone' && !claimed.has(gid)) {
        claimed.add(gid);
        continue;
      }
      h.state = liftOut(h.room, h.state, gid);
      fixed++;
    }
  }
  for (const h of homes)
    for (const it of h.room.items) {
      if (locate(h.state, it.id).at !== 'gone' || claimed.has(guestId(h.room.id, it.id))) continue;
      h.state = putAway(h.room, h.state, it.id);
      fixed++;
    }
  return fixed;
}
