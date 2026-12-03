import { describe, expect, it } from 'vitest';
import { checkSync, runBattleSync, runTestsSync } from '../src';
import { debugInstrument } from '../src/compile';
import { actions, battle, exampleLevel, knight, makeLevel, slime, stepsOf } from './helpers';

const execs = (code: string, c = {}, extra = {}) => stepsOf(battle(code, { maxTurns: 1, ...c }, extra), 'exec');

describe('AST 插樁：exec 步驟', () => {
  it('每個 if 的條件行都會出現在 exec 步驟裡，且 vars 包含區域變數（含 else if）', () => {
    const code = [
      'function onTurn() {',          // 1
      '  const me = getSelf();',      // 2
      '  const enemy = getEnemies()[0];', // 3
      '  let n = 1;',                 // 4
      '  if (me.range > 5) {',        // 5
      '    n = 2;',                   // 6
      '  } else if (n === 1) {',      // 7
      '    n = 3;',                   // 8
      '  } else {',                   // 9
      '    n = 4;',                   // 10
      '  }',                          // 11
      '}',
    ].join('\n');
    const ex = execs(code);
    const lines = ex.map((e) => e.line);
    expect(lines).toEqual([2, 3, 4, 5, 7, 8]);
    const at5 = ex.find((e) => e.line === 5);
    expect(Object.keys(at5?.vars ?? {})).toEqual(['me', 'enemy', 'n']);
    expect(at5?.vars.n).toBe(1);
    expect((at5?.vars.me as { id: string }).id).toBe('knight-01');
    // 該行執行「前」的快照：第 2 行時還沒有 me
    expect(ex.find((e) => e.line === 2)?.vars).toEqual({});
    expect(Object.keys(ex.find((e) => e.line === 3)?.vars ?? {})).toEqual(['me']);
    expect(ex.find((e) => e.line === 8)?.vars.n).toBe(1); // 第 8 行執行前 n 仍是 1
  });

  it('while／for 條件每輪求值前都發出 exec；for 迴圈變數可見', () => {
    const code = ['function onTurn() {', '  let s = 0;', '  for (let i = 0; i < 3; i++) {', '    s += i;', '  }', '  while (s < 5) {', '    s++;', '  }', '}'].join('\n');
    const ex = execs(code);
    expect(ex.filter((e) => e.line === 3)).toHaveLength(4); // 條件求值 4 次（i = 0,1,2,3）
    expect(ex.filter((e) => e.line === 4).map((e) => e.vars.i)).toEqual([0, 1, 2]);
    expect(ex.filter((e) => e.line === 3).map((e) => e.vars.i)).toEqual([0, 1, 2, 3]);
    expect(ex.filter((e) => e.line === 6)).toHaveLength(3); // s: 3,4,5
    expect(ex.filter((e) => e.line === 7)).toHaveLength(2);
  });

  it('do-while、switch、try/catch、for-of、箭頭函式、運算式箭頭都有 exec', () => {
    const code = [
      'function onTurn() {',                         // 1
      '  let k = 0;',                                // 2
      '  do { k++; } while (k < 2);',                // 3
      '  switch (k) { case 2: k = 5; break; }',      // 4
      '  try { throw new Error("x"); } catch (e) { k = 6; }', // 5
      '  for (const v of [1, 2]) { k += v; }',       // 6
      '  const f = (a) => a + 1;',                   // 7
      '  f(1);',                                     // 8
      '  [1].map((z) => z * 2);',                    // 9
      '}',
    ].join('\n');
    const lines = new Set(execs(code).map((e) => e.line));
    for (const l of [2, 3, 4, 5, 6, 7, 8, 9]) expect(lines.has(l)).toBe(true);
    expect(execs(code).some((e) => e.line === 9 && 'z' in e.vars)).toBe(true); // 運算式箭頭函式內：參數可見
    expect(execs(code).some((e) => e.line === 5 && 'e' in e.vars)).toBe(true); // catch 區塊內可見 catch 變數 e
  });

  it('頂層變數、參數、巢狀函式的外層變數都在快照中；函式值不放進快照', () => {
    const code = ['let count = 0;', 'function helper(a) {', '  const b = a + 1;', '  return b + count;', '}', 'function onTurn() {', '  count = helper(1);', '}'].join('\n');
    const t = battle(code, { maxTurns: 1 });
    const ex = stepsOf(t, 'exec');
    expect(ex.find((e) => e.line === 3)?.vars).toEqual({ count: 0, a: 1 });
    expect(ex.find((e) => e.line === 4)?.vars).toEqual({ count: 0, a: 1, b: 2 });
    expect(ex.find((e) => e.line === 7)?.vars).toEqual({ count: 0 });
    expect(JSON.stringify(ex)).not.toContain('Function');
  });

  it('頂層程式碼的 exec 也會記錄（載入時，turn = 1）', () => {
    const t = battle(`const a = 1;\nlet b = a + 1;\nfunction onTurn() {}`, { maxTurns: 1 });
    const ex = stepsOf(t, 'exec');
    expect(ex.map((e) => [e.turn, e.line])).toEqual([[1, 1], [1, 2]]);
    expect(ex[1]?.vars).toEqual({ a: 1 });
  });

  it('函式在宣告 let 之前就被呼叫（TDZ）：不會因為快照而報錯', () => {
    const code = ['foo();', 'let later = 5;', 'function foo() {', '  const x = 1;', '  log(x);', '}', 'function onTurn() { log(later); }'].join('\n');
    const t = battle(code, { maxTurns: 1 });
    expect(t.steps.some((s) => s.kind === 'error')).toBe(false);
    const ex = stepsOf(t, 'exec');
    expect(ex.find((e) => e.line === 5)?.vars).toEqual({ x: 1 });
    expect(stepsOf(t, 'log').map((l) => l.text)).toEqual(['1', '5']);
  });

  it('快照依 trace.ts 規則截斷：陣列最多 20 項、巢狀最多 3 層', () => {
    const code = ['function onTurn() {', '  const big = Array.from({ length: 30 }, (_, i) => i);', '  const deep = { a: { b: { c: { d: 1 } } } };', '  log(big.length);', '}'].join('\n');
    const ex = execs(code).find((e) => e.line === 4);
    const big = ex?.vars.big as unknown[];
    expect(big).toHaveLength(21);
    expect(big[19]).toBe(19);
    expect(big[20]).toEqual({ $special: 'truncated' });
    expect(ex?.vars.deep).toEqual({ a: { b: { c: { $special: 'truncated' } } } });
  });

  it('單位視圖（getSelf）在快照中是完整物件', () => {
    const ex = execs(`function onTurn() { const me = getSelf(); log(me.hp); }`).find((e) => e.line === 1 && 'me' in e.vars);
    expect(ex?.vars.me).toMatchObject({ id: 'knight-01', hp: 20, alive: true });
  });

  it('行動步驟的行號是呼叫處的行號，即使參數裡先呼叫了別的函式', () => {
    const code = ['function pick() {', '  const e = getEnemies();', '  return e[0];', '}', 'function onTurn() {', '  attack(', '    pick()', '  );', '}'].join('\n');
    const t = battle(code, { units: [knight({ x: 0, y: 2 }), slime({ x: 1, y: 2 })], maxTurns: 1 });
    expect(actions(t)[0]?.line).toBe(6);
  });

  it('log 步驟：行號與文字（多個參數以空格串接）', () => {
    const t = battle(`function onTurn() {\n  log('hp', getSelf().hp, [1, 2], { a: 1 }, undefined);\n}`, { maxTurns: 1 });
    expect(stepsOf(t, 'log')[0]).toMatchObject({ line: 2, text: 'hp 20 [1,2] {"a":1} undefined' });
  });

  it('插樁後原有行為不變：命名與遮蔽、閉包、遞迴、generator 之外的常見語法', () => {
    const code = `
const distance = (a, b) => 42;   // 學生自己宣告 distance（遮蔽內建）
function fib(n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }
function onTurn() {
  const out = [];
  for (const [i, v] of [10, 20].entries()) out.push(i + v);
  outer: for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) { if (j === 1) continue outer; if (i === 2) break outer; out.push(i * 10 + j); } }
  const { x, y = 7 } = getSelf();
  out.push(distance({}, {}), fib(10), x, y, typeof Math.random());
  log(out.join());
}`;
    const t = battle(code, { maxTurns: 1 });
    expect(t.steps.filter((s) => s.kind === 'error')).toEqual([]);
    expect(stepsOf(t, 'log')[0]?.text).toBe('10,21,0,10,42,55,0,2,number');
  });

  it('Math.random 是可重現的（seed 相同 → 相同）', () => {
    const code = `function onTurn() { log(Math.random()); }`;
    const a = stepsOf(battle(code, { maxTurns: 1 }, { seed: 5 }), 'log')[0]?.text;
    const b = stepsOf(battle(code, { maxTurns: 1 }, { seed: 5 }), 'log')[0]?.text;
    const c = stepsOf(battle(code, { maxTurns: 1 }, { seed: 6 }), 'log')[0]?.text;
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('debugInstrument 產出可讀的程式碼（hook 名稱固定）', () => {
    const out = debugInstrument('if (a) { b(); }');
    expect(out).toContain('__pt_x(1');
  });
});

describe('maxSteps／錯誤', () => {
  it('while(true){} 在 maxSteps 時中止，回傳 error 步驟，戰鬥結果為 error（不會卡住）', () => {
    const t = battle(`function onTurn() { while (true) {} }`, { maxTurns: 3 }, { limits: { maxSteps: 1000 } });
    const errs = stepsOf(t, 'error');
    expect(errs).toHaveLength(1);
    expect(errs[0]?.raw).toMatch(/^StepLimitError: Step limit exceeded \(1000 steps\)/);
    expect(errs[0]?.line).toBe(1);
    expect(t.result.outcome).toBe('error');
    expect(t.result.reason).toContain('無窮迴圈');
  });

  it('for(;;){}、do{}while(true)、空迴圈、遞迴都會被擋下', () => {
    for (const body of ['for (;;) {}', 'do {} while (true);', 'let i = 0; while (i < 1e9) {}', 'function f() { f(); } f();']) {
      const t = battle(`function onTurn() { ${body} }`, { maxTurns: 1 }, { limits: { maxSteps: 2000 } });
      expect(t.result.outcome, body).toBe('error');
      expect(stepsOf(t, 'error')[0]?.raw, body).toMatch(/StepLimitError|RangeError/);
    }
  });

  it('頂層的無窮迴圈也會中止（載入階段）', () => {
    const t = battle(`while (true) {}\nfunction onTurn() {}`, {}, { limits: { maxSteps: 500 } });
    expect(t.result).toMatchObject({ outcome: 'error', turns: 0 });
  });

  it('步數上限是「每次 onTurn 呼叫」各自計算，不是整場累計', () => {
    const t = battle(`function onTurn() { for (let i = 0; i < 100; i++) {} }`, { maxTurns: 5 }, { limits: { maxSteps: 500 } });
    expect(t.result.outcome).toBe('draw'); // 沒有任何一次呼叫超過 500 步，整場累計遠超過 500 也不影響
  });

  it('runTests 的 while(true){} 同樣中止，該題為 error，其他題不受影響', () => {
    const level = {
      ...exampleLevel,
      task: { functionName: 'f', tests: [
        { id: 'a', label: '', args: [1], expected: 1, tier: 'basic' as const },
        { id: 'b', label: '', args: [2], expected: 2, tier: 'basic' as const },
      ], variants: [] },
    };
    const r = runTestsSync({ level, code: 'function f(n) { if (n === 2) { while (true) {} } return n; }', usedSkeleton: false, limits: { maxSteps: 1000 } });
    expect(r.results[0]).toMatchObject({ id: 'a', passed: true });
    expect(r.results[1]).toMatchObject({ id: 'b', passed: false, message: '' });
    expect(r.results[1]?.error?.raw).toMatch(/StepLimitError/);
    expect(r.results[1]?.error?.line).toBe(1);
  });

  it('執行期錯誤：只回傳英文 raw 與行號（欄號為 null），結果 error', () => {
    const t = battle(`function onTurn() {\n  const e = getEnemies()[5];\n  attack(e.x);\n}`, { maxTurns: 1 });
    const err = stepsOf(t, 'error')[0];
    expect(err?.raw).toBe("TypeError: Cannot read properties of undefined (reading 'x')");
    expect(err?.line).toBe(3);
    expect(err?.column).toBeNull();
    expect(t.result.outcome).toBe('error');
    expect(t.result.reason).toContain('第 3 行');
  });

  it('語法錯誤：raw 為 acorn 原文（SyntaxError: …）、行號與 1-based 欄號', () => {
    const t = battle(`function onTurn() {\n  const x = ;\n}`, { maxTurns: 1 });
    expect(t.steps).toHaveLength(1);
    expect(t.steps[0]).toMatchObject({ kind: 'error', raw: 'SyntaxError: Unexpected token', line: 2, column: 13 });
    expect(t.result).toMatchObject({ outcome: 'error', turns: 0 });
    expect(checkSync('const x = ;')).toEqual({ ok: false, line: 1, column: 11, raw: 'SyntaxError: Unexpected token' });
  });

  it('缺少 onTurn → error', () => {
    const t = battle(`const a = 1;`, { maxTurns: 1 });
    expect(stepsOf(t, 'error')[0]?.raw).toBe('ReferenceError: onTurn is not defined');
    expect(t.result.outcome).toBe('error');
  });

  it('不支援的語法（class、async、await、import、eval）→ SyntaxError: Unsupported syntax', () => {
    for (const [code, what] of [
      ['class A {}', 'class'],
      ['async function f() {}', 'async function'],
      ['const f = async () => 1;', 'async function'],
      ['import x from "y";', 'import/export'],
      ['eval("1")', 'eval'],
    ] as const) {
      expect(checkSync(code), code).toMatchObject({ ok: false, raw: `SyntaxError: Unsupported syntax: ${what}`, line: 1 });
    }
  });

  it('strict mode：未宣告的賦值是 ReferenceError（不會默默建立全域變數）', () => {
    const t = battle(`function onTurn() { oops = 5; }`, { maxTurns: 1 });
    expect(stepsOf(t, 'error')[0]?.raw).toBe('ReferenceError: oops is not defined');
  });

  it('學生程式拿不到瀏覽器／Node 全域（被遮蔽成 undefined）', () => {
    const t = battle(`function onTurn() { log(typeof window, typeof fetch, typeof process, typeof globalThis, typeof Date); }`, { maxTurns: 1 });
    expect(stepsOf(t, 'log')[0]?.text).toBe('undefined undefined undefined undefined undefined');
  });

  it('學生宣告與 API 同名的 const（例如 distance、log）不會衝突', () => {
    const t = battle(`const log = (x) => x;\nconst distance = 3;\nfunction onTurn() { log(distance); }`, { maxTurns: 1 });
    expect(t.steps.filter((s) => s.kind === 'error')).toEqual([]);
  });
});

describe('Trace 長度上限（maxTraceSteps）', () => {
  const code = `function onTurn() { for (let i = 0; i < 50; i++) { log(i); } moveTo(1, 2); }`;

  it('超過 maxTraceSteps → truncated = true；之後只記 action／enemy／error', () => {
    const t = battle(code, { maxTurns: 2, units: [knight({ move: 1 }), slime({ x: 7, y: 4, atk: 1 })], enemyAI: { builtin: 'idle' } }, { limits: { maxTraceSteps: 30 }, actionPointsPerTurn: 2 });
    expect(t.truncated).toBe(true);
    const idx = t.steps.findIndex((s) => s.kind === 'action');
    expect(t.steps.filter((s) => s.kind === 'exec' || s.kind === 'log').length).toBe(30);
    expect(stepsOf(t, 'action').length).toBeGreaterThanOrEqual(1);
    expect(idx).toBeGreaterThan(29); // action 在截斷之後仍然被記錄
    t.steps.forEach((s, i) => expect(s.seq).toBe(i));
  });

  it('截斷後的 error 步驟仍會記錄', () => {
    const t = battle(`function onTurn() { for (let i = 0; i < 50; i++) {} undefinedFn(); }`, { maxTurns: 1 }, { limits: { maxTraceSteps: 10 } });
    expect(t.truncated).toBe(true);
    expect(stepsOf(t, 'error')).toHaveLength(1);
  });

  it('沒超過上限就不是 truncated', () => {
    expect(battle(code, { maxTurns: 1 }).truncated).toBe(false);
  });

  it('截斷與否都不影響戰鬥結果', () => {
    const full = battle(code, { maxTurns: 3 });
    const cut = battle(code, { maxTurns: 3 }, { limits: { maxTraceSteps: 5 } });
    expect(cut.result).toEqual(full.result);
    expect(actions(cut).map((a) => a.units)).toEqual(actions(full).map((a) => a.units));
  });
});

describe('level 缺少學生單位', () => {
  it('回傳 error trace 而不是丟例外', () => {
    const level = makeLevel({ units: [slime()] });
    const t = runBattleSync({ level, difficulty: 'normal', code: 'function onTurn(){}', actionPointsPerTurn: 3, seed: 1 });
    expect(t.result.outcome).toBe('error');
  });
});
