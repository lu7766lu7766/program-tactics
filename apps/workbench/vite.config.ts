import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * 打包成單一 dist/index.html：所有 JS、CSS 都 inline，不載入任何外部資源。
 * 由 WP3 的 GAS 專案複製後以 HtmlService 提供（見 README.md）。
 */
export default defineConfig({
  plugins: [viteSingleFile()],
  server: { port: 5173 },
  build: {
    target: 'es2020',
    // 不產生 modulepreload polyfill 以外的額外檔案；單檔不需要
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 4000,
  },
});
