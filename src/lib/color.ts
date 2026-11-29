import { CONFIG } from '../config';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export function parseHex(hex: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m || !m[1]) throw new Error(`色の形式が違う: ${hex}`);
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** 色相（0〜360）と chroma（0〜1） */
export function hueAndChroma(hex: string): { hue: number; chroma: number } {
  const { r, g, b } = parseHex(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const c = max - min;
  let hue = 0;
  if (c > 0) {
    if (max === r) hue = 60 * ((g - b) / c);
    else if (max === g) hue = 60 * ((b - r) / c) + 120;
    else hue = 60 * ((r - g) / c) + 240;
  }
  if (hue < 0) hue += 360;
  return { hue, chroma: c / 255 };
}

/** 色別の判定で使うグループ名 */
export function colorGroup(hex: string): string {
  const { hue, chroma } = hueAndChroma(hex);
  if (chroma < CONFIG.monoChroma) return CONFIG.monoGroupName;
  for (const g of CONFIG.colorGroups) {
    const inRange = g.from <= g.to ? hue >= g.from && hue < g.to : hue >= g.from || hue < g.to;
    if (inRange) return g.name;
  }
  return CONFIG.monoGroupName;
}

/** 背景色の上で読みやすい文字色 */
export function textColorFor(hex: string): string {
  const { r, g, b } = parseHex(hex);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return lum > 0.36 ? '#2a2418' : '#fbf6ea';
}
