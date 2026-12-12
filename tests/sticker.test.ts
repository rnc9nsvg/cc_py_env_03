import { describe, expect, it } from 'vitest';
import { RIM, sticker, stickerColor } from '../src/view/sticker';

describe('シール風の仕上げ', () => {
  it('色をパステル（もとより明るい色）にする', () => {
    const out = stickerColor('#5b9bd5');
    expect(out).not.toBe('#5b9bd5');
    const lum = (h: string) => [1, 3, 5].reduce((a, i) => a + parseInt(h.slice(i, i + 2), 16), 0);
    expect(lum(out)).toBeGreaterThan(lum('#5b9bd5'));
  });

  it('オレンジの目印・白・目の暗い色は変えない', () => {
    expect(stickerColor('#f0a030')).toBe('#f0a030');
    expect(stickerColor('#ffffff')).toBe('#ffffff');
    expect(stickerColor('#3d342c')).toBe('#3d342c');
    expect(sticker('<path d="M0 0" fill="none" stroke="#f0a030" stroke-width="2"/>')).toBe(
      '<path d="M0 0" fill="none" stroke="#f0a030" stroke-width="2"/>',
    );
  });

  it('塗った形のふちは白く、太くする。塗らない線はふちにしない', () => {
    const out = sticker('<polygon points="0,0 1,1" fill="#336699" stroke="#223344" stroke-width="1"/><line x1="0" stroke="#223344" stroke-width="1"/>');
    expect(out).toContain(`<polygon points="0,0 1,1" fill="${stickerColor('#336699')}" stroke="${RIM}" stroke-width="1.5"/>`);
    expect(out).toContain(`<line x1="0" stroke="${stickerColor('#223344')}" stroke-width="1"/>`);
  });

  it('class や style の中身は変えない', () => {
    const src = '<g class="cat-zz" style="animation-duration:900ms;animation-delay:-100ms"><text>z</text></g>';
    expect(sticker(src)).toBe(src);
  });
});
