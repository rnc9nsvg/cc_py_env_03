import { expect } from 'vitest';
import { ROOM, spotsOf } from '../src/data/room';
import { canPlace, fold, initialState, insertBook, isClean, kindOf, putInSpot, throwAway } from '../src/state/room';
import type { RoomState } from '../src/types';

/** 最初の状態から全部片付けた部屋（広げてある服は、たたんでからしまう） */
export function cleanRoom(seed = 3): RoomState {
  let s = initialState(ROOM, seed);
  for (const id of Object.keys(s.floor)) {
    s = fold(ROOM, s, id);
    if (s.trash[id]) s = throwAway(ROOM, s, id);
    else if (kindOf(ROOM, s, id) === 'book')
      s = insertBook(ROOM, s, id, ROOM.bookshelf.levels.findIndex((_, i) => canPlace(ROOM, s, id, { at: 'shelf', level: i }).ok), 0);
    else s = putInSpot(ROOM, s, id, spotsOf(ROOM).find((sp) => canPlace(ROOM, s, id, { at: 'spot', spot: sp.id }).ok)!.id);
  }
  expect(isClean(s)).toBe(true);
  return s;
}
