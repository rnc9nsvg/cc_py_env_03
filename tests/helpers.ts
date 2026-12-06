import { expect } from 'vitest';
import { LIVING, spotsOf, stacksOf } from '../src/data/room';
import { canPlace, fold, hangGarment, initialState, insertBook, isClean, kindOf, makeBed, putInSpot, putOnStack, throwAway } from '../src/state/room';
import type { RoomDef, RoomState } from '../src/types';

/** リビング。家具がぜんぶそろっている部屋なので、テストでは家具があるものとして扱う */
export const ROOM = LIVING as RoomDef & Required<Pick<RoomDef, 'bookshelf' | 'toyShelf' | 'mugShelf' | 'sofa' | 'windowsill' | 'clothShelf'>>;

/** 最初の状態から全部片付けた部屋（広げてある服は、たたんでからしまう。洋服はハンガーにかけて、布団は整える）。room を渡さなければリビング */
export function cleanRoom(seed = 3, room: RoomDef = ROOM): RoomState {
  let s = initialState(room, seed);
  for (const id of Object.keys(s.floor)) {
    s = fold(room, s, id);
    if (s.trash[id]) s = throwAway(room, s, id);
    else if (kindOf(room, s, id) === 'book')
      s = insertBook(room, s, id, (room.bookshelf?.levels ?? []).findIndex((_, i) => canPlace(room, s, id, { at: 'shelf', level: i }).ok), 0);
    else if (kindOf(room, s, id) === 'garment') s = hangGarment(room, s, id, s.rail?.length ?? 0);
    else if (stacksOf(room).some((st) => st.kind === kindOf(room, s, id)))
      s = putOnStack(room, s, id, stacksOf(room).find((st) => canPlace(room, s, id, { at: 'stack', stack: st.id }).ok)!.id);
    else s = putInSpot(room, s, id, spotsOf(room).find((sp) => canPlace(room, s, id, { at: 'spot', spot: sp.id }).ok)!.id);
  }
  s = makeBed(s);
  expect(isClean(s)).toBe(true);
  return s;
}
