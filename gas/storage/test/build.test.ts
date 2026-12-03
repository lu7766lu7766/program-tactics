import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { applyParams } from '@pt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_CLIENT_ID, TEST_SESSION_SECRET, fakeIdToken } from './fake-adapters';
import { createFakeGasRuntime, type FakeGasRuntime } from './fake-gas-runtime';

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, '..');
const levelsDir = resolve(pkgRoot, '../../content/levels');
const buildScript = resolve(pkgRoot, 'build.mjs');

const EXPECTED_TOP_LEVEL_GAS_FUNCTIONS = ['doGet', 'doPost'];

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function runBuildScript(args: string[]) {
  return spawnSync(process.execPath, [buildScript, ...args], { cwd: pkgRoot, encoding: 'utf8' });
}

interface LevelFile {
  id: string;
  solution: string;
  teacherNotes: string[];
  params?: Record<string, number | string>;
}

/** 讀關卡檔；標準解的 {{key}} 以 v0（老師示範版）的 params 替換，和 build.mjs 嵌入的內容一致 */
function readLevels(): LevelFile[] {
  return readdirSync(levelsDir)
    .filter((n) => n.endsWith('.json') && n !== 'index.json')
    .map((n) => JSON.parse(readFileSync(join(levelsDir, n), 'utf8')) as LevelFile)
    .map((lv) => ({ ...lv, solution: applyParams(lv.solution, lv.params ?? {}) }));
}

let outDir = '';
let codeGs = '';

beforeAll(() => {
  outDir = join(makeTempDir('pt-gas-build-'), 'out');
  const res = runBuildScript(['--out-dir', outDir]);
  if (res.status !== 0) throw new Error(`build 失敗：${res.stderr}`);
  codeGs = readFileSync(join(outDir, 'Code.gs'), 'utf8');
});

afterAll(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('build.mjs 清空輸出資料夾', () => {
  it('打包前先清掉 outDir 內的舊檔（v1 的 Workbench.html、LoadTest.html、子資料夾），產物只剩 Code.gs 與 appsscript.json', () => {
    const dir = join(makeTempDir('pt-gas-clean-'), 'out');
    mkdirSync(join(dir, 'old-sub'), { recursive: true });
    writeFileSync(join(dir, 'Workbench.html'), '<html>v1</html>', 'utf8');
    writeFileSync(join(dir, 'LoadTest.html'), '<html>v1</html>', 'utf8');
    writeFileSync(join(dir, 'old-sub', 'x.txt'), 'x', 'utf8');
    const res = runBuildScript(['--out-dir', dir]);
    expect(res.status, res.stderr).toBe(0);
    expect(existsSync(join(dir, 'Workbench.html'))).toBe(false);
    expect(existsSync(join(dir, 'LoadTest.html'))).toBe(false);
    expect(existsSync(join(dir, 'old-sub'))).toBe(false);
    expect(readdirSync(dir).sort()).toEqual(['Code.gs', 'appsscript.json']);
  });
});

describe('build.mjs 打包產物', () => {
  it('只產生 Code.gs 與 appsscript.json（沒有 Workbench／LoadTest／任何 HTML）', () => {
    expect(readdirSync(outDir).sort()).toEqual(['Code.gs', 'appsscript.json']);
  });

  it('appsscript.json：以我身分執行、任何人皆可存取，且只要求試算表與外部請求權限', () => {
    const manifest = JSON.parse(readFileSync(join(outDir, 'appsscript.json'), 'utf8')) as {
      runtimeVersion: string;
      webapp: { executeAs: string; access: string };
      oauthScopes: string[];
    };
    expect(manifest.runtimeVersion).toBe('V8');
    expect(manifest.webapp).toEqual({ executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' });
    expect(manifest.oauthScopes.sort()).toEqual([
      'https://www.googleapis.com/auth/script.external_request',
      'https://www.googleapis.com/auth/spreadsheets',
    ]);
  });

  it('Code.gs 可被 GAS 呼叫的頂層函式只有 doGet 與 doPost（AST、VM 全域、bundle 匯出三方交叉驗證）', () => {
    const sf = ts.createSourceFile('Code.gs', codeGs, ts.ScriptTarget.ES2020, true, ts.ScriptKind.JS);
    const topLevelFunctions: string[] = [];
    for (const stmt of sf.statements) {
      if (ts.isFunctionDeclaration(stmt) && stmt.name) {
        topLevelFunctions.push(stmt.name.text);
      } else if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (
            ts.isIdentifier(decl.name) &&
            decl.initializer &&
            (ts.isFunctionExpression(decl.initializer) || ts.isArrowFunction(decl.initializer))
          ) {
            topLevelFunctions.push(decl.name.text);
          }
        }
      }
    }
    expect(topLevelFunctions.sort()).toEqual(EXPECTED_TOP_LEVEL_GAS_FUNCTIONS);

    const gasGlobal: Record<string, unknown> = { ...createFakeGasRuntime().globals };
    runInNewContext(codeGs, gasGlobal);
    const callable = Object.keys(gasGlobal)
      .filter((key) => typeof gasGlobal[key] === 'function' && !key.endsWith('_'))
      .sort();
    expect(callable).toEqual(EXPECTED_TOP_LEVEL_GAS_FUNCTIONS);

    const bundleExports = Object.keys((gasGlobal.__ptGasStorage as Record<string, unknown>) ?? {}).sort();
    expect(bundleExports).toEqual(EXPECTED_TOP_LEVEL_GAS_FUNCTIONS);
  });

  it('Code.gs 不含 google.script.run／HtmlService 等舊架構痕跡，也不含教師講義', () => {
    expect(codeGs).not.toContain('google.script.run');
    expect(codeGs).not.toContain('HtmlService');
    expect(codeGs).not.toContain('Session.getActiveUser');
    expect(codeGs).not.toContain('getActiveSpreadsheet');
    for (const level of readLevels()) {
      for (const note of level.teacherNotes) {
        expect(codeGs).not.toContain(note);
      }
    }
  });

  it('關卡缺少標準解或 id 格式錯誤、找不到任何關卡時，打包失敗並指出原因', () => {
    const work = makeTempDir('pt-gas-levels-');
    const empty = join(work, 'empty');
    mkdirSync(empty);
    writeFileSync(join(empty, 'index.json'), '{}', 'utf8');
    let res = runBuildScript(['--out-dir', join(work, 'o1'), '--levels-dir', empty]);
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain('找不到任何關卡');

    const noSolution = join(work, 'nosol');
    mkdirSync(noSolution);
    writeFileSync(join(noSolution, 'js-s1-u01.json'), JSON.stringify({ id: 'js-s1-u01' }), 'utf8');
    res = runBuildScript(['--out-dir', join(work, 'o2'), '--levels-dir', noSolution]);
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain('solution');

    const badId = join(work, 'badid');
    mkdirSync(badId);
    writeFileSync(join(badId, 'x.json'), JSON.stringify({ id: '=evil', solution: 'x' }), 'utf8');
    res = runBuildScript(['--out-dir', join(work, 'o3'), '--levels-dir', badId]);
    expect(res.status).not.toBe(0);
    expect(existsSync(join(work, 'o3', 'Code.gs'))).toBe(false);
  });
});

/** 在 VM 內載入真正的 Code.gs，經由 doPost 走完整流程。 */
function bootBundle(): {
  rt: FakeGasRuntime;
  post: (body: unknown) => { ok: boolean; result?: any; error?: string; message?: string };
  doGet: () => { text: string; mimeType: string };
} {
  const rt = createFakeGasRuntime();
  rt.properties.set('GOOGLE_CLIENT_ID', TEST_CLIENT_ID);
  rt.properties.set('SESSION_SECRET', TEST_SESSION_SECRET);
  rt.properties.set('SPREADSHEET_ID', '<SPREADSHEET_ID>');
  const ctx: Record<string, any> = { ...rt.globals };
  runInNewContext(codeGs, ctx);
  return {
    rt,
    post(body) {
      const out = ctx.doPost({ postData: { contents: JSON.stringify(body) } }) as { text: string; mimeType: string };
      expect(out.mimeType).toBe('JSON');
      return JSON.parse(out.text);
    },
    doGet: () => ctx.doGet() as { text: string; mimeType: string },
  };
}

describe('Code.gs 端對端（假 GAS 全域物件 ＋ 真正的打包產物）', () => {
  const idToken = (email: string, name: string): string =>
    fakeIdToken({
      iss: 'https://accounts.google.com',
      aud: TEST_CLIENT_ID,
      email,
      email_verified: true,
      name,
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

  it('標準解對照表已嵌入：老師取得每一關、與 content/levels 的 solution 完全一致；學生未開放拿不到、開放後拿得到', () => {
    const levels = readLevels();
    expect(levels.length).toBeGreaterThan(0);
    const { rt, post } = bootBundle();
    rt.sheets.set('teachers', [['email', 'note'], ['teacher@example.com', '']]);

    const call = (session: string, method: string, ...args: unknown[]) =>
      post({ v: 2, method, args, session, clientVersion: 't' });

    const t = post({ v: 2, method: 'signIn', args: [idToken('teacher@example.com', '林老師')], clientVersion: 't' });
    expect(t.ok).toBe(true);
    expect(t.result.me.role).toBe('teacher');
    const tToken = t.result.sessionToken as string;
    const cls = call(tToken, 'createClass', '測試班').result;
    expect(cls.joinCode).toMatch(/^[A-Z2-9]{6}$/);

    for (const level of levels) {
      expect(call(tToken, 'getSolution', cls.classId, level.id).result).toEqual({
        released: true,
        code: level.solution,
      });
    }

    const s = post({ v: 2, method: 'signIn', args: [idToken('student@example.com', '王小明')], clientVersion: 't' });
    const sToken = s.result.sessionToken as string;
    expect(call(sToken, 'joinClass', cls.joinCode.toLowerCase()).result.ok).toBe(true);
    const first = levels[0]!;
    expect(call(sToken, 'getSolution', cls.classId, first.id).result).toEqual({ released: false });
    expect(call(tToken, 'setSolutionReleased', cls.classId, first.id, true).ok).toBe(true);
    expect(call(sToken, 'getSolution', cls.classId, first.id).result).toEqual({ released: true, code: first.solution });

    // 試算表是用 SPREADSHEET_ID 以 openById 開啟，且文字格式下的數字／布林值讀回來仍正確（容量、封存）
    expect(rt.openedSpreadsheetIds.every((id) => id === '<SPREADSHEET_ID>')).toBe(true);
    expect(call(tToken, 'setClassArchived', cls.classId, true).result.archived).toBe(true);
    expect(call(sToken, 'whoami').result.classes[0].archived).toBe(true);
    expect(call(sToken, 'submit', { submissionId: 'e2e-1', classId: cls.classId }).error).toBe('INVALID');
    expect(call(tToken, 'whoami').result.classes[0]).toMatchObject({ capacity: 60, memberCount: 1 });
    expect(call(tToken, 'signOut').ok).toBe(true);
    expect(call(tToken, 'whoami').error).toBe('AUTH_REQUIRED');
  });

  it('doGet 回中文說明（純文字）；缺少指令碼屬性時 signIn 回 INTERNAL 並附中文提示；無法開啟試算表同樣回 INTERNAL', () => {
    const { rt, post, doGet } = bootBundle();
    const page = doGet();
    expect(page.mimeType).toBe('TEXT');
    expect(page.text).toContain('API');
    expect(page.text).toMatch(/[一-鿿]/);

    rt.setSpreadsheetOpenFails(true);
    const failed = post({ v: 2, method: 'signIn', args: [idToken('a@example.com', 'A')], clientVersion: 't' });
    expect(failed).toMatchObject({ ok: false, error: 'INTERNAL' });
    expect(failed.message).toContain('SPREADSHEET_ID');
    expect(JSON.stringify(failed)).not.toContain('Unexpected error');
    rt.setSpreadsheetOpenFails(false);

    rt.properties.delete('GOOGLE_CLIENT_ID');
    const fetchesBefore = rt.fetchUrls.length;
    const missing = post({ v: 2, method: 'signIn', args: [idToken('a@example.com', 'A')], clientVersion: 't' });
    expect(missing).toMatchObject({ ok: false, error: 'INTERNAL' });
    expect(missing.message).toContain('GOOGLE_CLIENT_ID');
    expect(rt.fetchUrls).toHaveLength(fetchesBefore); // 設定不齊時不外連
  });

  it('Session 的 HMAC 在真實 GAS 位元組格式（有號）下仍可驗證，竄改後失敗', () => {
    const { post } = bootBundle();
    const t = post({ v: 2, method: 'signIn', args: [idToken('a@example.com', 'A')], clientVersion: 't' });
    const token = t.result.sessionToken as string;
    expect(post({ v: 2, method: 'whoami', args: [], session: token, clientVersion: 't' }).ok).toBe(true);
    const bad = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
    expect(post({ v: 2, method: 'whoami', args: [], session: bad, clientVersion: 't' }).error).toBe('AUTH_REQUIRED');
  });
});
