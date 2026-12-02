import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, 'dist/gas');
mkdirSync(outDir, { recursive: true });

// GAS executes top-level function declarations for google.script.run / Web App triggers.
const gasGlobalsFooter = `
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

await build({
  entryPoints: [resolve(here, 'src/gas-entry.ts')],
  outfile: resolve(outDir, 'Code.gs'),
  bundle: true,
  format: 'iife',
  globalName: '__ptGasStorage',
  platform: 'neutral',
  target: 'es2020',
  mainFields: ['module', 'main'],
  footer: { js: `\n${gasGlobalsFooter}` },
});

copyFileSync(resolve(here, 'appsscript.json'), resolve(outDir, 'appsscript.json'));
console.log('Built dist/gas/Code.gs and dist/gas/appsscript.json');
