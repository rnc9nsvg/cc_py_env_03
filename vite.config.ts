import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages（/リポジトリ名/ の下）でも動くように相対パスで出力する
  base: './',
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
