import { defineConfig } from 'vite';

export default defineConfig({
  // 單一 HTML 打包（vite-plugin-singlefile）留待第二階段
  server: { port: 5173 },
  build: { target: 'es2020' },
});
