// 把 src/worker/entry.ts 連同引擎（acorn、astring）打包成單一 IIFE，寫成 TS 字串常數，
// 讓 createEngine() 能在執行時以 Blob URL 建立 Worker（不依賴外部 worker 檔）。
//   用法：npm run build:worker -w @pt/engine
// 修改 src/ 下任何會被 worker 用到的檔案後都要重跑；test/worker-source.test.ts 會檢查產物是否最新。
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export const OUT_FILE = fileURLToPath(new URL('../src/worker/worker-source.generated.ts', import.meta.url));

const HEADER =
  '// 自動產生，請勿手改。重新產生：npm run build:worker -w @pt/engine\n' +
  '// 來源：src/worker/entry.ts（含引擎、acorn、astring，已壓縮）\n';

export async function buildWorkerSource() {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('../src/worker/entry.ts', import.meta.url))],
    absWorkingDir: root,
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify: true,
    legalComments: 'none',
    logLevel: 'silent',
  });
  const out = result.outputFiles?.[0];
  if (!out) throw new Error('esbuild produced no output');
  return out.text;
}

export function renderModule(source) {
  return `${HEADER}export const WORKER_SOURCE: string = ${JSON.stringify(source)};\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const source = await buildWorkerSource();
  writeFileSync(OUT_FILE, renderModule(source));
  console.log(`wrote ${OUT_FILE} (${source.length} chars)`);
}
