/**
 * 調整用の数値はぜんぶここに置く。
 * 触ってみて「重い」「吸い付きが弱い」などがあったら、ここを変える。
 */
export const CONFIG = {
  /** 判型ごとの背の高さと、ステージ生成で使う厚みの範囲（mm） */
  formats: {
    文庫: { heightMm: 148, thicknessMm: [11, 22] },
    新書: { heightMm: 173, thicknessMm: [11, 22] },
    単行本: { heightMm: 188, thicknessMm: [17, 32] },
    大型本: { heightMm: 257, thicknessMm: [12, 26] },
  },

  stage: {
    /** 段の数 */
    shelfCount: 3,
    /** 1段あたりの冊数の目安（合計冊数 = shelfCount × booksPerShelf） */
    booksPerShelf: 8,
    /** ふつうの段の高さ（mm）。単行本まで入る */
    shelfHeightMm: 205,
    /** 大型本が入る段の高さ（mm） */
    tallShelfHeightMm: 275,
    /** 大型本が入る段（0 = いちばん上） */
    tallShelfIndexes: [2],
    /** 1ステージに出す大型本の上限 */
    maxLargeBooks: 4,
    /** 全部しまったときに余る幅の合計（mm）。この範囲でランダム */
    slackMm: [8, 16],
    /** 段の幅を丸める単位（mm） */
    widthRoundMm: 5,
  },

  eval: {
    /** これより冊数が少ない段は、並べ方のルールを判定しない */
    minBooksForRule: 3,
    /** そろい具合（崩れていない本の割合）がこれ以上なら「◯◯順」と読み取る */
    detectScore: 0.85,
    /** ルールが読み取れなかった段の一貫性は、そろい具合にこの値をかける */
    undetectedFactor: 0.5,
    /** 同じ本を適当に並べても、この確率以上でそろってしまう並びはルールとして読み取らない */
    maxChance: 0.1,
    /** 偶然そろう確率を出すときに、シャッフルして試す回数 */
    chanceTrials: 400,
    /** 余りがこの幅以下なら「ぴったり」（mm） */
    exactToleranceMm: 0,
    /** 背の高さ（判型）が全部そろっている段1つごとのボーナス */
    sameHeightBonus: 0.05,
    /** 合計点の重み */
    weights: { consistency: 0.6, fit: 0.4 },
    /** ★3 と ★2 になる合計点の下限 */
    starThresholds: [0.9, 0.7],
  },

  /** 色別の判定で使う色のグループ（色相の範囲、度） */
  colorGroups: [
    { name: '赤', from: 340, to: 12 },
    { name: 'オレンジ', from: 12, to: 40 },
    { name: '黄色', from: 40, to: 70 },
    { name: '緑', from: 70, to: 170 },
    { name: '青', from: 170, to: 250 },
    { name: '紫', from: 250, to: 340 },
  ],
  /** 彩度（chroma）がこれ未満の色は「白黒」グループ */
  monoChroma: 0.12,
  monoGroupName: '白黒',

  layout: {
    // --- 段を縦に積むとき（スマホ・縦長のタブレット） ---
    /** 本棚の横幅の上限（px） */
    bookcaseMaxWidthPx: 640,
    /** 横方向の拡大率の上限（px/mm） */
    maxPxPerMm: 3,
    /** 本棚の高さを画面の高さのこの割合に収めようとする */
    fitHeightRatio: 0.5,
    /** 縦をつぶすのはここまで（縦の px/mm ÷ 横の px/mm の下限）。本の厚みと段の幅の比率は常に保つ */
    minVerticalRatio: 0.3,

    // --- 段を横に並べるとき（PC など横長の画面） ---
    /** 横長の画面（幅 > 高さ）で、幅がこれ以上なら段を横に並べる（px） */
    sideMinWidthPx: 760,
    /** 横に並べたときの、本棚全体の横幅の上限（px） */
    sideBookcaseMaxWidthPx: 1080,
    /** 横に並べたときの、段と段のすき間（px） */
    sideGapPx: 14,
    sideMaxPxPerMm: 2.4,
    /** いちばん背の高い段を、画面の高さのこの割合に収めようとする */
    sideFitHeightRatio: 0.4,
    sideMinVerticalRatio: 0.45,

    /** ブックトラックの本は、本棚の本の高さのこの割合で表示する（厚みは本棚と同じ） */
    cartHeightRatio: 0.5,
    /** 背表紙の文字の大きさ（px）の上限と、厚みに対する割合 */
    spineFontMaxPx: 13,
    spineFontRatio: 0.6,
    /** 本の幅がこれ未満だと作者名を出さない（px） */
    spineAuthorMinWidthPx: 22,
  },

  feel: {
    /** これだけ動かしたらドラッグ開始（px） */
    dragStartPx: 7,
    /** ドラッグ中の本の傾き（度） */
    ghostTiltDeg: -4,
    /** 差し込んだときのアニメーションの長さ（ms） */
    insertAnimMs: 260,
    /** 入らなかったときに段が揺れる長さ（ms） */
    shakeMs: 350,
    /** 選んだ本が浮き上がる高さ（px） */
    selectLiftPx: 8,
    /** 画面の上下の端にこれだけ近づくと自動スクロール（px） */
    autoScrollEdgePx: 70,
    /** 自動スクロールの速さ（px/フレーム） */
    autoScrollSpeed: 10,
    /** お知らせの表示時間（ms） */
    toastMs: 1800,
  },
} as const;

export type Config = typeof CONFIG;
