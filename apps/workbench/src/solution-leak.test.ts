import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isLevelFileName, isLevelModuleId, readRawLevels, stripLevelJson, stripLevelSecrets } from '../build/strip-levels';
import { MIN_LEAK_LINE_LENGTH, findLeaks, leakCandidateLines } from './solution-leak';
import { getLevel, listLevelEntries, toPublicLevel } from './level-source';
import { indexedLevels, leakLevels, rawLevel, rawLevels } from './test-support/raw-levels';

describe('leakCandidateLines：長度 ≥ 15 的非空行（去前後空白、去重）', () => {
  it('短行、空行被略過', () => {
    const lines = leakCandidateLines('function f(a) {\n  return a;\n}\n\n    const longEnoughLine = 1;\n');
    expect(lines).toEqual(['function f(a) {', 'const longEnoughLine = 1;']);
    expect(MIN_LEAK_LINE_LENGTH).toBe(15);
  });
});

describe('findLeaks：能偵測各種形式的洩漏（正向對照組，確保掃描不是空轉）', () => {
  const lv = {
    id: 'L1',
    solution: 'function add(a, b) {\n  const total = a + b;\n  return total;\n}\n',
    teacherNotes: ['示範時先不要講加法的細節，留到有人卡住'],
    starterCode: 'function add(a, b) {\n  // 寫在這裡\n}\n',
  };

  it('獨有的程式行：原樣、JSON 跳脫、壓縮後單引號字串都抓得到；乾淨的產物沒有', () => {
    expect(findLeaks('xx const total = a + b; yy', [lv]).map((l) => l.kind)).toContain('line');
    expect(findLeaks(JSON.stringify({ solution: lv.solution }), [lv]).length).toBeGreaterThan(0);
    expect(findLeaks("var s='const total = a + b;'", [lv])).not.toEqual([]);
    expect(findLeaks('const unrelated = 1; function other() {}', [lv])).toEqual([]);
  });

  it('和公開欄位（起始程式）重複的行不算洩漏，但整份標準解連續出現就是洩漏', () => {
    // 'function add(a, b) {' 也在 starterCode 裡 → 只出現這一行不算
    expect(findLeaks('var s = "function add(a, b) {";', [lv])).toEqual([]);
    // 整份標準解（跳脫過、含換行）出現 → solution
    const bundled = `var x=${JSON.stringify(lv.solution)};`;
    expect(findLeaks(bundled, [lv]).map((l) => l.kind)).toContain('solution');
    // 壓縮器把空白去掉、換成別種引號也抓得到
    const squashed = 'var x=`function add(a,b){const total=a+b;return total;}`';
    expect(findLeaks(squashed, [lv]).map((l) => l.kind)).toContain('solution');
  });

  it('每一行都和公開欄位重複的標準解，靠整段比對抓得到', () => {
    const same = { id: 'L2', solution: 'function f() {\n  return 4;\n}\n', teacherNotes: [], starterCode: 'function f() {\n  return 4;\n}\n' };
    expect(findLeaks('x', [same])).toEqual([]);
    // 公開欄位裡的整份 starterCode 出現在產物是正常的？不——它和標準解整段相同，一定要被當成洩漏
    expect(findLeaks(JSON.stringify(same.solution), [same]).map((l) => l.kind)).toContain('solution');
  });

  it('老師講義也會被抓到', () => {
    expect(findLeaks(`["${lv.teacherNotes[0]}"]`, [lv]).map((l) => l.kind)).toContain('note');
  });

  it('含引號的程式行（JSON 會跳脫成 \\"）也抓得到', () => {
    const q = { id: 'Q', solution: "const label = \"勝利\" + 'x' + `y`;\n", teacherNotes: [] };
    expect(findLeaks(JSON.stringify(q.solution), [q]).length).toBeGreaterThan(0);
  });
});

describe('PublicLevel：前端關卡資料沒有標準解與老師講義', () => {
  it('index 裡的每一關都有完整原始資料（含 solution、teacherNotes），所以下面的檢查是有意義的', () => {
    expect(rawLevels.length).toBe(indexedLevels.length);
    expect(rawLevels.length).toBeGreaterThan(0);
    for (const lv of rawLevels) {
      expect(lv.solution.length).toBeGreaterThan(20);
      expect(lv.teacherNotes.length).toBeGreaterThan(0);
    }
  });

  it('level-source 的每一關都沒有 solution、teacherNotes（執行時剝除）', () => {
    for (const e of listLevelEntries({ all: true })) {
      const lv = getLevel(e.id) as unknown as Record<string, unknown>;
      expect(lv).toBeDefined();
      expect('solution' in lv).toBe(false);
      expect('teacherNotes' in lv).toBe(false);
      expect(findLeaks(JSON.stringify(lv), leakLevels)).toEqual([]);
    }
  });

  it('toPublicLevel：其他欄位完整保留，且不會改動來源物件', () => {
    const raw = rawLevel('js-s1-u01');
    const pub = toPublicLevel(raw) as unknown as Record<string, unknown>;
    expect(pub.id).toBe(raw.id);
    expect(pub.starterCode).toBe(raw.starterCode);
    expect(pub.task).toEqual(raw.task);
    expect('solution' in pub).toBe(false);
    expect(raw.solution).toBeTruthy();
  });
});

describe('建置外掛 stripLevelJson（打包時剝除）', () => {
  it('刪掉 solution 與 teacherNotes，其他保留', () => {
    const raw = rawLevel('js-s1-u02');
    const out = JSON.parse(stripLevelJson(JSON.stringify(raw))) as Record<string, unknown>;
    expect('solution' in out).toBe(false);
    expect('teacherNotes' in out).toBe(false);
    expect(out.id).toBe(raw.id);
    expect(out.hints).toEqual(raw.hints);
  });

  it('readRawLevels 讀得到每一關的完整資料（給洩漏檢查用）', () => {
    expect([...new Set(readRawLevels().map((l) => l.id))].sort()).toEqual(indexedLevels.map((l) => l.id).sort());
  });

  it('readRawLevels：常數型關卡（標準解含 {{key}}）另外列出展開後的標準解，洩漏檢查才抓得到具體數字', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pt-levels-'));
    try {
      const lv = { id: 'js-s1-u01', solution: 'function f() {\n  return {{atk}};\n}\n', teacherNotes: [], params: { atk: 4 }, task: { variants: [{ params: { atk: 6 } }] } };
      writeFileSync(join(dir, 'js-s1-u01.json'), JSON.stringify(lv), 'utf8');
      const sols = readRawLevels(dir).map((l) => l.solution);
      expect(sols).toContain(lv.solution);
      expect(sols).toContain('function f() {\n  return 4;\n}\n');
      expect(sols).toContain('function f() {\n  return 6;\n}\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('建置外掛：比對 content/levels/ 底下所有關卡檔（index.json 除外）', () => {
  it('isLevelFileName／isLevelModuleId：js-*、gas-* 都算，index.json 與其他資料夾不算', () => {
    expect(isLevelFileName('js-s1-u01.json')).toBe(true);
    expect(isLevelFileName('gas-s1-u01.json')).toBe(true);
    expect(isLevelFileName('index.json')).toBe(false);
    expect(isLevelFileName('notes.txt')).toBe(false);
    expect(isLevelModuleId('/repo/content/levels/gas-s2-u03.json')).toBe(true);
    expect(isLevelModuleId('C:\\repo\\content\\levels\\js-s1-u01.json')).toBe(true);
    expect(isLevelModuleId('/repo/content/levels/index.json')).toBe(false);
    expect(isLevelModuleId('/repo/content/other/gas-s1-u01.json')).toBe(false);
  });

  it('transform 會剝除 gas-* 關卡的 solution／teacherNotes，index.json 與 ?raw 匯入不動', () => {
    const plugin = stripLevelSecrets();
    const transform = plugin.transform as unknown as (code: string, id: string) => { code: string } | null;
    const gas = JSON.stringify({ id: 'gas-s1-u01', solution: 'SECRET', teacherNotes: ['n'], title: 't' });
    const out = transform(gas, '/repo/content/levels/gas-s1-u01.json');
    expect(out).not.toBeNull();
    expect(out?.code).not.toContain('SECRET');
    expect(JSON.parse(out?.code ?? '{}')).toEqual({ id: 'gas-s1-u01', title: 't' });
    expect(transform(gas, '/repo/content/levels/index.json')).toBeNull();
    expect(transform(gas, '/repo/content/levels/gas-s1-u01.json?raw')).toBeNull();
  });

  it('readRawLevels 讀得到 gas-* 關卡（洩漏檢查才會涵蓋），且跳過 index.json', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pt-levels-'));
    try {
      writeFileSync(join(dir, 'js-s1-u01.json'), JSON.stringify({ id: 'js-s1-u01', solution: 'a', teacherNotes: [] }), 'utf8');
      writeFileSync(join(dir, 'gas-s1-u01.json'), JSON.stringify({ id: 'gas-s1-u01', solution: 'b' }), 'utf8');
      writeFileSync(join(dir, 'index.json'), JSON.stringify({ id: 'index', solution: 'zzz' }), 'utf8');
      expect(readRawLevels(dir).map((l) => l.id)).toEqual(['gas-s1-u01', 'js-s1-u01']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
