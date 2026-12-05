/**
 * 用「真引擎」產生錯誤原文再丟給轉譯器：
 *  - 語法錯誤來自 acorn（原文是 `SyntaxError: Unexpected token`，沒有指出符號，要靠行／欄回原始碼找）；
 *  - 執行期錯誤是 V8 的原文；
 *  - 步數超限、超時、敵方程式錯誤則靠契約的 ENGINE_ERROR_PREFIX 判斷。
 * 這樣引擎的原文格式改了，這裡會先壞。
 */
import { ENGINE_ERROR_PREFIX } from '@pt/contracts';
import { buildTimeoutTrace, checkSync, runBattleSync, runTestsSync } from '@pt/engine';
import { describe, expect, it } from 'vitest';
import { getLevel } from '../level-source';
import { solutionOf } from '../test-support/raw-levels';
import { tokenAtPosition, translateError, type TranslatedError } from './translate';

const level = getLevel('js-s1-u04')!;

const fn = (body: string): string => `function canAttack(me, enemy) {\n${body}\n}`;

/** 語法錯誤：先用 check（編輯器即時提示走的路），再確認 runTests 給的是同一份 */
function syntax(code: string): TranslatedError {
  const c = checkSync(code);
  if (c.ok) throw new Error('預期是語法錯誤');
  const r = runTestsSync({ level, code, usedSkeleton: false }).results[0]?.error;
  expect(r, '測資也要回同樣的語法錯誤').toEqual({ raw: c.raw, line: c.line, column: c.column });
  return translateError(c.raw, c.line, { code, column: c.column });
}

/** 執行期錯誤：用 runTests 的第一題 */
function runtime(code: string): { raw: string; t: TranslatedError } {
  expect(checkSync(code).ok, '語法要是對的').toBe(true);
  const e = runTestsSync({ level, code, usedSkeleton: false }).results[0]?.error;
  if (!e) throw new Error('預期是執行期錯誤');
  return { raw: e.raw, t: translateError(e.raw, e.line, { mode: 'task', code, column: e.column }) };
}

describe('真引擎的語法錯誤（acorn）', () => {
  it('原文格式：沒有符號、沒有 (行:欄)，位置另外給', () => {
    const c = checkSync(fn('  return 1 +* 2;'));
    expect(c).toEqual({ ok: false, line: 2, column: 13, raw: 'SyntaxError: Unexpected token' });
  });

  it('全形括號：Unexpected character → 指出全形字元與半形寫法', () => {
    const t = syntax(fn('  return distance（me, enemy) <= me.range;'));
    expect(t.kind).toBe('full-width');
    expect(t.line).toBe(2);
    expect(t.text).toContain('（');
    expect(t.text).toContain('半形');
  });

  it('少右括號 →「括號少了右半邊」，行號對', () => {
    const t = syntax(fn('  return distance(me, enemy <= me.range;'));
    expect(t.kind).toBe('missing-paren');
    expect(t.text).toContain('第 2 行');
  });

  it('if 條件少右括號（符號是 {）→ 同樣是缺括號', () => {
    const t = syntax(fn('  if (distance(me, enemy) <= me.range {\n    return true;\n  }'));
    expect(t.kind).toBe('missing-paren');
    expect(t.line).toBe(2);
  });

  it('少右大括號：在檔尾才發現 →「程式在中途就結束了」', () => {
    const t = syntax('function canAttack(me, enemy) {\n  return true;\n');
    expect(t.kind).toBe('unexpected-end');
    expect(t.text).toContain('}');
  });

  it('多一個 } → 指出就是這個符號', () => {
    const t = syntax(fn('  if (true) {\n    return true;\n  }}'));
    expect(t.kind).toBe('unexpected-token');
    expect(t.text).toContain('「}」');
    expect(t.line).toBe(5); // 第 4 行的 }} 剛好收掉 if 與函式，第 5 行那個才是多的
  });

  it('兩個名稱連在一起（let a b;）→ 指出多出來的名稱', () => {
    const t = syntax(fn('  let a b;'));
    expect(t.kind).toBe('unexpected-token');
    expect(t.text).toContain('「b」');
  });

  it('else 單獨出現 → 提醒 else 要接在 if 後面', () => {
    const t = syntax(fn('  else { return 1; }'));
    expect(t.kind).toBe('unexpected-token');
    expect(t.text).toContain('else');
    expect(t.text).toContain('if');
  });

  it('字串沒有結尾 → 引號要成對', () => {
    const c = checkSync(fn('  let s = "abc;'));
    expect(c).toMatchObject({ ok: false, raw: 'SyntaxError: Unterminated string constant' });
    if (c.ok) return;
    const t = translateError(c.raw, c.line, { code: fn('  let s = "abc;'), column: c.column });
    expect(t.kind).toBe('unexpected-token');
    expect(t.text).toContain('引號');
  });

  it('重複宣告（acorn 在語法階段就丟）', () => {
    const t = syntax(fn('  let a = 1;\n  let a = 2;\n  return true;'));
    expect(t.kind).toBe('redeclared');
    expect(t.text).toContain('「a」');
  });

  it('class 等不支援的語法 → 說明這門課還不能用', () => {
    const t = syntax('class A {}\nfunction canAttack(me, enemy) { return true; }');
    expect(t.kind).toBe('unsupported-syntax');
    expect(t.text).toContain('class');
    expect(t.text).toContain('第 1 行');
  });

  it('acorn 原文尾端帶 (行:欄) 也能處理（舊版或其他來源）', () => {
    const code = fn('  return 1 +* 2;');
    const t = translateError('SyntaxError: Unexpected token (2:13)', 2, { code, column: 13 });
    expect(t.kind).toBe('unexpected-token');
    expect(t.text).toContain('「*」');
  });

  it('沒有程式碼可以對照時，仍給出中文說明', () => {
    const t = translateError('SyntaxError: Unexpected token', 3);
    expect(t.kind).toBe('unexpected-token');
    expect(/[一-鿿]/.test(t.text)).toBe(true);
    expect(t.text).toContain('第 3 行');
  });
});

describe('真引擎的執行期錯誤（V8 原文）', () => {
  it('ReferenceError：名稱拼錯 → 建議正確名稱', () => {
    const { raw, t } = runtime(fn('  return distnce(me, enemy) <= me.range;'));
    expect(raw).toBe('ReferenceError: distnce is not defined');
    expect(t.kind).toBe('not-defined');
    expect(t.text).toContain('distance');
    expect(t.text).toContain('第 2 行');
  });

  it('TypeError：讀 undefined 的屬性', () => {
    const { raw, t } = runtime(fn('  return enemy.pos.x <= 1;'));
    expect(raw).toBe("TypeError: Cannot read properties of undefined (reading 'x')");
    expect(t.kind).toBe('read-undefined');
    expect(t.text).toContain('.x');
  });

  it('TypeError：讀 null 的屬性', () => {
    const { raw, t } = runtime(fn('  const o = null;\n  return o.x;'));
    expect(raw).toBe("TypeError: Cannot read properties of null (reading 'x')");
    expect(t.kind).toBe('read-undefined');
    expect(t.text).toContain('null');
  });

  it('TypeError：把數字當函式', () => {
    const { raw, t } = runtime(fn('  return me.range();'));
    expect(raw).toBe('TypeError: me.range is not a function');
    expect(t.kind).toBe('not-a-function');
  });

  it('TypeError：改 const', () => {
    const { raw, t } = runtime(fn('  const a = 1;\n  a = 2;\n  return true;'));
    expect(raw).toBe('TypeError: Assignment to constant variable.');
    expect(t.kind).toBe('const-assign');
  });

  it('ReferenceError：宣告前就用（TDZ）', () => {
    const { raw, t } = runtime(fn('  const b = a + 1;\n  let a = 1;\n  return true;'));
    expect(raw).toBe("ReferenceError: Cannot access 'a' before initialization");
    expect(t.kind).toBe('tdz');
  });

  it('RangeError：遞迴爆掉', () => {
    const { raw, t } = runtime(fn('  return canAttack(me, enemy);'));
    expect(raw).toBe('RangeError: Maximum call stack size exceeded');
    expect(t.kind).toBe('stack-overflow');
  });
});

describe('真引擎的 JSON.parse 錯誤', () => {
  const JSON_FIX = 'JSON 字串格式不正確，請檢查引號與逗號';

  it("runTests：JSON.parse('{bad') → 中文 JSON 提示（不是程式語法錯誤），行號對", () => {
    const { raw, t } = runtime(fn("  JSON.parse('{bad');\n  return true;"));
    expect(raw.startsWith('SyntaxError:')).toBe(true);
    expect(raw).toContain('JSON');
    expect(t.kind).toBe('json-parse');
    expect(t.text).toContain(JSON_FIX);
    expect(t.text).toContain('try/catch');
    expect(t.text).toContain('第 2 行');
  });

  it("runBattle：onTurn 裡 JSON.parse('{bad') → trace 的 error 步驟同樣轉成 JSON 提示", () => {
    const code = `${fn('  return true;')}\nfunction onTurn() {\n  JSON.parse('{bad');\n}`;
    const trace = runBattleSync({ level, difficulty: 'normal', code, actionPointsPerTurn: 2, seed: 1 });
    const err = trace.steps.find((s) => s.kind === 'error');
    if (err?.kind !== 'error') throw new Error('預期有 error 步驟');
    const t = translateError(err.raw, err.line, { code: trace.code, column: err.column });
    expect(t.kind).toBe('json-parse');
    expect(t.text).toContain(JSON_FIX);
    expect(t.text).toContain('第 5 行');
  });
});

describe('ENGINE_ERROR_PREFIX：步數超限、超時、敵方錯誤', () => {
  it('StepLimitError（真引擎的 while(true)）→ 太多步，附行號', () => {
    const { raw, t } = runtime(fn('  while (true) {}'));
    expect(raw.startsWith(ENGINE_ERROR_PREFIX.stepLimit)).toBe(true);
    expect(t.kind).toBe('step-limit');
    expect(t.text).toContain('程式跑了太多步，可能有停不下來的迴圈');
    expect(t.text).toContain('第 2 行');
  });

  it('對戰裡的 StepLimitError 也一樣（trace 的 error 步驟）', () => {
    const code = `${fn('  return true;')}\nfunction onTurn() {\n  while (true) {}\n}`;
    const trace = runBattleSync({ level, difficulty: 'normal', code, actionPointsPerTurn: 2, seed: 1 });
    const err = trace.steps.find((s) => s.kind === 'error');
    if (err?.kind !== 'error') throw new Error('預期有 error 步驟');
    const t = translateError(err.raw, err.line, { code: trace.code, column: err.column });
    expect(t.kind).toBe('step-limit');
    expect(t.text).toContain('程式跑了太多步，可能有停不下來的迴圈');
    expect(t.text).toContain(`第 ${err.line} 行`);
  });

  it('TimeoutError（牆鐘超時）→「程式執行太久被停下來了」，沒有行號', () => {
    const trace = buildTimeoutTrace({ level, difficulty: 'normal', code: solutionOf(level), actionPointsPerTurn: 4, seed: 1 }, 2000);
    const err = trace.steps[0];
    if (err?.kind !== 'error') throw new Error('預期有 error 步驟');
    expect(err.raw.startsWith(ENGINE_ERROR_PREFIX.timeout)).toBe(true);
    const t = translateError(err.raw, err.line, { code: trace.code, column: err.column });
    expect(t.kind).toBe('timeout');
    expect(t.text).toContain('程式執行太久被停下來了');
    expect(t.text.startsWith('第')).toBe(false);
  });

  it('敵方程式執行錯誤 →「對手的程式出錯了，這不是你的問題」，不帶行號、不洩漏原文', () => {
    const trace = runBattleSync({
      level,
      difficulty: 'normal',
      code: solutionOf(level),
      actionPointsPerTurn: 4,
      seed: 1,
      opponentCode: 'function onTurn() { undefinedFn(); }',
    });
    const err = trace.steps.find((s) => s.kind === 'error');
    if (err?.kind !== 'error') throw new Error('預期有敵方 error 步驟');
    expect(err.raw.startsWith(ENGINE_ERROR_PREFIX.enemy)).toBe(true);
    expect(err.raw).toMatch(/^\[enemy [^\]]+\] ReferenceError/);
    const t = translateError(err.raw, err.line, { code: trace.code, column: err.column });
    expect(t.kind).toBe('enemy-error');
    expect(t.text).toBe('對手的程式出錯了，這不是你的問題。');
    expect(t.line).toBeNull();
  });

  it('敵方程式編譯錯誤（[enemy] 開頭）同樣不算學生的錯', () => {
    const trace = runBattleSync({ level, difficulty: 'normal', code: solutionOf(level), actionPointsPerTurn: 4, seed: 1, opponentCode: 'function onTurn( {' });
    const err = trace.steps.find((s) => s.kind === 'error');
    if (err?.kind !== 'error') throw new Error('預期有敵方 error 步驟');
    expect(err.raw.startsWith('[enemy]')).toBe(true);
    expect(translateError(err.raw, 7, { code: trace.code }).text).toContain('這不是你的問題');
  });

  it('前綴優先於其他規則：就算敵方原文裡有 is not defined 也不拿來糾正學生', () => {
    const t = translateError('[enemy slime-01] ReferenceError: foo is not defined', 3, { code: 'let foo' });
    expect(t.kind).toBe('enemy-error');
  });

  it('舊式的步數超限原文（FakeEngine）仍然轉成同一句話', () => {
    expect(translateError('Execution step limit exceeded (200000)', 4).text).toContain('程式跑了太多步，可能有停不下來的迴圈');
  });
});

describe('tokenAtPosition', () => {
  it('依行／欄（1-based）取出符號；在檔尾回 atEnd', () => {
    const code = 'ab = 1;\nlet a b;';
    expect(tokenAtPosition(code, 2, 7)).toEqual({ token: 'b', atEnd: false });
    expect(tokenAtPosition(code, 1, 4)).toEqual({ token: '=', atEnd: false });
    expect(tokenAtPosition('x;\n', 3, 1)?.atEnd).toBe(true);
    expect(tokenAtPosition(code, null, 1)).toBeNull();
  });
});
