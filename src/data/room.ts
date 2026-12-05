import raw from '../../data/room.json';
import type { RoomDef } from '../types';

/** 部屋の定義がおかしくないか調べる。問題があれば文章のリストを返す（空なら OK） */
export function checkRoom(room: RoomDef): string[] {
  const errors: string[] = [];
  const { size, shelf, bin } = room;
  const cats = new Set(room.categories.map((c) => c.id));
  const ids = new Set<string>();

  for (const b of room.books) {
    if (ids.has(b.id)) errors.push(`本の id が重複している：${b.id}`);
    ids.add(b.id);
    if (!cats.has(b.category)) errors.push(`${b.id} の種類 ${b.category} が categories にない`);
    if (!(b.t > 0 && b.h > 0 && b.depth > 0)) errors.push(`${b.id} の大きさが0以下`);
    if (b.depth > shelf.depth) errors.push(`${b.id} の奥行きが本棚より深い`);
    if (!/^#[0-9a-f]{6}$/i.test(b.color)) errors.push(`${b.id} の色が #rrggbb になっていない`);
  }

  const inner = shelf.y1 - shelf.y0 - shelf.side * 2;
  shelf.levels.forEach((lv, i) => {
    if (!cats.has(lv.category)) errors.push(`${i + 1}段目の種類 ${lv.category} が categories にない`);
    const next = shelf.levels[i + 1];
    const ceil = next ? next.z - shelf.board : shelf.height - shelf.board;
    if (lv.z + lv.h > ceil + 1e-9) errors.push(`${i + 1}段目の高さが上の棚板にぶつかる`);
  });

  // 種類ごとに、その種類の本が全部その種類の段に入るか
  for (const c of room.categories) {
    const levels = shelf.levels.filter((lv) => lv.category === c.id);
    const books = room.books.filter((b) => b.category === c.id);
    if (books.length === 0) continue;
    if (levels.length === 0) {
      errors.push(`${c.name}を入れる段がない`);
      continue;
    }
    const total = books.reduce((s, b) => s + b.t, 0);
    if (total > inner * levels.length) errors.push(`${c.name}が段に入りきらない`);
    const maxH = Math.max(...books.map((b) => b.h));
    if (levels.some((lv) => lv.h < maxH)) errors.push(`${c.name}のいちばん背の高い本が入らない段がある`);
  }

  const inRoom = (x: number, y: number) => x > 0 && x < size.w && y > 0 && y < size.d;
  if (!(shelf.y0 > 0 && shelf.y1 < size.d && shelf.depth < size.w)) errors.push('本棚が部屋からはみ出している');
  if (shelf.height > size.h) errors.push('本棚が天井より高い');
  if (!inRoom(bin.x - bin.r, bin.y - bin.r) || !inRoom(bin.x + bin.r, bin.y + bin.r)) errors.push('ゴミ箱が部屋からはみ出している');
  if (!inRoom(room.catRest.x, room.catRest.y)) errors.push('猫の休む場所が部屋の外');
  if (room.start.floorBooks > room.books.length) errors.push('最初に床に出す本の数が、本の数より多い');
  return errors;
}

function load(): RoomDef {
  const room = raw as unknown as RoomDef;
  const errors = checkRoom(room);
  if (errors.length) throw new Error(`data/room.json に問題があります：\n${errors.join('\n')}`);
  return room;
}

export const ROOM: RoomDef = load();
