import { describe, expect, it } from 'vitest';
import { createInlineEngine, runTestsSync } from '../src';
import { buildTimeoutReport } from '../src/task';
import { exampleLevel as level } from './helpers';

/** 範例關卡（contracts/examples/js-s1-u04.json）有 v1：距離與測資 id 與 v0 相同，但數字不同 */
const sol = level.solution;

describe('runTests：依 variantId 選測資（題目變體）', () => {
  it('沒給 variantId = v0（task.tests），報表帶 variantId "v0"', () => {
    const r = runTestsSync({ level, code: sol, usedSkeleton: false });
    expect(r.variantId).toBe('v0');
    expect(r.results.map((x) => x.id)).toEqual(level.task.tests.map((t) => t.id));
    expect(r.actionPoints).toBe(4);
  });

  it('variantId "v1"：跑 task.variants 裡 v1 的測資，報表帶 variantId "v1"，標準解一樣滿分', () => {
    const r = runTestsSync({ level, code: sol, usedSkeleton: false, variantId: 'v1' });
    expect(r.variantId).toBe('v1');
    expect(r.results.every((x) => x.passed)).toBe(true);
    expect(r.actionPoints).toBe(4);
  });

  it('不同版本的期望值真的不同：只對 v0 數字寫死的答案，換到 v1 會被抓到', () => {
    // 只針對 v0 的距離寫死：v0 的 t2 距離 3 → false，v1 的 t2 距離 4 → false，這個作弊答案在 t1/t3 的 v1 數字上不成立
    const cheat = 'function canAttack(me, enemy) {\n  return enemy.x === 1 && enemy.y === 0 || enemy.x === 1 && enemy.y === 1;\n}\nfunction onTurn() {}\n';
    const v0 = runTestsSync({ level, code: cheat, usedSkeleton: false, variantId: 'v0' });
    const v1 = runTestsSync({ level, code: cheat, usedSkeleton: false, variantId: 'v1' });
    expect(v0.basicPassed).toBe(v0.basicTotal);
    expect(v1.basicPassed).toBeLessThan(v1.basicTotal);
  });

  it('未知的 variantId 丟出錯誤，不默默改跑 v0', () => {
    expect(() => runTestsSync({ level, code: sol, usedSkeleton: false, variantId: 'v99' })).toThrow(/Unknown variant "v99"/);
  });

  it('語法錯誤時每題都有 error，報表仍帶 variantId，題數是該版本的題數', () => {
    const r = runTestsSync({ level, code: 'function (', usedSkeleton: false, variantId: 'v1' });
    expect(r.variantId).toBe('v1');
    expect(r.results).toHaveLength(level.task.variants[0]?.tests.length ?? -1);
    expect(r.results.every((x) => x.error)).toBe(true);
  });

  it('inline Engine 也傳遞 variantId', async () => {
    const r = await createInlineEngine().runTests({ level, code: sol, usedSkeleton: false, variantId: 'v1' });
    expect(r.variantId).toBe('v1');
  });
});

describe('buildTimeoutReport：逾時報表也依 variantId、並帶 variantId', () => {
  it('v1：已完成的照原結果，卡住的與之後的記為 TimeoutError，variantId 保留', () => {
    const v1Tests = level.task.variants[0]?.tests ?? [];
    const done = [{ id: v1Tests[0]?.id ?? '', passed: true, message: '通過' }];
    const r = buildTimeoutReport({ level, code: sol, usedSkeleton: false, variantId: 'v1' }, done, 800);
    expect(r.variantId).toBe('v1');
    expect(r.results).toHaveLength(v1Tests.length);
    expect(r.results[0]?.passed).toBe(true);
    expect(r.results[1]?.error?.raw).toMatch(/^TimeoutError:/);
    expect(r.basicTotal + r.hardTotal).toBe(v1Tests.length);
  });

  it('沒給 variantId = v0', () => {
    const r = buildTimeoutReport({ level, code: sol, usedSkeleton: false }, [], 800);
    expect(r.variantId).toBe('v0');
    expect(r.results).toHaveLength(level.task.tests.length);
  });
});
