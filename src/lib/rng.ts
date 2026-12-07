/** シード付きの乱数（mulberry32）。同じシードなら同じステージになる */
export function createRng(seed: number): () => number {
  return createSavableRng(seed);
}

/** 続きを保存できる乱数。state() がいまの位置で、createSavableRng(state()) で続きから作り直せる */
export interface SavableRng {
  (): number;
  state(): number;
}

/** createRng と同じ数が出る乱数（進み具合を保存するときに、乱数の続きも保存するため） */
export function createSavableRng(seed: number): SavableRng {
  let a = seed >>> 0;
  const next = (() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as SavableRng;
  next.state = () => a;
  return next;
}

export function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export function shuffle<T>(rng: () => number, items: readonly T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

/** URL にシードがないときに使う、ランダムなシード */
export function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}
