import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const levelsDir = resolve(readFlag('--levels-dir') ?? resolve(here, '../../content/levels'));
const metafilePath = readFlag('--metafile');

const LEVEL_ID_PATTERN = /^(js|gas)-s[12]-u\d{2}$/;

/** 從 content/levels/*.json（不含 index.json）讀出標準解：levelId → solution */
function collectSolutions(dir) {
  const solutions = {};
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.json') && name !== 'index.json')
    .sort();
  for (const name of files) {
    const level = JSON.parse(readFileSync(resolve(dir, name), 'utf8'));
    if (typeof level.id !== 'string' || !LEVEL_ID_PATTERN.test(level.id)) {
      throw new Error(`[gas-storage] ${name}：id 格式錯誤`);
    }
    if (typeof level.solution !== 'string' || level.solution.trim() === '') {
      throw new Error(`[gas-storage] ${name}：缺少 solution（標準解）`);
    }
    // 常數型關卡（例如 U1）的標準解可含 {{key}} 佔位符：嵌入老師示範版（v0）的值，後端只存一份標準解
    solutions[level.id] = level.solution.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (whole, key) =>
      level.params && Object.hasOwn(level.params, key) ? String(level.params[key]) : whole,
    );
    if (/\{\{/.test(solutions[level.id])) {
      throw new Error(`[gas-storage] ${name}：標準解裡有未定義的佔位符，請在 level.params 補上`);
    }
  }
  if (Object.keys(solutions).length === 0) {
    throw new Error(`[gas-storage] 在 ${dir} 找不到任何關卡 JSON，無法嵌入標準解`);
  }
  return solutions;
}

const solutions = collectSolutions(levelsDir);

// 打包前先清空輸出資料夾：避免 v1 的 Workbench.html、LoadTest.html 等舊檔殘留，被 clasp push 一起推上去。
// （collectSolutions 已先成功，標準解缺失時不會清掉既有產物。）
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// GAS 只會把頂層函式當成可呼叫的進入點。這裡刻意只留 doGet 與 doPost（Web App 觸發器），
// 其餘全部藏在 __ptGasStorage 內；不提供任何 google.script.run 可呼叫的函式。
const gasGlobalsFooter = `
function doGet(e) {
  return __ptGasStorage.doGet(e);
}
function doPost(e) {
  return __ptGasStorage.doPost(e);
}
`.trimStart();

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
  define: { __PT_SOLUTIONS__: JSON.stringify(solutions) },
  footer: { js: `\n${gasGlobalsFooter}` },
});

if (metafilePath) {
  writeFileSync(resolve(metafilePath), JSON.stringify(result.metafile, null, 2), 'utf8');
}

copyFileSync(resolve(here, 'appsscript.json'), resolve(outDir, 'appsscript.json'));
console.log(
  `Built dist/gas/Code.gs（嵌入 ${Object.keys(solutions).length} 關標準解）and dist/gas/appsscript.json`,
);
