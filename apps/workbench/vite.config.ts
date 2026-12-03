import { defineConfig } from 'vite';
import { serveTestFixtures } from './build/serve-test-fixtures';
import { stripLevelSecrets } from './build/strip-levels';

/**
 * 一般的多檔打包（index.html＋hashed JS／CSS 檔）。
 *
 * 不再用單一 HTML：Vercel 上的 CSP 不允許 inline script（`script-src 'self' https://accounts.google.com/gsi/client`），
 * 單檔把所有 JS 塞進 `<script>` 就得開 `'unsafe-inline'`，等於放棄 XSS 防線。
 * 打包產物只包含自己網站的檔案，不引用任何外部資源（GIS 腳本是登入畫面執行時才動態載入）。
 */
export default defineConfig({
  plugins: [stripLevelSecrets(), serveTestFixtures()],
  server: { port: 5173 },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 4000,
  },
});
