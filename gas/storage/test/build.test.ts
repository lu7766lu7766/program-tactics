import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, '..');
const buildScript = resolve(pkgRoot, 'build.mjs');

const EXPECTED_TOP_LEVEL_GAS_FUNCTIONS = [
  'doGet',
  'exportGradesCsv',
  'leaderboard',
  'listClassAIs',
  'listGhosts',
  'submit',
  'submitBatchResults',
  'whoami',
].sort();

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function runBuildScript(args: string[]) {
  return spawnSync(process.execPath, [buildScript, ...args], {
    cwd: pkgRoot,
    encoding: 'utf8',
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('gas/storage build.mjs 打包與頂層函式驗證', () => {
  it('缺少 apps/workbench/dist/index.html 時仍成功打包、印出警告並產生中文佔位頁', () => {
    const workDir = makeTempDir('pt-gas-build-missing-');
    const outDir = join(workDir, 'out');
    const missingWorkbench = join(workDir, 'nonexistent-index.html');
    const metafilePath = join(workDir, 'metafile.json');

    const res = runBuildScript([
      '--out-dir',
      outDir,
      '--workbench-html',
      missingWorkbench,
      '--metafile',
      metafilePath,
    ]);

    expect(res.status).toBe(0);
    expect(res.stderr).toContain('警告');
    expect(res.stdout).toContain('Built');

    expect(existsSync(join(outDir, 'Code.gs'))).toBe(true);
    expect(existsSync(join(outDir, 'appsscript.json'))).toBe(true);
    expect(existsSync(join(outDir, 'Workbench.html'))).toBe(true);
    expect(existsSync(join(outDir, 'LoadTest.html'))).toBe(true);

    const workbenchHtml = readFileSync(join(outDir, 'Workbench.html'), 'utf8');
    expect(workbenchHtml).toContain('佔位頁');
    expect(workbenchHtml).toContain('戰棋程式課');
  });

  it('存在 workbench dist HTML 時複製為 Workbench.html 且無警告', () => {
    const workDir = makeTempDir('pt-gas-build-present-');
    const outDir = join(workDir, 'out');
    const fakeWorkbench = join(workDir, 'index.html');
    const customHtml = '<!DOCTYPE html><html><body><h1>Workbench Build</h1></body></html>';
    writeFileSync(fakeWorkbench, customHtml, 'utf8');

    const res = runBuildScript(['--out-dir', outDir, '--workbench-html', fakeWorkbench]);

    expect(res.status).toBe(0);
    expect(res.stderr).toBe('');
    expect(readFileSync(join(outDir, 'Workbench.html'), 'utf8')).toBe(customHtml);
    expect(existsSync(join(outDir, 'Code.gs'))).toBe(true);
    expect(existsSync(join(outDir, 'LoadTest.html'))).toBe(true);
    expect(existsSync(join(outDir, 'appsscript.json'))).toBe(true);
  });

  it('Code.gs 頂層可呼叫函式嚴格等於 7 個 API + doGet', () => {
    const workDir = makeTempDir('pt-gas-ast-');
    const outDir = join(workDir, 'out');

    const res = runBuildScript([
      '--out-dir',
      outDir,
      '--workbench-html',
      join(workDir, 'missing.html'),
    ]);
    expect(res.status).toBe(0);

    const codeGs = readFileSync(join(outDir, 'Code.gs'), 'utf8');
    const sf = ts.createSourceFile('Code.gs', codeGs, ts.ScriptTarget.ES2020, true, ts.ScriptKind.JS);

    const topLevelFunctions: string[] = [];
    for (const stmt of sf.statements) {
      if (ts.isFunctionDeclaration(stmt) && stmt.name) {
        topLevelFunctions.push(stmt.name.text);
      } else if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && decl.name.text !== '__ptGasStorage') {
            if (
              decl.initializer &&
              (ts.isFunctionExpression(decl.initializer) || ts.isArrowFunction(decl.initializer))
            ) {
              topLevelFunctions.push(decl.name.text);
            }
          }
        }
      }
    }

    expect(topLevelFunctions.sort()).toEqual(EXPECTED_TOP_LEVEL_GAS_FUNCTIONS);

    // Also evaluate Code.gs in a clean VM global scope to verify exposed runtime functions.
    const gasGlobal: Record<string, unknown> = {};
    runInNewContext(codeGs, gasGlobal);

    const runtimeCallableFunctions = Object.keys(gasGlobal)
      .filter((key) => typeof gasGlobal[key] === 'function' && !key.endsWith('_'))
      .sort();
    expect(runtimeCallableFunctions).toEqual(EXPECTED_TOP_LEVEL_GAS_FUNCTIONS);

    const bundleExports = Object.keys(
      (gasGlobal.__ptGasStorage as Record<string, unknown>) ?? {},
    ).sort();
    expect(bundleExports).toEqual(EXPECTED_TOP_LEVEL_GAS_FUNCTIONS);
  });
});
