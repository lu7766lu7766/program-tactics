import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // tsc -b 會在各套件產生 dist/，只跑原始碼的測試
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
});
