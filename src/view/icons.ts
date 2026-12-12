/**
 * 画面のボタンのアイコン（24×24、線で描く。色は文字の色 currentColor）。
 * 部屋のタブのアイコンは、部屋の id ごと。知らない部屋は家の形
 */

const PATHS = {
  sound: '<path class="spk" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="wave" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/><path class="mute" d="M16 9.5l5 5M21 9.5l-5 5"/>',
  more: '<circle cx="5.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18.5" cy="12" r="1.4"/>',
  paw: '<ellipse cx="12" cy="15.5" rx="4.2" ry="3.4"/><circle cx="6.6" cy="10.4" r="1.7"/><circle cx="9.6" cy="7.2" r="1.7"/><circle cx="14.4" cy="7.2" r="1.7"/><circle cx="17.4" cy="10.4" r="1.7"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  living: '<path d="M4 11V8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5V11"/><path d="M3 11.5a1.5 1.5 0 0 1 3 0V14h12v-2.5a1.5 1.5 0 0 1 3 0V17H3z"/><path d="M5 17v2M19 17v2"/>',
  kids: '<rect x="4" y="11" width="7" height="8" rx="1"/><rect x="13" y="11" width="7" height="8" rx="1"/><path d="M8.5 4l3.5 6h-7z"/>',
  study: '<path d="M4 5.5h5.5A2.5 2.5 0 0 1 12 8v11a2 2 0 0 0-2-2H4z"/><path d="M20 5.5h-5.5A2.5 2.5 0 0 0 12 8v11a2 2 0 0 1 2-2h6z"/>',
  kitchen: '<path d="M5 10h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M3 10h18M10 6.5c0-1 .8-1.5 2-1.5s2 .5 2 1.5"/>',
  bedroom: '<path d="M3 18V7M3 13h18v5M21 18v-5"/><rect x="5" y="9.5" width="5" height="3.5" rx="1.2"/>',
  garden: '<circle cx="12" cy="9" r="5.5"/><path d="M12 14.5V20M9 20h6"/>',
  house: '<path d="M4 11l8-6 8 6v8H4z"/><path d="M10 19v-5h4v5"/>',
} as const;

export type IconName = keyof typeof PATHS;

/** アイコンの SVG（文字列）。部屋の id を渡したときは、その部屋のアイコン */
export function iconSvg(name: string): string {
  const d = name in PATHS ? PATHS[name as IconName] : PATHS.house;
  return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
}
