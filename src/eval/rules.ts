/**
 * 並べ方のルールに合っているかを数える、描画とは関係ない関数。
 * 「崩れ」= ルールどおりにするために抜かないといけない本。
 */

export type Direction = 'asc' | 'desc';

/** いちばん長い「順番どおり（同じ値はどちらが先でもOK）」の並びに入る本に true */
export function longestOrderedKeep<T>(keys: readonly T[], cmp: (a: T, b: T) => number): boolean[] {
  const n = keys.length;
  const len = new Array<number>(n).fill(1);
  const prev = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      if (cmp(keys[j] as T, keys[i] as T) <= 0 && (len[j] as number) + 1 > (len[i] as number)) {
        len[i] = (len[j] as number) + 1;
        prev[i] = j;
      }
    }
  }
  const keep = new Array<boolean>(n).fill(false);
  if (n === 0) return keep;
  let end = 0;
  for (let i = 0; i < n; i++) if ((len[i] as number) >= (len[end] as number)) end = i;
  for (let i = end; i >= 0; i = prev[i] as number) keep[i] = true;
  return keep;
}

/** 昇順・降順のうち、崩れが少ないほうを返す（同じなら昇順） */
export function bestOrder<T>(
  keys: readonly T[],
  cmp: (a: T, b: T) => number,
): { direction: Direction; keep: boolean[]; breaks: number } {
  const asc = longestOrderedKeep(keys, cmp);
  const desc = longestOrderedKeep(keys, (a, b) => cmp(b, a));
  const ba = asc.filter((k) => !k).length;
  const bd = desc.filter((k) => !k).length;
  return bd < ba ? { direction: 'desc', keep: desc, breaks: bd } : { direction: 'asc', keep: asc, breaks: ba };
}

/**
 * 同じ種類どうしがまとまって並ぶように残せる、いちばん多い本に true。
 * （残した本だけを見たとき、どの種類も1か所にまとまっている）
 */
export function groupedKeep(cats: readonly string[]): boolean[] {
  const n = cats.length;
  const kinds = [...new Set(cats)];
  const idx = cats.map((c) => kinds.indexOf(c));
  const memo = new Map<string, number>();

  // i 番目以降で残せる最大数。last = 今まとまっている種類、closed = もう閉じた種類
  const best = (i: number, last: number, closed: number): number => {
    if (i === n) return 0;
    const key = `${i},${last},${closed}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const c = idx[i] as number;
    let v = best(i + 1, last, closed); // この本を抜く
    if (c === last) {
      v = Math.max(v, 1 + best(i + 1, last, closed));
    } else if ((closed & (1 << c)) === 0) {
      const nextClosed = last >= 0 ? closed | (1 << last) : closed;
      v = Math.max(v, 1 + best(i + 1, c, nextClosed));
    }
    memo.set(key, v);
    return v;
  };

  // 答えをたどって、残す本に印をつける
  const keep = new Array<boolean>(n).fill(false);
  let last = -1;
  let closed = 0;
  for (let i = 0; i < n; i++) {
    const total = best(i, last, closed);
    const c = idx[i] as number;
    let takeNext: { last: number; closed: number } | null = null;
    if (c === last) takeNext = { last, closed };
    else if ((closed & (1 << c)) === 0) takeNext = { last: c, closed: last >= 0 ? closed | (1 << last) : closed };
    if (takeNext && 1 + best(i + 1, takeNext.last, takeNext.closed) === total) {
      keep[i] = true;
      last = takeNext.last;
      closed = takeNext.closed;
    }
  }
  return keep;
}
