import { CONFIG } from '../config';
import { createRng, randInt, shuffle } from '../lib/rng';
import type { Book, ShelfSpec, Stage, StageBook } from '../types';

type StageConfig = typeof CONFIG.stage;
type FormatConfig = typeof CONFIG.formats;

const MAX_ATTEMPTS = 60;

/**
 * ステージを作る。
 * - 段はどれも同じ幅。大型本は背の高い段にしか入らない
 * - 本の厚みは「段ごとにぴったり埋まる分け方」が必ずあるように調整する
 * - そのうち1段だけ、余り（slack）が出る。全部しまうと余りの合計は必ずこの値になる
 */
export function generateStage(
  books: readonly Book[],
  seed: number,
  stageCfg: StageConfig = CONFIG.stage,
  formatCfg: FormatConfig = CONFIG.formats,
): Stage {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const stage = tryGenerate(books, seed, attempt, stageCfg, formatCfg);
    if (stage) return stage;
  }
  throw new Error(`ステージを作れなかった（seed=${seed}）。config の厚みの範囲を見直してください`);
}

function tryGenerate(
  books: readonly Book[],
  seed: number,
  attempt: number,
  cfg: StageConfig,
  formats: FormatConfig,
): Stage | null {
  const rng = createRng((seed ^ Math.imul(attempt + 1, 0x9e3779b1)) >>> 0);
  const total = cfg.shelfCount * cfg.booksPerShelf;
  const tall = new Set<number>(cfg.tallShelfIndexes);
  const tallCapacity = cfg.tallShelfIndexes.length * cfg.booksPerShelf;

  // 1. 本を選ぶ（大型本は上限まで）
  const picked: Book[] = [];
  let large = 0;
  for (const b of shuffle(rng, books)) {
    if (picked.length >= total) break;
    if (b.format === '大型本') {
      if (large >= Math.min(cfg.maxLargeBooks, tallCapacity)) continue;
      large++;
    }
    picked.push(b);
  }
  if (picked.length < total) return null;

  // 2. 厚みを決める
  const thickness = new Map<string, number>();
  for (const b of picked) {
    const [min, max] = formats[b.format].thicknessMm;
    thickness.set(b.id, randInt(rng, min, max));
  }

  // 3. 段に分ける（大型本は背の高い段へ）
  const groups: string[][] = Array.from({ length: cfg.shelfCount }, () => []);
  const tallList = cfg.tallShelfIndexes.slice();
  let t = 0;
  const rest: string[] = [];
  for (const b of picked) {
    if (b.format === '大型本') {
      const idx = tallList[t++ % tallList.length] as number;
      groups[idx]?.push(b.id);
    } else {
      rest.push(b.id);
    }
  }
  for (const id of shuffle(rng, rest)) {
    const idx = groups.findIndex((g) => g.length < cfg.booksPerShelf);
    if (idx < 0) return null;
    groups[idx]?.push(id);
  }

  // 4. 段の幅（全段共通）と、段ごとの目標の合計を決める
  const sums = groups.map((g) => g.reduce((s, id) => s + (thickness.get(id) ?? 0), 0));
  const mean = sums.reduce((s, v) => s + v, 0) / sums.length;
  const width = Math.round(mean / cfg.widthRoundMm) * cfg.widthRoundMm;
  const slackShelf = randInt(rng, 0, cfg.shelfCount - 1);
  const slack = randInt(rng, cfg.slackMm[0], cfg.slackMm[1]);
  const targets = groups.map((_, i) => width - (i === slackShelf ? slack : 0));

  // 5. 厚みを1mmずつ動かして目標に合わせる
  const formatOf = new Map(picked.map((b) => [b.id, b.format] as const));
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i] as string[];
    let diff = (targets[i] as number) - (sums[i] as number);
    while (diff !== 0) {
      const step = diff > 0 ? 1 : -1;
      const movable = g.filter((id) => {
        const [min, max] = formats[formatOf.get(id) as Book['format']].thicknessMm;
        const v = (thickness.get(id) as number) + step;
        return v >= min && v <= max;
      });
      if (movable.length === 0) return null;
      const id = movable[Math.floor(rng() * movable.length)] as string;
      thickness.set(id, (thickness.get(id) as number) + step);
      diff -= step;
    }
  }

  const shelves: ShelfSpec[] = groups.map((_, i) => ({
    widthMm: width,
    heightMm: tall.has(i) ? cfg.tallShelfHeightMm : cfg.shelfHeightMm,
  }));
  const stageBooks: Record<string, StageBook> = {};
  for (const b of picked) {
    stageBooks[b.id] = {
      ...b,
      thicknessMm: thickness.get(b.id) as number,
      heightMm: formats[b.format].heightMm,
    };
  }
  // 背の高さが段に入らない本があったら作り直す（設定ミスの保険）
  for (let i = 0; i < groups.length; i++) {
    const h = (shelves[i] as ShelfSpec).heightMm;
    if ((groups[i] as string[]).some((id) => (stageBooks[id] as StageBook).heightMm > h)) return null;
  }

  return {
    seed,
    shelves,
    books: stageBooks,
    initialCart: shuffle(rng, picked.map((b) => b.id)),
    solution: groups,
  };
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}
