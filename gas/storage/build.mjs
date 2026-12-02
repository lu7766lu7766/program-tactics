import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));

function readFlag(flagName) {
  const idx = process.argv.indexOf(flagName);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `${flagName}=`;
  const matched = process.argv.find((arg) => arg.startsWith(prefix));
  return matched ? matched.slice(prefix.length) : undefined;
}

const outDir = resolve(readFlag('--out-dir') ?? resolve(here, 'dist/gas'));
const workbenchDistHtml = resolve(
  readFlag('--workbench-html') ?? resolve(here, '../../apps/workbench/dist/index.html'),
);
const metafilePath = readFlag('--metafile');

mkdirSync(outDir, { recursive: true });

// GAS executes top-level function declarations for google.script.run / Web App triggers.
// Keep ONLY doGet + the 7 StorageApi functions at top level; all internals stay inside __ptGasStorage.
const gasGlobalsFooter = `
function doGet(e) {
  return __ptGasStorage.doGet(e);
}
function whoami() {
  return __ptGasStorage.whoami();
}
function submit(submission) {
  return __ptGasStorage.submit(submission);
}
function listGhosts(levelId, limit) {
  return __ptGasStorage.listGhosts(levelId, limit);
}
function leaderboard(classId) {
  return __ptGasStorage.leaderboard(classId);
}
function listClassAIs(classId, levelId) {
  return __ptGasStorage.listClassAIs(classId, levelId);
}
function submitBatchResults(rows) {
  return __ptGasStorage.submitBatchResults(rows);
}
function exportGradesCsv(classId) {
  return __ptGasStorage.exportGradesCsv(classId);
}
`.trimStart();

const workbenchPlaceholderHtml = `<!DOCTYPE html>
<html lang="zh-Hant">
  <head>
    <meta charset="utf-8" />
    <title>戰棋程式課 — 工作台佔位頁</title>
    <style>
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans TC", sans-serif;
        max-width: 640px;
        margin: 48px auto;
        padding: 16px;
        line-height: 1.7;
        color: #0f172a;
        background: #f8fafc;
      }
      .card {
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 10px;
        padding: 24px;
      }
      h1 {
        margin: 0 0 12px;
        font-size: 20px;
      }
      code, pre {
        background: #f1f5f9;
        border-radius: 6px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      }
      code {
        padding: 2px 6px;
      }
      pre {
        padding: 12px;
        overflow-x: auto;
        font-size: 13px;
      }
      .badge {
        display: inline-block;
        padding: 2px 8px;
        border-radius: 999px;
        background: #fef3c7;
        color: #92400e;
        font-size: 12px;
        font-weight: 600;
        margin-bottom: 8px;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">佔位頁（Placeholder）</div>
      <h1>戰棋程式課工作台尚未建置</h1>
      <p>目前部署的 <code>Workbench.html</code> 為佔位頁面，因為打包儲存層時尚未找到前端建置產物 <code>apps/workbench/dist/index.html</code>。</p>
      <p>請在專案根目錄依序執行以下指令，再重新推播至 GAS：</p>
      <pre>npm run build -w @pt/workbench
npm run build -w @pt/gas-storage
cd gas/storage &amp;&amp; clasp push</pre>
      <p id="whoami-status">正在檢查後端連線狀態…</p>
    </div>
    <script>
      (function () {
        var el = document.getElementById('whoami-status');
        if (typeof google === 'undefined' || !google.script || !google.script.run) {
          el.textContent = '目前非 GAS Web App 環境（本機預覽模式）。';
          return;
        }
        google.script.run
          .withSuccessHandler(function (me) {
            el.textContent =
              '後端連線正常！目前身分：' +
              me.alias +
              '（班級：' +
              me.classId +
              '，角色：' +
              me.role +
              '）';
          })
          .withFailureHandler(function (err) {
            el.textContent = '後端連線檢查失敗：' + (err && err.message ? err.message : String(err));
          })
          .whoami();
      })();
    </script>
  </body>
</html>
`;

const result = await build({
  entryPoints: [resolve(here, 'src/gas-entry.ts')],
  outfile: resolve(outDir, 'Code.gs'),
  bundle: true,
  format: 'iife',
  globalName: '__ptGasStorage',
  platform: 'neutral',
  target: 'es2020',
  mainFields: ['module', 'main'],
  metafile: true,
  footer: { js: `\n${gasGlobalsFooter}` },
});

if (metafilePath) {
  writeFileSync(resolve(metafilePath), JSON.stringify(result.metafile, null, 2), 'utf8');
}

const targetWorkbenchHtml = resolve(outDir, 'Workbench.html');
if (existsSync(workbenchDistHtml)) {
  copyFileSync(workbenchDistHtml, targetWorkbenchHtml);
} else {
  console.warn(
    `[gas-storage] 警告：找不到 ${workbenchDistHtml}，已改為產生中文佔位頁 ${targetWorkbenchHtml}。請先執行 npm run build -w @pt/workbench 後再重新打包。`,
  );
  writeFileSync(targetWorkbenchHtml, workbenchPlaceholderHtml, 'utf8');
}

const loadTestSrc = resolve(here, 'loadtest/LoadTest.html');
if (existsSync(loadTestSrc)) {
  copyFileSync(loadTestSrc, resolve(outDir, 'LoadTest.html'));
}

copyFileSync(resolve(here, 'appsscript.json'), resolve(outDir, 'appsscript.json'));
console.log(
  'Built dist/gas/Code.gs, dist/gas/Workbench.html, dist/gas/LoadTest.html, and dist/gas/appsscript.json',
);
