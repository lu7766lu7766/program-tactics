import { describe, expect, it } from 'vitest';
import { computeActionPoints, runTestsSync } from '../src';
import { exampleLevel } from './helpers';
import type { Level, TestCase } from '@pt/contracts';

const lvl = (fn: string, tests: TestCase[]): Level => ({ ...exampleLevel, task: { functionName: fn, tests, variants: [] } });
const tc = (id: string, args: unknown[], expected: unknown, tier: 'basic' | 'hard' = 'basic'): TestCase => ({ id, label: id, args, expected, tier });

describe('computeActionPoints（level.ts 的換算規則）', () => {
  const ap = (basicPassed: number, basicTotal: number, hardPassed = 0, hardTotal = 0, usedSkeleton = false) =>
    computeActionPoints({ basicPassed, basicTotal, hardPassed, hardTotal, usedSkeleton });

  it('basicAP = round(basicPassed / basicTotal × 3)', () => {
    expect(ap(0, 3)).toBe(0);
    expect(ap(1, 3)).toBe(1);
    expect(ap(2, 3)).toBe(2);
    expect(ap(3, 3)).toBe(3);
    expect(ap(1, 2)).toBe(2); // 1.5 → 2
    expect(ap(1, 4)).toBe(1); // 0.75 → 1
    expect(ap(1, 5)).toBe(1); // 0.6 → 1
    expect(ap(2, 5)).toBe(1); // 1.2 → 1
    expect(ap(3, 5)).toBe(2); // 1.8 → 2
    expect(ap(1, 1)).toBe(3);
  });

  it('bonusAP：basic 全過且 hardTotal > 0 且 hard 全過才 +1；上限 4（契約 v1.3）', () => {
    expect(ap(3, 3, 1, 1)).toBe(4);
    expect(ap(3, 3, 0, 1)).toBe(3);
    expect(ap(3, 3, 2, 3)).toBe(3);
    expect(ap(3, 3, 3, 3)).toBe(4);
    expect(ap(3, 3, 0, 0)).toBe(3); // hardTotal = 0：0 === 0 不算全過
    expect(ap(2, 3, 1, 1)).toBe(2); // v1.3：basic 沒全過不給 bonus
  });

  it('使用骨架：全過 basic 得 1，否則 0，與困難測資無關', () => {
    expect(ap(3, 3, 1, 1, true)).toBe(1);
    expect(ap(3, 3, 0, 1, true)).toBe(1);
    expect(ap(2, 3, 1, 1, true)).toBe(0);
    expect(ap(0, 3, 0, 0, true)).toBe(0);
  });

  it('basicTotal = 0 不會除以零', () => {
    expect(ap(0, 0)).toBe(0);
    expect(ap(0, 0, 0, 0, true)).toBe(0);
  });
});

describe('runTests：task 模式', () => {
  it('只注入 distance 與 log；getSelf／moveTo 等是 ReferenceError（raw 英文）', () => {
    const level = lvl('f', [tc('a', [], 1)]);
    const r = runTestsSync({ level, code: 'function f() { return getSelf(); }', usedSkeleton: false });
    expect(r.results[0]).toMatchObject({ passed: false, message: '' });
    expect(r.results[0]?.error).toEqual({ raw: 'ReferenceError: getSelf is not defined', line: 1, column: null });
    for (const name of ['getEnemies', 'getAllies', 'inRange', 'getTurn', 'getAP', 'moveTo', 'attack']) {
      const rr = runTestsSync({ level, code: `function f() { return ${name}; }`, usedSkeleton: false });
      expect(rr.results[0]?.error?.raw, name).toBe(`ReferenceError: ${name} is not defined`);
    }
    const ok = runTestsSync({ level: lvl('f', [tc('a', [], 5)]), code: 'function f() { log("hi"); return distance({ x: 0, y: 0 }, { x: 2, y: 3 }); }', usedSkeleton: false });
    expect(ok.results[0]?.passed).toBe(true);
  });

  it('以深度相等比對回傳值（物件、陣列、巢狀、null）', () => {
    const level = lvl('f', [
      tc('a', [], { x: 1, list: [1, { y: 2 }] }),
      tc('b', [], [1, 2, 3]),
      tc('c', [], null),
      tc('d', [], 'str'),
      tc('e', [], [1, 2, 4]),
    ]);
    const r = runTestsSync({
      level,
      code: `let n = 0;\nconst outs = [{ x: 1, list: [1, { y: 2 }] }, [1, 2, 3], null, 'str', [1, 2, 3]];\nfunction f() { return outs[n++]; }`,
      usedSkeleton: false,
    });
    // 每題都用「全新的程式實例」，n 每題都從 0 開始 → 每題都回傳 outs[0]
    expect(r.results.map((x) => x.passed)).toEqual([true, false, false, false, false]);
  });

  it('每題用全新實例、參數深拷貝：題與題之間不會互相污染', () => {
    const arg = { list: [1] };
    const level = lvl('push', [tc('a', [arg], 2), tc('b', [arg], 2)]);
    const r = runTestsSync({ level, code: 'let counter = 0;\nfunction push(o) { counter++; o.list.push(counter); return o.list.length; }', usedSkeleton: false });
    expect(r.results.map((x) => x.passed)).toEqual([true, true]);
    expect(arg.list).toEqual([1]); // 原始測資沒被改到
  });

  it('不符時的中文訊息與 actual（特殊值用 $special 標記）', () => {
    const level = lvl('f', [tc('a', [], true), tc('b', [], 'x'), tc('c', [], 1)]);
    const r = runTestsSync({ level, code: 'function f() { return undefined; }', usedSkeleton: false });
    expect(r.results[0]).toMatchObject({ passed: false, message: '期望 true，得到 undefined', actual: { $special: 'undefined' } });
    expect(r.results[1]?.message).toBe('期望 "x"，得到 undefined');
  });

  it('函式不存在 → 每題 error：ReferenceError', () => {
    const r = runTestsSync({ level: lvl('canAttack', [tc('a', [], true)]), code: 'function other() {}', usedSkeleton: false });
    expect(r.results[0]?.error?.raw).toBe('ReferenceError: canAttack is not defined');
    expect(r.actionPoints).toBe(0);
  });

  it('頂層程式碼出錯 → 每題 error', () => {
    const r = runTestsSync({ level: lvl('f', [tc('a', [], 1)]), code: 'null.x;\nfunction f() { return 1; }', usedSkeleton: false });
    expect(r.results[0]?.error).toMatchObject({ raw: "TypeError: Cannot read properties of null (reading 'x')", line: 1 });
  });

  it('語法錯誤 → 每題 error 同一個 SyntaxError，含行欄', () => {
    const r = runTestsSync({ level: lvl('f', [tc('a', [], 1), tc('b', [], 2)]), code: 'function f() {\n  return 1 +;\n}', usedSkeleton: false });
    for (const x of r.results) expect(x.error).toEqual({ raw: 'SyntaxError: Unexpected token', line: 2, column: 13 });
  });

  it('報表欄位：levelId、usedSkeleton、各 tier 的通過與總數', () => {
    const level = lvl('f', [tc('b1', [1], 1), tc('b2', [2], 2), tc('h1', [3], 9, 'hard')]);
    const r = runTestsSync({ level, code: 'function f(n) { return n; }', usedSkeleton: false });
    expect(r).toMatchObject({ levelId: 'js-s1-u04', usedSkeleton: false, basicPassed: 2, basicTotal: 2, hardPassed: 0, hardTotal: 1, actionPoints: 3 });
  });

  it('範例關卡 starterCode（什麼都沒改）：一題都不過，AP 為 0（契約 v1.3 內容規則）', () => {
    const r = runTestsSync({ level: exampleLevel, code: exampleLevel.starterCode, usedSkeleton: false });
    expect(r.basicPassed).toBe(0);
    expect(r.actionPoints).toBe(0);
  });

  it('固定回傳 false 湊到 t2 與 h1：basic 沒全過，不給困難加分', () => {
    const code = 'function canAttack(me, enemy) {\n  return false;\n}\nfunction onTurn() {}\n';
    const r = runTestsSync({ level: exampleLevel, code, usedSkeleton: false });
    expect(r.results.map((x) => [x.id, x.passed])).toEqual([['t1', false], ['t2', true], ['t3', false], ['h1', true]]);
    expect(r.actionPoints).toBe(1);
  });

  it('範例關卡：把 me.range 換成其他值（< 距離）會被測資抓到', () => {
    const wrong = exampleLevel.skeleton.code.replace('/*__*/', '0');
    const r = runTestsSync({ level: exampleLevel, code: wrong, usedSkeleton: true });
    expect(r.basicPassed).toBeLessThan(r.basicTotal);
    expect(r.actionPoints).toBe(0);
  });
});
