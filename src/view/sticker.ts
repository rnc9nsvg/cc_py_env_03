import { CONFIG } from '../config';

/**
 * シール風の仕上げ。描き終わった部屋の絵（SVG の文字列）の色をパステルにして、
 * 塗った形のふちの線を白く太くする（ステッカーのように見せる）。
 * 部屋のデータ（物の色）は変えないので、保存は消えない。CONFIG.look.sticker でオン・オフする。
 * 空いている場所・選んだ物のオレンジの目印は CSS（src/style.css）で色をつけているので、ここでは変わらない
 */

/** 白いふちの色 */
export const RIM = '#fffdf8';

/** 変えない色（目や鼻など、暗いままにしたい点と、白・オレンジの目印） */
const KEEP = new Set(['#3d342c', '#ffffff', '#fff', '#fffdf8', '#f0a030']);

/** 色ごとの手直し（決まったルールで変えると合わない色だけ）。キーは元の色（小文字） */
const TUNE: Record<string, string> = {
  // 猫の目（こはく色）は、薄くなりすぎないように
  '#d9a62e': '#e9b94a',
  // 鼻と口のピンクは、少し濃いまま
  '#e58a8a': '#ec9a9a',
};

function hexRgb(h: string): [number, number, number] {
  const s = h.length === 4 ? [...h.slice(1)].map((c) => c + c).join('') : h.slice(1);
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as [number, number, number];
}

function rgbHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function hueToRgb(p: number, q: number, t: number): number {
  const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
  if (u < 1 / 6) return p + (q - p) * 6 * u;
  if (u < 1 / 2) return q;
  if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
  return p;
}

/** パステルにする：明るく（l を 0.5〜0.95 に寄せる）、あざやかさを少し落とす */
function pastelOf(hex: string): string {
  const [r, g, b] = hexRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d > 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : max === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6;
  }
  const L = Math.min(0.95, 0.5 + l * 0.45);
  const S = Math.min(1, s * 0.75);
  if (S === 0) return rgbHex(L, L, L);
  const q = L < 0.5 ? L * (1 + S) : L + S - L * S;
  const p = 2 * L - q;
  return rgbHex(hueToRgb(p, q, h + 1 / 3), hueToRgb(p, q, h), hueToRgb(p, q, h - 1 / 3));
}

const memo = new Map<string, string>();

/** 1色をシール風の色にする（#rgb・#rrggbb） */
export function stickerColor(hex: string): string {
  const k = hex.toLowerCase();
  let v = memo.get(k);
  if (v === undefined) {
    v = KEEP.has(k) ? hex : (TUNE[k] ?? pastelOf(k));
    memo.set(k, v);
  }
  return v;
}

const HEX = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
const SHAPE = /<(polygon|path|circle|ellipse|rect)\b([^>]*?)(\/?)>/g;

/** 部屋の絵をシール風にする。塗った形（fill が none でない）のふちの線は白く、CONFIG.look.rimScale 倍の太さに */
export function sticker(svg: string): string {
  const k = CONFIG.look.rimScale;
  return svg.replace(HEX, stickerColor).replace(SHAPE, (m, tag: string, attrs: string, end: string) => {
    if (!/\bstroke="(?!none)/.test(attrs) || !/\bfill="(?!none)/.test(attrs)) return m;
    const a = attrs
      .replace(/\bstroke="[^"]*"/, `stroke="${RIM}"`)
      .replace(/\bstroke-width="([\d.]+)"/, (_w, n: string) => `stroke-width="${+(Number(n) * k).toFixed(2)}"`);
    return `<${tag}${a}${end}>`;
  });
}
